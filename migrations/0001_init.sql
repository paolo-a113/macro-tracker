-- A food in your personal library. Macros are per serving.
create table foods (
  id integer primary key autoincrement,
  name text not null,
  brand text not null default '',
  serving text not null default '1 serving',
  kcal real not null,
  protein_g real not null default 0,
  carbs_g real not null default 0,
  fat_g real not null default 0,
  barcode text,
  source text not null default 'manual',
  use_count integer not null default 0,
  last_used text,
  archived integer not null default 0,
  created_at text not null
);
create index foods_barcode on foods (barcode);

-- One logged item on one day. Any date is allowed; nothing is ever locked.
-- Per-serving macros are copied here so editing a food later never rewrites history.
create table entries (
  id integer primary key autoincrement,
  date text not null,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  food_id integer references foods (id) on delete set null,
  name text not null,
  serving text not null default '',
  servings real not null default 1,
  kcal real not null,
  protein_g real not null default 0,
  carbs_g real not null default 0,
  fat_g real not null default 0,
  created_at text not null
);
create index entries_date on entries (date);
create index entries_food on entries (food_id);

-- Targets are date-ranged so past days keep the targets they were logged under.
create table targets (
  effective_from text primary key,
  kcal real not null,
  protein_g real not null,
  carbs_g real not null,
  fat_g real not null
);

create table sessions (
  id text primary key,
  expires integer not null
);

create table login_failures (
  ip text not null,
  at integer not null
);
create index login_failures_ip on login_failures (ip, at);
