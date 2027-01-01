-- The calorie goal and max now come from energy burned: bmr x activity, less the deficit wanted (goal) and the
-- smallest deficit that still counts (max). The resulting kcal and kcal_max stay stored as before.
alter table targets add column bmr real;
alter table targets add column activity real;
alter table targets add column deficit_goal real;
alter table targets add column deficit_min real;

-- Lose weight ("cut") or recomp. In recomp the goal is what is burned, green reaches down by recomp_deficit and
-- yellow reaches up by recomp_surplus.
alter table targets add column mode text;
alter table targets add column recomp_deficit real;
alter table targets add column recomp_surplus real;
