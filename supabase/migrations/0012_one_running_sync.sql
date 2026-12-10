-- DCAfolio 0012 — one sync at a time (Phase 24)
--
-- Two presses that arrive together both pass the cooldown check, because it
-- reads the log before either run has written to it, and the sources are then
-- asked twice. A partial unique index lets only one row be `running`: the
-- second run's insert fails and the function answers "skipped".
--
-- A run killed mid-way would otherwise hold the lock for ever; the function
-- marks a `running` row older than ten minutes as failed before it starts.

create unique index if not exists price_sync_logs_one_running
  on public.price_sync_logs ((true))
  where status = 'running';
