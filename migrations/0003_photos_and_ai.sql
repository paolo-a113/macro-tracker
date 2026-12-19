-- The app no longer has a passcode, so the session tables go away.
drop table if exists sessions;
drop table if exists login_failures;

-- Photos taken while logging. Stored in D1 (small downscaled JPEGs) and deleted after 30 days.
create table photos (
  id text primary key,
  data blob not null,
  content_type text not null,
  created_at integer not null
);
create index photos_created on photos (created_at);

alter table entries add column photo_id text;

-- Calls to the AI per UTC day, so a public URL cannot run up the bill.
create table ai_usage (
  day text primary key,
  count integer not null default 0
);
