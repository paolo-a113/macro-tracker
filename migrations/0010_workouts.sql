-- Workouts earn extra calories for their day. Imported ones are remembered by start time, and a deleted one stays
-- as a marker so importing the same export again does not bring it back.
create table workouts (
  id integer primary key autoincrement,
  date text not null,
  start text unique,
  type text not null default 'Workout',
  minutes real,
  distance_mi real,
  kcal real not null,
  source text not null default '',
  deleted integer not null default 0
);
create index workouts_date on workouts (date);
alter table targets add column workout_pct real;
update targets set workout_pct = 80;
