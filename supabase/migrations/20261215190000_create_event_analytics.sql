create table if not exists public.photobooth_analytics_events (
  id bigserial primary key,
  event_type text not null,
  source_app text not null,
  share_code text,
  frame_id text,
  frame_name text,
  layout_id text,
  filter_id text,
  locale text,
  created_at timestamptz not null default now(),
  constraint photobooth_analytics_event_type_check check (
    event_type in (
      'album_publish',
      'booth_download',
      'album_open',
      'photo_download',
      'save_all',
      'story_export',
      'decor_export',
      'diy_export'
    )
  ),
  constraint photobooth_analytics_source_app_check check (
    source_app in ('booth', 'gallery')
  ),
  constraint photobooth_analytics_share_code_len check (
    share_code is null or char_length(share_code) <= 64
  ),
  constraint photobooth_analytics_frame_id_len check (
    frame_id is null or char_length(frame_id) <= 120
  ),
  constraint photobooth_analytics_frame_name_len check (
    frame_name is null or char_length(frame_name) <= 120
  ),
  constraint photobooth_analytics_layout_id_len check (
    layout_id is null or char_length(layout_id) <= 32
  ),
  constraint photobooth_analytics_filter_id_len check (
    filter_id is null or char_length(filter_id) <= 32
  ),
  constraint photobooth_analytics_locale_check check (
    locale is null or locale in ('vi', 'en', 'ru')
  )
);

create index if not exists photobooth_analytics_events_created_idx
  on public.photobooth_analytics_events (created_at desc);

create index if not exists photobooth_analytics_events_type_created_idx
  on public.photobooth_analytics_events (event_type, created_at desc);

create index if not exists photobooth_analytics_events_frame_idx
  on public.photobooth_analytics_events (frame_id, created_at desc)
  where frame_id is not null;

alter table public.photobooth_analytics_events enable row level security;

revoke all on table public.photobooth_analytics_events from anon, authenticated;
revoke all on sequence public.photobooth_analytics_events_id_seq from anon, authenticated;

create or replace function public.get_event_analytics_summary(
  p_days integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_since timestamptz;
  v_window_days integer;
  v_published_albums bigint;
  v_active_albums bigint;
  v_total_assets bigint;
  v_active_storage_bytes bigint;
  v_event_counts jsonb;
  v_top_frames jsonb;
  v_layouts jsonb;
  v_filters jsonb;
  v_locales jsonb;
  v_timeline jsonb;
begin
  if p_days is not null and p_days > 0 then
    v_window_days := least(p_days, 365);
    v_since := now() - make_interval(days => v_window_days);
  else
    v_window_days := null;
    v_since := null;
  end if;

  select count(*)
    into v_published_albums
  from public.photobooth_albums as albums
  where albums.status = 'published'
    and (v_since is null or albums.created_at >= v_since);

  select count(*)
    into v_active_albums
  from public.photobooth_albums as albums
  where albums.status = 'published'
    and (albums.expires_at is null or albums.expires_at > now());

  select count(*)
    into v_total_assets
  from public.photobooth_album_assets as assets
  inner join public.photobooth_albums as albums
    on albums.id = assets.album_id
  where albums.status = 'published'
    and (v_since is null or albums.created_at >= v_since);

  v_active_storage_bytes := public.get_active_r2_storage_bytes();

  select jsonb_build_object(
    'albumPublishes', coalesce(sum(case when events.event_type = 'album_publish' then 1 else 0 end), 0),
    'boothDownloads', coalesce(sum(case when events.event_type = 'booth_download' then 1 else 0 end), 0),
    'albumOpens', coalesce(sum(case when events.event_type = 'album_open' then 1 else 0 end), 0),
    'photoDownloads', coalesce(sum(case when events.event_type = 'photo_download' then 1 else 0 end), 0),
    'saveAllCount', coalesce(sum(case when events.event_type = 'save_all' then 1 else 0 end), 0),
    'storyExports', coalesce(sum(case when events.event_type = 'story_export' then 1 else 0 end), 0),
    'decorExports', coalesce(sum(case when events.event_type = 'decor_export' then 1 else 0 end), 0),
    'diyExports', coalesce(sum(case when events.event_type = 'diy_export' then 1 else 0 end), 0)
  )
    into v_event_counts
  from public.photobooth_analytics_events as events
  where v_since is null or events.created_at >= v_since;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'frameId', ranked.frame_id,
        'frameName', ranked.frame_name,
        'category', ranked.category,
        'layoutId', ranked.layout_id,
        'count', ranked.usage_count
      )
      order by ranked.usage_count desc, ranked.frame_name asc
    ),
    '[]'::jsonb
  )
    into v_top_frames
  from (
    select
      events.frame_id,
      coalesce(
        nullif(btrim(max(frames.name)), ''),
        nullif(btrim(max(events.frame_name)), ''),
        events.frame_id
      ) as frame_name,
      coalesce(max(frames.category), '') as category,
      coalesce(max(frames.layout_id), max(events.layout_id), '') as layout_id,
      count(*) as usage_count
    from public.photobooth_analytics_events as events
    left join public.photobooth_frames as frames
      on frames.id = events.frame_id
    where events.frame_id is not null
      and events.event_type in ('album_publish', 'booth_download', 'diy_export')
      and (v_since is null or events.created_at >= v_since)
    group by events.frame_id
    order by usage_count desc, frame_name asc
    limit 10
  ) as ranked;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', grouped.layout_id, 'count', grouped.usage_count)
      order by grouped.usage_count desc, grouped.layout_id asc
    ),
    '[]'::jsonb
  )
    into v_layouts
  from (
    select events.layout_id, count(*) as usage_count
    from public.photobooth_analytics_events as events
    where events.layout_id is not null
      and events.event_type in ('album_publish', 'booth_download', 'diy_export')
      and (v_since is null or events.created_at >= v_since)
    group by events.layout_id
  ) as grouped;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', grouped.filter_id, 'count', grouped.usage_count)
      order by grouped.usage_count desc, grouped.filter_id asc
    ),
    '[]'::jsonb
  )
    into v_filters
  from (
    select events.filter_id, count(*) as usage_count
    from public.photobooth_analytics_events as events
    where events.filter_id is not null
      and events.event_type in ('album_publish', 'booth_download', 'diy_export')
      and (v_since is null or events.created_at >= v_since)
    group by events.filter_id
    limit 8
  ) as grouped;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', grouped.locale, 'count', grouped.usage_count)
      order by grouped.usage_count desc, grouped.locale asc
    ),
    '[]'::jsonb
  )
    into v_locales
  from (
    select events.locale, count(*) as usage_count
    from public.photobooth_analytics_events as events
    where events.locale is not null
      and (v_since is null or events.created_at >= v_since)
    group by events.locale
  ) as grouped;

  if v_window_days = 1 then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'bucket', to_char(series.bucket_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:00'),
          'albums', coalesce(album_buckets.cnt, 0),
          'opens', coalesce(event_buckets.opens, 0),
          'downloads', coalesce(event_buckets.downloads, 0),
          'stories', coalesce(event_buckets.stories, 0)
        )
        order by series.bucket_at asc
      ),
      '[]'::jsonb
    )
      into v_timeline
    from generate_series(
      date_trunc('hour', now()) - interval '23 hours',
      date_trunc('hour', now()),
      interval '1 hour'
    ) as series(bucket_at)
    left join (
      select date_trunc('hour', albums.created_at) as bucket_at, count(*) as cnt
      from public.photobooth_albums as albums
      where albums.status = 'published'
        and albums.created_at >= date_trunc('hour', now()) - interval '23 hours'
      group by 1
    ) as album_buckets on album_buckets.bucket_at = series.bucket_at
    left join (
      select
        date_trunc('hour', events.created_at) as bucket_at,
        sum(case when events.event_type = 'album_open' then 1 else 0 end) as opens,
        sum(case when events.event_type in ('photo_download', 'save_all', 'decor_export', 'booth_download') then 1 else 0 end) as downloads,
        sum(case when events.event_type = 'story_export' then 1 else 0 end) as stories
      from public.photobooth_analytics_events as events
      where events.created_at >= date_trunc('hour', now()) - interval '23 hours'
      group by 1
    ) as event_buckets on event_buckets.bucket_at = series.bucket_at;
  else
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'bucket', to_char(series.bucket_day, 'YYYY-MM-DD'),
          'albums', coalesce(album_buckets.cnt, 0),
          'opens', coalesce(event_buckets.opens, 0),
          'downloads', coalesce(event_buckets.downloads, 0),
          'stories', coalesce(event_buckets.stories, 0)
        )
        order by series.bucket_day asc
      ),
      '[]'::jsonb
    )
      into v_timeline
    from generate_series(
      (now() at time zone 'Asia/Ho_Chi_Minh')::date - (coalesce(v_window_days, 30) - 1),
      (now() at time zone 'Asia/Ho_Chi_Minh')::date,
      interval '1 day'
    ) as series(bucket_day)
    left join (
      select (albums.created_at at time zone 'Asia/Ho_Chi_Minh')::date as bucket_day, count(*) as cnt
      from public.photobooth_albums as albums
      where albums.status = 'published'
        and (albums.created_at at time zone 'Asia/Ho_Chi_Minh')::date >= (now() at time zone 'Asia/Ho_Chi_Minh')::date - (coalesce(v_window_days, 30) - 1)
      group by 1
    ) as album_buckets on album_buckets.bucket_day = series.bucket_day::date
    left join (
      select
        (events.created_at at time zone 'Asia/Ho_Chi_Minh')::date as bucket_day,
        sum(case when events.event_type = 'album_open' then 1 else 0 end) as opens,
        sum(case when events.event_type in ('photo_download', 'save_all', 'decor_export', 'booth_download') then 1 else 0 end) as downloads,
        sum(case when events.event_type = 'story_export' then 1 else 0 end) as stories
      from public.photobooth_analytics_events as events
      where (events.created_at at time zone 'Asia/Ho_Chi_Minh')::date >= (now() at time zone 'Asia/Ho_Chi_Minh')::date - (coalesce(v_window_days, 30) - 1)
      group by 1
    ) as event_buckets on event_buckets.bucket_day = series.bucket_day::date;
  end if;

  return jsonb_build_object(
    'generatedAt', now(),
    'windowDays', v_window_days,
    'overview', jsonb_build_object(
      'publishedAlbums', coalesce(v_published_albums, 0),
      'activeAlbums', coalesce(v_active_albums, 0),
      'totalAssets', coalesce(v_total_assets, 0),
      'activeStorageBytes', coalesce(v_active_storage_bytes, 0),
      'albumPublishes', coalesce((v_event_counts->>'albumPublishes')::bigint, 0),
      'boothDownloads', coalesce((v_event_counts->>'boothDownloads')::bigint, 0),
      'albumOpens', coalesce((v_event_counts->>'albumOpens')::bigint, 0),
      'photoDownloads', coalesce((v_event_counts->>'photoDownloads')::bigint, 0),
      'saveAllCount', coalesce((v_event_counts->>'saveAllCount')::bigint, 0),
      'storyExports', coalesce((v_event_counts->>'storyExports')::bigint, 0),
      'decorExports', coalesce((v_event_counts->>'decorExports')::bigint, 0),
      'diyExports', coalesce((v_event_counts->>'diyExports')::bigint, 0)
    ),
    'topFrames', v_top_frames,
    'layouts', v_layouts,
    'filters', v_filters,
    'locales', v_locales,
    'timeline', v_timeline
  );
end;
$$;

revoke execute on function public.get_event_analytics_summary(integer) from public, anon, authenticated;
grant execute on function public.get_event_analytics_summary(integer) to service_role;
