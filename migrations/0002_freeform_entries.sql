-- Entries are no longer sorted into breakfast/lunch/dinner/snack. A day is one list in the order things were
-- added, and each entry can carry an optional free-text note instead. (SQLite cannot cleanly drop a column that
-- has a CHECK constraint, so the table is rebuilt.)
create table entries_new (
  id integer primary key autoincrement,
  date text not null,
  food_id integer references foods (id) on delete set null,
  name text not null,
  serving text not null default '',
  servings real not null default 1,
  kcal real not null,
  protein_g real not null default 0,
  carbs_g real not null default 0,
  fat_g real not null default 0,
  note text not null default '',
  created_at text not null
);

insert into entries_new (id, date, food_id, name, serving, servings, kcal, protein_g, carbs_g, fat_g, created_at)
  select id, date, food_id, name, serving, servings, kcal, protein_g, carbs_g, fat_g, created_at from entries;

drop table entries;
alter table entries_new rename to entries;

create index entries_date on entries (date);
create index entries_food on entries (food_id);
