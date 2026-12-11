-- Signed-in-only class notes (owner approved 2026-12-11). First use: what to tell the guard at the marina gate
-- for the BHS '87 Dinner/Dance at Club de Yates y Pesca. Like the payment details, the text lives only here and
-- comes back only to signed-in classmates with a claimed name; nothing is kept in site code or on public pages.

create table if not exists private.class_notes (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  body text not null check (char_length(body) between 1 and 1000),
  updated_at timestamptz not null default now()
);
alter table private.class_notes enable row level security;
revoke all on private.class_notes from public, anon, authenticated;

create or replace function public.class_note(p_key text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.memorial_author() is null then raise exception 'claimed name required'; end if;
  return (select n.body from private.class_notes n where n.key = p_key);
end $$;
revoke all on function public.class_note(text) from public, anon;
grant execute on function public.class_note(text) to authenticated;

-- Data step (NOT in this public repo): the 'venue_gate' row is inserted directly in the database, so the words never
-- appear in GitHub. To change them: update private.class_notes set body = '...', updated_at = now() where key = 'venue_gate';
