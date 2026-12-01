-- Publish 21 Cultural Festival (Lễ hội văn hóa) frames (7 themes × 3 layouts) into `photobooth_frames`.
-- Remove superseded draft IDs if they were previously applied.
delete from public.photobooth_frames
where id in (
  'doclap-strip4', 'doclap-strip3', 'doclap-grid4',
  'trongdong-strip4', 'trongdong-strip3', 'trongdong-grid4',
  'trelang-strip4', 'trelang-strip3', 'trelang-grid4',
  'bunbohue-strip4', 'bunbohue-strip3', 'bunbohue-grid4',
  'temthu-strip4', 'temthu-strip3', 'temthu-grid4'
);

insert into public.photobooth_frames
  (id, name, description, config, asset_path, category, layout_id, asset_width, asset_height, is_published, sort_order)
values
  (
    'itmo-chuyentau-strip4', 'Chuyến Tàu Độc Lập · 4 ảnh', 'Khung ITMO Chuyến Tàu Độc Lập ngang 4 cửa sổ',
    '{"background":"#0a487a","accent":"#c8101c","textColor":"#ffd426","radius":0}'::jsonb,
    'ITMO_ChuyenTau_4x1_2400x800.png', 'cultural-festival', 'strip4', 2400, 800, true, 10
  ),
  (
    'itmo-chuyentau-strip3', 'Chuyến Tàu Độc Lập · 3 ảnh', 'Khung ITMO Chuyến Tàu Độc Lập ngang 3 cửa sổ',
    '{"background":"#0a487a","accent":"#c8101c","textColor":"#ffd426","radius":0}'::jsonb,
    'ITMO_ChuyenTau_3x1_2100x900.png', 'cultural-festival', 'strip3', 2100, 900, true, 10
  ),
  (
    'itmo-chuyentau-grid4', 'Chuyến Tàu Độc Lập · 2×2', 'Khung ITMO Chuyến Tàu Độc Lập cho lưới 2×2',
    '{"background":"#0a487a","accent":"#c8101c","textColor":"#ffd426","radius":0}'::jsonb,
    'ITMO_ChuyenTau_2x2_1500x1500.png', 'cultural-festival', 'grid4', 1500, 1500, true, 10
  ),
  (
    'itmo-hanoi-train-strip4', 'Hà Nội 5 Cửa Ô · 4 ảnh', 'Khung vé tàu ITMO The Hanoi Train cho dải 4 ảnh',
    '{"background":"#f3ead7","accent":"#591a1c","textColor":"#591a1c","radius":0}'::jsonb,
    'ITMO_HanoiTrainTicket_4x1_800x2400.png', 'cultural-festival', 'strip4', 800, 2400, true, 20
  ),
  (
    'itmo-hanoi-train-strip3', 'Hà Nội 5 Cửa Ô · 3 ảnh', 'Khung vé tàu ITMO The Hanoi Train cho dải 3 ảnh',
    '{"background":"#f3ead7","accent":"#591a1c","textColor":"#591a1c","radius":0}'::jsonb,
    'ITMO_HanoiTrainTicket_3x1_900x2100.png', 'cultural-festival', 'strip3', 900, 2100, true, 20
  ),
  (
    'itmo-hanoi-train-grid4', 'Hà Nội 5 Cửa Ô · 2×2', 'Khung vé tàu ITMO The Hanoi Train cho lưới 2×2',
    '{"background":"#f3ead7","accent":"#591a1c","textColor":"#591a1c","radius":0}'::jsonb,
    'ITMO_HanoiTrainTicket_2x2_1500x1500.png', 'cultural-festival', 'grid4', 1500, 1500, true, 20
  ),
  (
    'dongson-strip4', 'Đông Sơn · 4 ảnh', 'Khung Trống Đồng Đông Sơn và Cột Cờ Hà Nội cho dải 4 ảnh',
    '{"background":"#fdf8d7","accent":"#b87d1e","textColor":"#463218","radius":0}'::jsonb,
    'dongson_4x1.png', 'cultural-festival', 'strip4', 800, 2400, true, 30
  ),
  (
    'dongson-strip3', 'Đông Sơn · 3 ảnh', 'Khung Trống Đồng Đông Sơn và Cột Cờ Hà Nội cho dải 3 ảnh',
    '{"background":"#fdf8d7","accent":"#b87d1e","textColor":"#463218","radius":0}'::jsonb,
    'dongson_3x1.png', 'cultural-festival', 'strip3', 900, 2100, true, 30
  ),
  (
    'dongson-grid4', 'Đông Sơn · 2×2', 'Khung Trống Đồng Đông Sơn và Cột Cờ Hà Nội cho lưới 2×2',
    '{"background":"#fdf8d7","accent":"#b87d1e","textColor":"#463218","radius":0}'::jsonb,
    'dongson_2x2.png', 'cultural-festival', 'grid4', 1500, 1500, true, 30
  ),
  (
    'hanoi-strip4', 'Hà Nội · 4 ảnh', 'Khung đỏ lễ hội Hà Nội Việt Nam cho dải 4 ảnh',
    '{"background":"#a80c0c","accent":"#f4c542","textColor":"#fff7e0","radius":0}'::jsonb,
    'hanoi_4x1.png', 'cultural-festival', 'strip4', 800, 2400, true, 40
  ),
  (
    'hanoi-strip3', 'Hà Nội · 3 ảnh', 'Khung đỏ lễ hội Hà Nội Việt Nam cho dải 3 ảnh',
    '{"background":"#a80c0c","accent":"#f4c542","textColor":"#fff7e0","radius":0}'::jsonb,
    'hanoi_3x1.png', 'cultural-festival', 'strip3', 900, 2100, true, 40
  ),
  (
    'hanoi-grid4', 'Hà Nội · 2×2', 'Khung đỏ lễ hội Hà Nội Việt Nam cho lưới 2×2',
    '{"background":"#a80c0c","accent":"#f4c542","textColor":"#fff7e0","radius":0}'::jsonb,
    'hanoi_2x2.png', 'cultural-festival', 'grid4', 1500, 1500, true, 40
  ),
  (
    'moment-strip4', 'Ẩm Thực Việt Nam · 4 ảnh', 'Khung Moment VietNam cà phê sữa đá, bánh mì và cơm tấm cho dải 4 ảnh',
    '{"background":"#621208","accent":"#c83214","textColor":"#f6ead4","radius":0}'::jsonb,
    'moment_4x1.png', 'cultural-festival', 'strip4', 800, 2400, true, 50
  ),
  (
    'moment-strip3', 'Ẩm Thực Việt Nam · 3 ảnh', 'Khung Moment VietNam cà phê sữa đá, bánh mì và cơm tấm cho dải 3 ảnh',
    '{"background":"#621208","accent":"#c83214","textColor":"#f6ead4","radius":0}'::jsonb,
    'moment_3x1.png', 'cultural-festival', 'strip3', 900, 2100, true, 50
  ),
  (
    'moment-grid4', 'Ẩm Thực Việt Nam · 2×2', 'Khung Moment VietNam cà phê sữa đá, bánh mì và cơm tấm cho lưới 2×2',
    '{"background":"#621208","accent":"#c83214","textColor":"#f6ead4","radius":0}'::jsonb,
    'moment_2x2.png', 'cultural-festival', 'grid4', 1500, 1500, true, 50
  ),
  (
    'postcard-strip4', 'Tem Thư Việt Nam · 4 ảnh', 'Khung tem bưu chính Một Thời Để Nhớ cho dải 4 ảnh',
    '{"background":"#e2d4ba","accent":"#c82a23","textColor":"#3b2b1e","radius":0}'::jsonb,
    'postcard_4x1.png', 'cultural-festival', 'strip4', 800, 2400, true, 60
  ),
  (
    'postcard-strip3', 'Tem Thư Việt Nam · 3 ảnh', 'Khung tem bưu chính Một Thời Để Nhớ cho dải 3 ảnh',
    '{"background":"#e2d4ba","accent":"#c82a23","textColor":"#3b2b1e","radius":0}'::jsonb,
    'postcard_3x1.png', 'cultural-festival', 'strip3', 900, 2100, true, 60
  ),
  (
    'postcard-grid4', 'Tem Thư Việt Nam · 2×2', 'Khung tem bưu chính Một Thời Để Nhớ cho lưới 2×2',
    '{"background":"#e2d4ba","accent":"#c82a23","textColor":"#3b2b1e","radius":0}'::jsonb,
    'postcard_2x2.png', 'cultural-festival', 'grid4', 1500, 1500, true, 60
  ),
  (
    'quockhanh-strip4', 'Quốc Khánh 2/9 · 4 ảnh', 'Khung Quốc Khánh 2/9 Độc Lập - Tự Do - Hạnh Phúc cho dải 4 ảnh',
    '{"background":"#ebe3cf","accent":"#cf231e","textColor":"#3b2616","radius":0}'::jsonb,
    'quockhanh_4x1.png', 'cultural-festival', 'strip4', 800, 2400, true, 70
  ),
  (
    'quockhanh-strip3', 'Quốc Khánh 2/9 · 3 ảnh', 'Khung Quốc Khánh 2/9 Độc Lập - Tự Do - Hạnh Phúc cho dải 3 ảnh',
    '{"background":"#ebe3cf","accent":"#cf231e","textColor":"#3b2616","radius":0}'::jsonb,
    'quockhanh_3x1.png', 'cultural-festival', 'strip3', 900, 2100, true, 70
  ),
  (
    'quockhanh-grid4', 'Quốc Khánh 2/9 · 2×2', 'Khung Quốc Khánh 2/9 Độc Lập - Tự Do - Hạnh Phúc cho lưới 2×2',
    '{"background":"#ebe3cf","accent":"#cf231e","textColor":"#3b2616","radius":0}'::jsonb,
    'quockhanh_2x2.png', 'cultural-festival', 'grid4', 1500, 1500, true, 70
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
