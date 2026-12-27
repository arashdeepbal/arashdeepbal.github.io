# Chop agent instructions

These instructions apply throughout `chop/`. Follow the repository's existing Chop isolation rules in the parent `AGENTS.md`.

## Frontend-first development

- Make product changes in the frontend using the existing Supabase API and schema. Keep UI behavior, validation, bill splits, currency conversions, and settlement calculations in the browser wherever possible.
- Preserve compatibility with existing trips and saved records. Continue to use the existing API for normal app reads and writes.
- Keep backend files and the hosted database unchanged unless the project owner explicitly approves a specific backend change. This includes Supabase migrations, tables, columns, data backfills, functions, RPCs, access policies, authentication, and project configuration. Test with fixtures or an isolated test database.

## When a backend change is necessary

Before making the change, tell the project owner which Supabase change is required, why the existing API and frontend cannot support the request, and what the owner would need to do to update the hosted project. Explain any impact on existing data or clients. Wait for explicit approval before editing backend files or applying any database changes. Continue any independent frontend work in the meantime.
