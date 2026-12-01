-- Permanently remove KODAK PORTRA frames from the public frame catalog.
delete from public.photobooth_frames
where id in ('kodak-portra-grid4', 'kodak-portra-strip3', 'kodak-portra-strip4')
   or id ilike 'kodak%'
   or asset_path ilike 'KODAK_PORTRA%';
