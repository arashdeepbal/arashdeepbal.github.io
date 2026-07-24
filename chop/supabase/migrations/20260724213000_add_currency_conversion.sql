-- Trip-wide, manually agreed settlement-currency settings.
-- Rates are saved as decimal strings in JSON to avoid binary floating-point drift.
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS currency_conversion JSONB;

COMMENT ON COLUMN public.events.currency_conversion IS
  'Manual settlement currency settings: baseCurrency, ratesToBase, and lockedAt.';
