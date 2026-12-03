-- Remove the 4 oversized PNG background entries superseded by optimized progressive JPEGs (~0.94 MB vs ~10.4 MB, -91%)
-- and set 1-year browser/CDN caching on public catalog storage buckets to protect Supabase Egress quota.

delete from public.photobooth_backgrounds
where asset_path in ('pink_butterfly.png', 'something_blue.png', 'star_2.png', 'star_3.png');

update storage.objects
set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{cacheControl}', '"max-age=31536000"', true)
where bucket_id in ('photobooth-background', 'photobooth-frames', 'photobooth-stickers')
  and coalesce(metadata->>'cacheControl', '') <> 'max-age=31536000';
