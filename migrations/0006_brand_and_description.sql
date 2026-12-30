-- The user's own words are kept, and the brand gets its own field instead of living inside the entry's name.
alter table foods add column description text not null default '';
alter table entries add column brand text not null default '';
alter table entries add column description text not null default '';

update entries set
  brand = (select f.brand from foods f where f.id = entries.food_id),
  name = (select f.name from foods f where f.id = entries.food_id)
where food_id in (select id from foods where brand != '')
  and name = (select f.name || ' (' || f.brand || ')' from foods f where f.id = entries.food_id);

-- Every picture so far sits on the same plate, drinks included. They are redrawn in fitting dishware when next seen.
delete from sprites;
update foods set sprite_id = null, sprite_tried = null;
