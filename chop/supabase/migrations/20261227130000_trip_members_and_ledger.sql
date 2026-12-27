-- Membership and transactional writes for the shared trip ledger.
create schema if not exists chop_private;
revoke all on schema chop_private from public, anon, authenticated;

alter table public.events add column ledger_revision bigint not null default 0;
alter table public.participants add column archived_at timestamptz;
alter table public.bill_items
  alter column amount type numeric,
  add column expense_date date,
  add column split_mode text check (split_mode in ('equal', 'amount', 'percentage')),
  add column split_percents jsonb,
  add column revision bigint not null default 0;
alter table public.individual_settlements
  alter column amount type numeric,
  add column voided_at timestamptz;

create table chop_private.trip_members (
  event_id text not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (event_id, user_id)
);
create table chop_private.trip_invites (
  event_id text primary key references public.events(id) on delete cascade,
  code uuid not null unique default gen_random_uuid()
);

-- A legacy trip has no known owner. Its new invite can be delivered to an
-- authorized member by a project administrator during rollout.
insert into chop_private.trip_invites (event_id)
select id from public.events;

drop policy "Allow public access to events" on public.events;
drop policy "Allow public access to participants" on public.participants;
drop policy "Allow public access to bill_items" on public.bill_items;
drop policy "Allow public access to bill_item_shares" on public.bill_item_shares;
drop policy "Allow public access to individual_settlements" on public.individual_settlements;
revoke all on public.events, public.participants, public.bill_items, public.bill_item_shares,
  public.individual_settlements from public, anon, authenticated;

create function chop_private.is_member(trip_id text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from chop_private.trip_members
    where event_id = trip_id and user_id = auth.uid()
  );
$$;

-- Every ledger write takes the same trip lock. The revision acknowledges
-- exactly the snapshot used by the client when it computed a payment.
create function chop_private.lock_trip(trip_id text)
returns bigint language plpgsql set search_path = '' as $$
declare current_revision bigint;
begin
  if not chop_private.is_member(trip_id) then
    raise exception 'Trip access required' using errcode = '42501';
  end if;
  select ledger_revision into strict current_revision
    from public.events where id = trip_id for update;
  return current_revision;
end;
$$;

create function chop_private.touch_trip(trip_id text)
returns void language sql set search_path = '' as $$
  update public.events set ledger_revision = ledger_revision + 1 where id = trip_id;
$$;

create function public.chop_create_trip(p_id text, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Session required' using errcode = '42501'; end if;
  if p_id is null or p_id !~ '^[0-9]{6}$' or nullif(btrim(p_name), '') is null
     or length(btrim(p_name)) > 120 then
    raise exception 'Enter a valid trip name' using errcode = '22023';
  end if;
  insert into public.events (id, name) values (p_id, btrim(p_name));
  insert into chop_private.trip_members (event_id, user_id) values (p_id, auth.uid());
  insert into chop_private.trip_invites (event_id) values (p_id);
  return p_id;
end;
$$;

create function public.chop_join_trip(p_code uuid, p_trip_id text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare trip_id text;
begin
  if auth.uid() is null then raise exception 'Session required' using errcode = '42501'; end if;
  select event_id into trip_id from chop_private.trip_invites
    where code = p_code and (p_trip_id is null or event_id = p_trip_id);
  if trip_id is not null then
    insert into chop_private.trip_members (event_id, user_id) values (trip_id, auth.uid())
    on conflict do nothing;
  end if;
  return trip_id;
end;
$$;

create function public.chop_get_trip(p_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', e.name,
    'revision', e.ledger_revision,
    'currencyConversion', e.currency_conversion,
    'inviteCode', i.code,
    'people', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at, p.id)
      from public.participants p where p.event_id = e.id
    ), '[]'::jsonb),
    'bills', coalesce((
      select jsonb_agg(
        to_jsonb(b) || jsonb_build_object('shared_with', coalesce((
          select jsonb_agg(s.participant_id order by s.participant_id)
          from public.bill_item_shares s where s.bill_item_id = b.id
        ), '[]'::jsonb))
        order by b.created_at, b.id
      )
      from public.bill_items b where b.event_id = e.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.created_at, s.id)
      from public.individual_settlements s where s.event_id = e.id and s.voided_at is null
    ), '[]'::jsonb)
  )
  from public.events e join chop_private.trip_invites i on i.event_id = e.id
  where e.id = p_id and chop_private.is_member(e.id);
$$;

create function public.chop_rename_trip(p_id text, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform chop_private.lock_trip(p_id);
  if nullif(btrim(p_name), '') is null or length(btrim(p_name)) > 120 then
    raise exception 'Enter a valid trip name' using errcode = '22023';
  end if;
  update public.events set name = btrim(p_name) where id = p_id;
  perform chop_private.touch_trip(p_id);
end;
$$;

create function public.chop_save_people(p_id text, p_people jsonb, p_create boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare person record;
begin
  perform chop_private.lock_trip(p_id);
  for person in select * from jsonb_to_recordset(p_people) as item(id uuid, name text, avatar_seed text)
  loop
    if nullif(btrim(person.name), '') is null or length(btrim(person.name)) > 120 or
      nullif(person.avatar_seed, '') is null or length(person.avatar_seed) > 256 then
      raise exception 'Enter a valid participant name' using errcode = '22023';
    end if;
    if exists (select 1 from public.participants p where p.event_id = p_id
      and lower(p.name) = lower(btrim(person.name)) and p.id <> person.id) then
      raise exception 'This name is already used' using errcode = '23505';
    end if;
    if p_create then
      insert into public.participants (id, event_id, name, avatar_seed)
      values (person.id, p_id, btrim(person.name), person.avatar_seed);
    else
      update public.participants set name = btrim(person.name), avatar_seed = person.avatar_seed
        where event_id = p_id and id = person.id;
      if not found then raise exception 'Participant no longer exists' using errcode = 'P0002'; end if;
    end if;
  end loop;
  perform chop_private.touch_trip(p_id);
end;
$$;

create function public.chop_change_participant(p_id text, p_person uuid, p_restore boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare result text;
begin
  perform chop_private.lock_trip(p_id);
  if not exists (select 1 from public.participants where event_id = p_id and id = p_person) then
    raise exception 'Participant no longer exists' using errcode = 'P0002';
  end if;

  if p_restore then
    update public.participants set archived_at = null where id = p_person and event_id = p_id;
    result := 'restored';
  elsif exists (select 1 from public.bill_items b where b.event_id = p_id and (
      b.paid_by = p_person or b.person_splits @> jsonb_build_array(jsonb_build_object('personId', p_person))
      or exists (select 1 from public.bill_item_shares s where s.bill_item_id = b.id and s.participant_id = p_person)
    )) or exists (select 1 from public.individual_settlements s where s.event_id = p_id
      and (s.from_person_id = p_person or s.to_person_id = p_person)) then
    update public.participants set archived_at = coalesce(archived_at, now()) where id = p_person and event_id = p_id;
    result := 'archived';
  else
    delete from public.participants where id = p_person and event_id = p_id;
    result := 'deleted';
  end if;
  perform chop_private.touch_trip(p_id);
  return result;
end;
$$;

create function chop_private.currency_precision(currency text)
returns integer language sql immutable set search_path = '' as $$
  select case
    when currency in ('BIF','CLP','DJF','GNF','ISK','JPY','KMF','KRW','PYG','RWF',
      'UGX','UYI','VND','VUV','XAF','XOF','XPF','FBu','CL$','Fdj','FG','¥','CF','₩','₲','USh','₫','Vt','FCFA','CFA','₣') then 0
    when currency in ('BHD','IQD','JOD','KWD','LYD','OMR','TND','JD','KD','LD','DT') then 3
    when currency in ('CLF','UYW') then 4
    else 2 end;
$$;

create function chop_private.money_is_valid(amount numeric, currency text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(amount >= 0 and amount <= 99999999
    and amount = round(amount, chop_private.currency_precision(currency))
    and length(currency) between 1 and 12, false);
$$;

create function public.chop_save_bill(p_id text, p_item jsonb, p_bill_revision bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  bill_id uuid := (p_item ->> 'id')::uuid;
  payer uuid := (p_item ->> 'paidBy')::uuid;
  bill_currency text := p_item ->> 'currency';
  bill_amount numeric := (p_item ->> 'amount')::numeric;
  bill_date date := (p_item ->> 'date')::date;
  previous public.bill_items%rowtype;
  saved public.bill_items%rowtype;
  shares uuid[];
  old_shares uuid[];
  splits jsonb := p_item -> 'personSplits';
  mode text := p_item ->> 'splitMode';
  percents jsonb := nullif(p_item -> 'splitPercents', 'null'::jsonb);
begin
  perform chop_private.lock_trip(p_id);
  select * into previous from public.bill_items where id = bill_id and event_id = p_id;
  select coalesce(array_agg(value::uuid order by value::uuid), '{}'::uuid[]) into shares
    from jsonb_array_elements_text(p_item -> 'sharedWith');
  if previous.id is not null then
    select coalesce(array_agg(participant_id order by participant_id), '{}'::uuid[]) into old_shares
      from public.bill_item_shares where bill_item_id = previous.id;
  end if;

  if p_bill_revision is null and previous.id is not null then
    if previous.description = btrim(p_item ->> 'description') and previous.amount = bill_amount
      and previous.currency = bill_currency and previous.paid_by = payer
      and previous.expense_date = bill_date and previous.person_splits = splits
      and previous.split_mode = mode and previous.split_percents is not distinct from percents
      and shares = old_shares then return to_jsonb(previous); end if;
    raise exception 'This bill has already been saved' using errcode = '40001';
  end if;
  if p_bill_revision is not null and (previous.id is null or previous.revision <> p_bill_revision) then
    raise exception 'This bill changed. Reopen it from History.' using errcode = '40001';
  end if;

  if bill_id is null or nullif(btrim(p_item ->> 'description'), '') is null or
    not chop_private.money_is_valid(bill_amount, bill_currency) or bill_amount = 0 or
    bill_date is null or not isfinite(bill_date) or
    mode is null or mode not in ('equal', 'amount', 'percentage') or
    cardinality(shares) = 0 or cardinality(shares) <> (select count(distinct unnest_id) from unnest(shares) unnest_id) or
    not exists (select 1 from public.participants p where p.event_id = p_id and p.id = payer
      and (p.archived_at is null or payer = previous.paid_by)) or
    exists (select 1 from unnest(shares) share_id where not exists (
      select 1 from public.participants p where p.event_id = p_id and p.id = share_id
      and (p.archived_at is null or share_id = any(old_shares))
    )) then
    raise exception 'Check the bill details and participants' using errcode = '22023';
  end if;

  if jsonb_typeof(splits) is distinct from 'array'
    or exists (select 1 from jsonb_to_recordset(splits) as part("personId" uuid, amount numeric)
      where "personId" is null or not ("personId" = any(shares)) or not chop_private.money_is_valid(amount, bill_currency))
    or (select count(distinct "personId") = cardinality(shares) and count(*) = cardinality(shares)
      and sum(amount) = bill_amount from jsonb_to_recordset(splits) as part("personId" uuid, amount numeric)) is not true then
    raise exception 'Shares must add up to the bill amount' using errcode = '22023';
  end if;

  if p_bill_revision is null then
    insert into public.bill_items (id, event_id, description, amount, currency, paid_by, expense_date,
      person_splits, split_mode, split_percents)
    values (bill_id, p_id, btrim(p_item ->> 'description'), bill_amount, bill_currency, payer,
      bill_date, splits, mode, percents) returning * into saved;
  else
    update public.bill_items set description = btrim(p_item ->> 'description'), amount = bill_amount,
      currency = bill_currency, paid_by = payer, expense_date = bill_date, person_splits = splits,
      split_mode = mode, split_percents = percents, revision = revision + 1
    where id = bill_id and event_id = p_id returning * into saved;
    delete from public.bill_item_shares where bill_item_id = bill_id;
  end if;
  insert into public.bill_item_shares (bill_item_id, participant_id)
    select bill_id, participant_id from unnest(shares) as participant_id;
  perform chop_private.touch_trip(p_id);
  return to_jsonb(saved);
end;
$$;

create function public.chop_delete_bill(p_id text, p_bill uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform chop_private.lock_trip(p_id);
  delete from public.bill_items where event_id = p_id and id = p_bill;
  if found then perform chop_private.touch_trip(p_id); end if;
end;
$$;

-- Check both sides against the same minor-unit balances used in the app.
-- The client chooses a pending pair. The database enforces its members' net limits.
create function chop_private.payment_limit(trip_id text, debtor uuid, creditor uuid, settlement_currency text)
returns numeric language sql stable set search_path = '' as $$
  with bills as (
    select b.*, power(10::numeric, chop_private.currency_precision(b.currency)) as factor
    from public.bill_items b where b.event_id = trip_id and b.paid_by is not null
  ), stored_shares as (
    select b.id, (part.value ->> 'personId')::uuid as person_id,
      (part.value ->> 'amount')::numeric as weight, part.ordinality as slot
    from bills b cross join lateral jsonb_array_elements(
      case when jsonb_typeof(b.person_splits) = 'array' then b.person_splits else '[]'::jsonb end
    ) with ordinality as part(value, ordinality)
    where part.value ->> 'personId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      and jsonb_typeof(part.value -> 'amount') = 'number' and (part.value ->> 'amount')::numeric >= 0
  ), weighted_bills as (
    select * from stored_shares s where exists (select 1 from stored_shares x where x.id = s.id and x.weight > 0)
    union all
    select b.id, s.participant_id, 1, row_number() over (partition by b.id order by s.participant_id)
    from bills b join public.bill_item_shares s on s.bill_item_id = b.id
    where not exists (select 1 from stored_shares x where x.id = b.id and x.weight > 0)
  ), unrounded_shares as (
    select s.*, b.currency, round(b.amount * b.factor) as total_units,
      round(b.amount * b.factor) * s.weight / sum(s.weight) over (partition by s.id) as exact_units
    from weighted_bills s join bills b on b.id = s.id
  ), apportioned_shares as (
    select currency, person_id, -(floor(exact_units) +
      case when row_number() over (partition by id order by exact_units - floor(exact_units) desc, slot)
        <= total_units - sum(floor(exact_units)) over (partition by id) then 1 else 0 end
    ) as units
    from unrounded_shares
  ), entries as (
    select b.currency, b.paid_by as person_id, round(b.amount * b.factor) as units
    from bills b where exists (select 1 from weighted_bills s where s.id = b.id)
    union all select * from apportioned_shares
    union all
    select s.currency, s.from_person_id, round(s.amount * power(10::numeric, chop_private.currency_precision(s.currency)))
    from public.individual_settlements s where s.event_id = trip_id and s.voided_at is null
    union all
    select s.currency, s.to_person_id, -round(s.amount * power(10::numeric, chop_private.currency_precision(s.currency)))
    from public.individual_settlements s where s.event_id = trip_id and s.voided_at is null
  ), nets as (
    select currency, person_id, sum(units) as units from entries group by currency, person_id having sum(units) <> 0
  ), conversion as (
    select n.*, e.currency_conversion ->> 'baseCurrency' as base_currency,
      e.currency_conversion -> 'ratesToBase' -> n.currency as rate
    from nets n cross join public.events e where e.id = trip_id
  ), rated as (
    select c.*, case when c.currency <> c.base_currency and
      c.rate ->> 'sourceAmount' ~ '^[0-9]{0,10}(\.[0-9]{1,10})?$' and
      c.rate ->> 'baseAmount' ~ '^[0-9]{0,10}(\.[0-9]{1,10})?$'
      then (c.rate ->> 'baseAmount')::numeric / nullif((c.rate ->> 'sourceAmount')::numeric, 0)
      end as multiplier
    from conversion c
  ), converted_totals as (
    select currency, base_currency, person_id, units, sign(units) as direction,
      round(sum(greatest(units, 0)) over (partition by currency) * multiplier
        * power(10::numeric, chop_private.currency_precision(base_currency) - chop_private.currency_precision(currency))) as target_units
    from rated where multiplier > 0
  ), converted_weights as (
    select *, abs(units) * target_units / sum(abs(units)) over (partition by currency, direction) as exact_units
    from converted_totals
  ), converted_entries as (
    select base_currency as currency, person_id, direction * (floor(exact_units) +
      case when row_number() over (partition by currency, direction order by exact_units - floor(exact_units) desc, person_id)
        <= target_units - sum(floor(exact_units)) over (partition by currency, direction) then 1 else 0 end
    ) as units
    from converted_weights
    union all
    select currency, person_id, units from rated where multiplier is null or multiplier <= 0
  )
  select least(
    coalesce(-sum(units) filter (where person_id = debtor), 0),
    coalesce(sum(units) filter (where person_id = creditor), 0)
  ) / power(10::numeric, chop_private.currency_precision(settlement_currency))
  from converted_entries where currency = settlement_currency;
$$;

create function public.chop_record_payment(
  p_id text, p_request uuid, p_revision bigint, p_from uuid, p_to uuid, p_currency text, p_amount numeric
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_revision bigint;
  saved public.individual_settlements%rowtype;
begin
  current_revision := chop_private.lock_trip(p_id);
  select * into saved from public.individual_settlements where event_id = p_id and id = p_request;
  if found then
    if saved.voided_at is null and saved.from_person_id = p_from and saved.to_person_id = p_to
      and saved.currency = p_currency and saved.amount = p_amount then return to_jsonb(saved); end if;
    raise exception 'This payment request has already been used' using errcode = '40001';
  end if;
  if current_revision is distinct from p_revision then
    raise exception 'Trip balances changed. Review the latest amounts.' using errcode = '40001';
  end if;
  if p_request is null or not chop_private.money_is_valid(p_amount, p_currency) or p_amount = 0
    or p_from is null or p_to is null or p_from = p_to
    or (select count(*) from public.participants where event_id = p_id and id in (p_from, p_to)) <> 2 then
    raise exception 'Invalid payment details' using errcode = '22023';
  end if;
  if p_amount > chop_private.payment_limit(p_id, p_from, p_to, p_currency) then
    raise exception 'The amount exceeds the current balance' using errcode = '22023';
  end if;
  insert into public.individual_settlements (id, event_id, from_person_id, to_person_id, currency, amount)
    values (p_request, p_id, p_from, p_to, p_currency, p_amount) returning * into saved;
  update public.events set currency_conversion = jsonb_set(currency_conversion, '{lockedAt}', to_jsonb(now()))
    where id = p_id and currency_conversion is not null and currency_conversion ->> 'lockedAt' is null;
  perform chop_private.touch_trip(p_id);
  return to_jsonb(saved);
end;
$$;

create function public.chop_undo_payment(p_id text, p_payment uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform chop_private.lock_trip(p_id);
  update public.individual_settlements set voided_at = now()
    where event_id = p_id and id = p_payment and voided_at is null;
  if found then perform chop_private.touch_trip(p_id); end if;
end;
$$;

-- Conservatively retain the recorded basis on trips with legacy payments.
update public.events e set currency_conversion = jsonb_set(e.currency_conversion, '{lockedAt}', to_jsonb(now()))
where e.currency_conversion is not null and e.currency_conversion ->> 'lockedAt' is null
  and exists (select 1 from public.individual_settlements s where s.event_id = e.id);

create function public.chop_save_conversion(p_id text, p_revision bigint, p_settings jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare previous jsonb;
begin
  if chop_private.lock_trip(p_id) is distinct from p_revision then
    raise exception 'Trip balances changed. Review the latest amounts.' using errcode = '40001';
  end if;
  select currency_conversion into previous from public.events where id = p_id;
  if previous ->> 'lockedAt' is not null then
    if p_settings is null or p_settings ->> 'baseCurrency' is distinct from previous ->> 'baseCurrency'
      or not coalesce((p_settings -> 'ratesToBase') @> (previous -> 'ratesToBase'), false) then
      raise exception 'Exchange rates used for recorded payments are locked' using errcode = '22023';
    end if;
    p_settings := jsonb_set(p_settings, '{lockedAt}', previous -> 'lockedAt');
  elsif p_settings is not null then
    p_settings := jsonb_set(p_settings, '{lockedAt}', 'null'::jsonb);
  end if;

  if p_settings is not null and (
    jsonb_typeof(p_settings -> 'ratesToBase') is distinct from 'object'
    or nullif(p_settings ->> 'baseCurrency', '') is null
    or exists (
      select 1 from jsonb_each(p_settings -> 'ratesToBase') rate
      cross join lateral (values (rate.value ->> 'sourceAmount'), (rate.value ->> 'baseAmount')) AS field(value)
      where not (case when field.value ~ '^[0-9]{0,10}(\.[0-9]{1,10})?$' and field.value <> ''
        then field.value::numeric > 0 else false end)
    )
  ) then
    raise exception 'Enter a positive value on both sides of each rate' using errcode = '22023';
  end if;
  update public.events set currency_conversion = p_settings where id = p_id;
  perform chop_private.touch_trip(p_id);
end;
$$;

revoke all on function public.chop_create_trip(text, text), public.chop_join_trip(uuid, text),
  public.chop_get_trip(text), public.chop_rename_trip(text, text), public.chop_save_people(text, jsonb, boolean),
  public.chop_change_participant(text, uuid, boolean), public.chop_save_bill(text, jsonb, bigint),
  public.chop_delete_bill(text, uuid), public.chop_record_payment(text, uuid, bigint, uuid, uuid, text, numeric),
  public.chop_undo_payment(text, uuid), public.chop_save_conversion(text, bigint, jsonb)
  from public, anon, authenticated;
grant execute on function public.chop_create_trip(text, text), public.chop_join_trip(uuid, text),
  public.chop_get_trip(text), public.chop_rename_trip(text, text), public.chop_save_people(text, jsonb, boolean),
  public.chop_change_participant(text, uuid, boolean), public.chop_save_bill(text, jsonb, bigint),
  public.chop_delete_bill(text, uuid), public.chop_record_payment(text, uuid, bigint, uuid, uuid, text, numeric),
  public.chop_undo_payment(text, uuid), public.chop_save_conversion(text, bigint, jsonb)
  to authenticated;
