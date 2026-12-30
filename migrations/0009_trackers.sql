-- Mini trackers. Sodium and sugar belong to foods and logged entries (empty means unknown, not zero);
-- creatine is simply an amount per day.
alter table foods add column sodium_mg real;
alter table foods add column sugar_g real;
alter table entries add column sodium_mg real;
alter table entries add column sugar_g real;
alter table targets add column sodium_max real;
alter table targets add column sugar_max real;
alter table targets add column creatine_min real;
create table creatine (date text primary key, grams real not null);
update targets set sodium_max = 2300, sugar_max = 36, creatine_min = 5;
