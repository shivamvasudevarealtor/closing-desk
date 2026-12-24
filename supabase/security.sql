-- Applied 2026-12-24 as migration security_least_privilege.
-- New tables, functions and sequences start closed to people who are not signed in.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
alter default privileges for role postgres revoke execute on functions from public;
-- The signed-in app only ever reads and writes rows.
revoke truncate, references, trigger, maintain on public.contacts, public.settings, public.os_docs, public.tasks, public.requests, public.inbox from authenticated;
alter default privileges for role postgres in schema public revoke truncate, references, trigger, maintain on tables from authenticated;
-- Only used by triggers, never called directly.
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
-- email.sql (unsubscribe_contact) was applied 2026-12-24. It is the only function people who are not signed in may call.
