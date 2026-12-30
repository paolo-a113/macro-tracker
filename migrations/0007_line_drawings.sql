-- Pictures are line drawings now. Unlink the old ones so each food is redrawn the next time it is seen, and rename
-- their keys so they are never reused. They are kept, in case the old style is wanted back.
update sprites set key = 'photo style: ' || key;
update foods set sprite_id = null, sprite_tried = null;
