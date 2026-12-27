-- Run against a migrated local database as postgres. All fixtures are rolled back.
begin;

insert into auth.users (id) values
  ('00000000-0000-4000-a000-000000000001'),
  ('00000000-0000-4000-a000-000000000002');

set local role anon;
do $$
begin
  perform public.chop_get_trip('991001');
  raise exception 'Anonymous API role unexpectedly had access';
exception when insufficient_privilege then null;
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);
do $$
declare
  payer uuid := '00000000-0000-4000-b000-000000000001';
  debtor uuid := '00000000-0000-4000-b000-000000000002';
  request_id uuid := '00000000-0000-4000-d000-000000000001';
  trip jsonb;
  bill jsonb;
  usd_bill jsonb;
  settings jsonb;
  payment jsonb;
  before_payment bigint;
  invite uuid;
begin
  perform public.chop_create_trip('991001', 'Fixture trip');
  perform public.chop_create_trip('991002', 'A separate trip');
  perform public.chop_save_people('991001', jsonb_build_array(
    jsonb_build_object('id', payer, 'name', 'Alex', 'avatar_seed', 'fox'),
    jsonb_build_object('id', debtor, 'name', 'Bea', 'avatar_seed', 'bear')
  ), true);
  bill := jsonb_build_object(
    'id', '00000000-0000-4000-c000-000000000001', 'description', 'A late receipt',
    'amount', 12.345, 'currency', 'KD', 'paidBy', payer, 'date', '2026-12-15',
    'sharedWith', jsonb_build_array(debtor), 'splitMode', 'percentage',
    'splitPercents', jsonb_build_object(debtor::text, '100.00'),
    'personSplits', jsonb_build_array(jsonb_build_object('personId', debtor, 'amount', 12.345))
  );
  perform public.chop_save_bill('991001', bill);
  perform public.chop_save_bill('991001', bill);
  trip := public.chop_get_trip('991001');
  assert jsonb_array_length(trip -> 'bills') = 1, 'A bill retry duplicated the bill';
  assert trip #>> '{bills,0,expense_date}' = '2026-12-15', 'Calendar date was lost';
  assert trip #>> '{bills,0,split_mode}' = 'percentage', 'Split method was lost';
  assert (trip #>> '{bills,0,amount}')::numeric = 12.345, 'Amount precision was lost';

  begin
    perform public.chop_save_bill('991001', bill || '{"amount":12.344}'::jsonb, 0);
    raise exception 'Mismatched shares were accepted';
  exception when invalid_parameter_value then null;
  end;

  perform public.chop_save_bill('991001', bill || '{"description":"Updated receipt"}'::jsonb, 0);
  begin
    perform public.chop_save_bill('991001', bill, 0);
    raise exception 'Stale bill edit was accepted';
  exception when serialization_failure then null;
  end;

  usd_bill := bill || jsonb_build_object(
    'id', '00000000-0000-4000-c000-000000000002', 'currency', '$', 'amount', 1,
    'personSplits', jsonb_build_array(jsonb_build_object('personId', debtor, 'amount', 1))
  );
  perform public.chop_save_bill('991001', usd_bill);
  settings := '{"baseCurrency":"KD","ratesToBase":{"$":{"sourceAmount":"1","baseAmount":"0.3"}},"lockedAt":null}';
  perform public.chop_save_conversion('991001', (public.chop_get_trip('991001')->>'revision')::bigint, settings);
  before_payment := (public.chop_get_trip('991001') ->> 'revision')::bigint;

  begin
    perform public.chop_record_payment('991001', gen_random_uuid(), before_payment, debtor, payer, 'KD', 12.646);
    raise exception 'Payment over the current balance was accepted';
  exception when invalid_parameter_value then null;
  end;

  payment := public.chop_record_payment('991001', request_id, before_payment, debtor, payer, 'KD', 6.001);
  assert public.chop_record_payment('991001', request_id, before_payment, debtor, payer, 'KD', 6.001) = payment,
    'Payment retry did not acknowledge the original';
  begin
    perform public.chop_record_payment('991001', gen_random_uuid(), before_payment, debtor, payer, 'KD', 6.001);
    raise exception 'A second device wrote against the stale revision';
  exception when serialization_failure then null;
  end;

  trip := public.chop_get_trip('991001');
  assert trip #>> '{currencyConversion,lockedAt}' is not null, 'Payment did not lock the rates';
  begin
    perform public.chop_save_conversion('991001', (trip ->> 'revision')::bigint,
      jsonb_set(settings, '{ratesToBase,$,baseAmount}', '"0.4"'));
    raise exception 'A rate used by a payment was editable';
  exception when invalid_parameter_value then null;
  end;

  assert public.chop_change_participant('991001', payer, false) = 'archived', 'A person with activity was deleted';
  trip := public.chop_get_trip('991001');
  assert jsonb_array_length(trip -> 'payments') = 1, 'Archiving changed payment history';
  assert trip #>> '{bills,0,paid_by}' = payer::text, 'Archiving changed the payer';
  begin
    perform public.chop_save_bill('991001', bill || '{"id":"00000000-0000-4000-c000-000000000003"}');
    raise exception 'An archived payer was accepted for a new bill';
  exception when invalid_parameter_value then null;
  end;
  assert public.chop_change_participant('991001', payer, true) = 'restored', 'Could not restore the payer';

  perform public.chop_undo_payment('991001', request_id);
  assert jsonb_array_length(public.chop_get_trip('991001') -> 'payments') = 0, 'Undone payments were still active';
  begin
    perform public.chop_record_payment('991001', request_id, before_payment, debtor, payer, 'KD', 6.001);
    raise exception 'An undone payment replay was accepted';
  exception when serialization_failure then null;
  end;

  invite := (trip ->> 'inviteCode')::uuid;
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000002', true);
  assert public.chop_get_trip('991001') is null, 'A different user could read an unjoined trip';
  begin
    perform public.chop_rename_trip('991001', 'Unauthorized change');
    raise exception 'A different user could write an unjoined trip';
  exception when insufficient_privilege then null;
  end;
  assert public.chop_join_trip(invite, '991002') is null, 'An invite granted access to the wrong trip';
  assert public.chop_join_trip(invite) = '991001', 'The correct invitation did not grant access';
  assert (public.chop_get_trip('991001') ->> 'name') = 'Fixture trip', 'A joined member could not read the trip';
  assert public.chop_get_trip('991002') is null, 'Joining granted access to another trip';
end;
$$;
rollback;
