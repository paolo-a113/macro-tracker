-- A small illustration for each food, drawn once by an image model and kept. Foods with the same name share one.
create table sprites (
  id text primary key,
  key text not null,
  data blob not null,
  content_type text not null,
  created_at integer not null
);
create index sprites_key on sprites (key, created_at);

alter table foods add column sprite_id text;
-- When drawing was last attempted, so two open screens never pay for the same picture.
alter table foods add column sprite_tried integer;
