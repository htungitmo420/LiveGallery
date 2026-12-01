-- Group existing photobooth frames into the "20-10" collection and enable event categories
-- such as "cultural-festival" (Lễ hội văn hóa).

alter table public.photobooth_frames
  add column if not exists category text not null default '20-10';

update public.photobooth_frames
set category = '20-10'
where category is null or btrim(category) = '';

alter table public.photobooth_frames
  drop constraint if exists photobooth_frames_category_check;

alter table public.photobooth_frames
  add constraint photobooth_frames_category_check
    check (category ~ '^[a-z0-9][a-z0-9_-]{0,47}$');

create index if not exists photobooth_frames_published_category_layout_idx
  on public.photobooth_frames (category, layout_id, sort_order)
  where is_published = true;
