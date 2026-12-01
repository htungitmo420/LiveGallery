-- Remove Film frames whose PNG assets are no longer present in the `photobooth-frames` bucket.
delete from public.photobooth_frames
where id in ('film-grid4', 'film-strip3', 'film-strip4')
   or asset_path ilike 'film_%';
