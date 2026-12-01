-- Sync all 15 resized 20/10 frames (5 themes × 3 layouts) to their uniform dimensions
-- (grid4: 1500×1500, strip3: 900×2100, strip4: 800×2400) and updated Storage filenames.

insert into public.photobooth_frames
  (id, name, description, config, asset_path, category, layout_id, asset_width, asset_height, is_published, sort_order)
values
  (
    'white-grid4', 'Trắng · 2×2', 'Khung trắng Chị em ITMO cho bố cục lưới 2×2',
    '{"background":"#ffffff","accent":"#111111","textColor":"#111111","radius":0}'::jsonb,
    'ITMO_Pastel_2x2_1500x1500.png', '20-10', 'grid4', 1500, 1500, true, 20
  ),
  (
    'white-strip3', 'Trắng · 3 ảnh', 'Khung trắng Chị em ITMO cho dải 3 ảnh',
    '{"background":"#ffffff","accent":"#111111","textColor":"#111111","radius":0}'::jsonb,
    'ITMO_Pastel_3x1_900x2100.png', '20-10', 'strip3', 900, 2100, true, 20
  ),
  (
    'white-strip4', 'Trắng · 4 ảnh', 'Khung trắng Chị em ITMO cho dải 4 ảnh',
    '{"background":"#ffffff","accent":"#111111","textColor":"#111111","radius":0}'::jsonb,
    'ITMO_Pastel_4x1_800x2400.png', '20-10', 'strip4', 800, 2400, true, 20
  ),
  (
    'red-20-10-grid4', 'Đỏ 20/10 · 2×2', 'Khung đỏ scrapbook 20/10 cho bố cục lưới 2×2',
    '{"background":"#9c1c23","accent":"#f4d3a1","textColor":"#fff7eb","radius":0}'::jsonb,
    'Red_Scrapbook_20_10_2x2_1500x1500.png', '20-10', 'grid4', 1500, 1500, true, 70
  ),
  (
    'red-20-10-strip3', 'Đỏ 20/10 · 3 ảnh', 'Khung đỏ scrapbook 20/10 cho dải 3 ảnh',
    '{"background":"#9c1c23","accent":"#f4d3a1","textColor":"#fff7eb","radius":0}'::jsonb,
    'Red_Scrapbook_20_10_3x1_900x2100.png', '20-10', 'strip3', 900, 2100, true, 80
  ),
  (
    'red-20-10-strip4', 'Đỏ 20/10 · 4 ảnh', 'Khung đỏ scrapbook 20/10 cho dải 4 ảnh',
    '{"background":"#9c1c23","accent":"#f4d3a1","textColor":"#fff7eb","radius":0}'::jsonb,
    'Red_Scrapbook_20_10_4x1_800x2400.png', '20-10', 'strip4', 800, 2400, true, 90
  ),
  (
    'memories-grid4', 'Memories · 2×2', 'Khung Memories cho bố cục lưới 2×2',
    '{"background":"#fffaf3","accent":"#855d49","textColor":"#3d2b23","radius":0}'::jsonb,
    'Memories_2x2_1500x1500.png', '20-10', 'grid4', 1500, 1500, true, 100
  ),
  (
    'memories-strip3', 'Memories · 3 ảnh', 'Khung Memories cho dải 3 ảnh',
    '{"background":"#fffaf3","accent":"#855d49","textColor":"#3d2b23","radius":0}'::jsonb,
    'Memories_3x1_900x2100.png', '20-10', 'strip3', 900, 2100, true, 100
  ),
  (
    'memories-strip4', 'Memories · 4 ảnh', 'Khung Memories cho dải 4 ảnh',
    '{"background":"#fffaf3","accent":"#855d49","textColor":"#3d2b23","radius":0}'::jsonb,
    'Memories_4x1_800x2400.png', '20-10', 'strip4', 800, 2400, true, 100
  ),
  (
    'star-grid4', 'Ngôi sao · 2×2', 'Khung ngôi sao cho bố cục lưới 2×2',
    '{"background":"#fffaf3","accent":"#d4a52c","textColor":"#3d2b23","radius":0}'::jsonb,
    'Star_20_10_2x2_1500x1500.png', '20-10', 'grid4', 1500, 1500, true, 110
  ),
  (
    'star-strip3', 'Ngôi sao · 3 ảnh', 'Khung ngôi sao cho dải 3 ảnh',
    '{"background":"#fffaf3","accent":"#d4a52c","textColor":"#3d2b23","radius":0}'::jsonb,
    'Star_20_10_3x1_900x2100.png', '20-10', 'strip3', 900, 2100, true, 110
  ),
  (
    'star-strip4', 'Ngôi sao · 4 ảnh', 'Khung ngôi sao cho dải 4 ảnh',
    '{"background":"#fffaf3","accent":"#d4a52c","textColor":"#3d2b23","radius":0}'::jsonb,
    'Star_20_10_4x1_800x2400.png', '20-10', 'strip4', 800, 2400, true, 110
  ),
  (
    'white-heart-grid4', 'Trái tim trắng · 2×2', 'Khung trái tim trắng cho bố cục lưới 2×2',
    '{"background":"#ffffff","accent":"#cf6679","textColor":"#542a34","radius":0}'::jsonb,
    'White_Heart_2x2_1500x1500.png', '20-10', 'grid4', 1500, 1500, true, 120
  ),
  (
    'white-heart-strip3', 'Trái tim trắng · 3 ảnh', 'Khung trái tim trắng cho dải 3 ảnh',
    '{"background":"#ffffff","accent":"#cf6679","textColor":"#542a34","radius":0}'::jsonb,
    'White_Heart_3x1_900x2100.png', '20-10', 'strip3', 900, 2100, true, 120
  ),
  (
    'white-heart-strip4', 'Trái tim trắng · 4 ảnh', 'Khung trái tim trắng cho dải 4 ảnh',
    '{"background":"#ffffff","accent":"#cf6679","textColor":"#542a34","radius":0}'::jsonb,
    'White_Heart_4x1_800x2400.png', '20-10', 'strip4', 800, 2400, true, 120
  )
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  config = excluded.config,
  asset_path = excluded.asset_path,
  category = excluded.category,
  layout_id = excluded.layout_id,
  asset_width = excluded.asset_width,
  asset_height = excluded.asset_height,
  is_published = excluded.is_published,
  sort_order = excluded.sort_order,
  updated_at = timezone('utc', now());
