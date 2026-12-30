-- Calories are a range now: "kcal" is the goal, and up to "kcal_max" still counts as close enough. Empty means no leeway.
alter table targets add column kcal_max real;
