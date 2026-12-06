# ITMOment Gallery

Ứng dụng web xem album photobooth trực tuyến, trang trí sticker/nền ghép, xuất video Story 1080p và tự ghép dải ảnh photobooth ngay trên trình duyệt. Đây là một nửa của hệ sinh thái **ITMOment** cùng với **ITMOment Booth**, dùng chung hạ tầng **Vercel + Supabase (PostgreSQL & Edge Functions) + Cloudflare R2**.

## Hệ sinh thái ITMOment

| Ứng dụng | Kho mã nguồn | Production URL | Vai trò |
| :--- | :--- | :--- | :--- |
| **ITMOment Booth** | `Photobooth` | `https://photobooth-itmo.vercel.app` | Web kiosk chụp ảnh 35mm, quay Moving PhotoStrip HD và tạo mã QR |
| **ITMOment Gallery** | `LiveGallery` *(repo này)* | `https://livegallery-itmo.vercel.app` | Web khách quét QR `/i/<share_code>`, trang trí ảnh, tự tạo photobooth `/create` và chứa Supabase Edge Functions (`album-publish`, `album-manifest`) |

---

## Tính năng chính

- **Mở album tức thì qua mã QR hoặc mã chia sẻ (`/i/<share_code>`):** Xem dải ảnh hoàn chỉnh (`photobooth.jpg`), các ảnh gốc riêng lẻ (`photo-01.jpg`…) và **HD Moving PhotoStrip** (`moving-strip.mp4`). Tự động lưu danh sách album vừa mở gần đây trên máy khách.
- **Lưu ảnh thân thiện iOS & Android:** Hỗ trợ Web Share (`navigator.share({ files })`) để lưu thẳng 1 ảnh hoặc **Lưu tất cả** vào ứng dụng **Ảnh (Photos)** chỉ với một chạm, kèm hộp thoại hướng dẫn nhấn giữ dự phòng khi trình duyệt không hỗ trợ share sheet.
- **Xuất Video Story 9:16 (1080×1920):** Chuyển đổi Moving PhotoStrip thành video dọc chuẩn TikTok / Instagram Story bằng hardware-backed `MediaRecorder`.
- **Phòng trang trí (`DecorStudio`):** Gắn sticker kéo/xoay/phóng to, ghép nền đa khổ (Story 9:16, 4:5, 1:1, 16:9), chọn hình nền từ Supabase hoặc ảnh cá nhân lưu trong IndexedDB, lưu nháp tự động theo mã album.
- **Tự tạo Photobooth (`/create` — `DiyPhotoboothStudio`):** Không cần mã QR — khách tự chọn 3–4 ảnh từ thư viện điện thoại, chọn khung theo bộ sưu tập (**20/10**, **Lễ hội văn hóa**, khung ngang/dọc), chỉnh bộ lọc màu và tải về ngay.
- **3 ngôn ngữ & 3 giao diện:**
  - Ngôn ngữ: **Tiếng Việt (`vi`)**, **English (`en`)**, **Русский (`ru`)**, tự đồng bộ qua tham số `?lang=` từ mã QR.
  - Giao diện: **❄️ Tuyết rơi mùa đông** *(mặc định — hiệu ứng tuyết rơi Canvas nhẹ, mái tuyết/nhũ băng trên thẻ, cây thông & người tuyết ở 2 góc)*, **🌙 Phòng tối 35mm**, **☀️ Giấy sáng**.

---

## Kiến trúc hệ thống & Luồng dữ liệu

```mermaid
flowchart LR
    Booth["ITMOment Booth<br/>(Kiosk / Browser)"]
    Gallery["ITMOment Gallery<br/>(Khách quét QR)"]
    Publish["Edge Function<br/>album-publish"]
    Manifest["Edge Function<br/>album-manifest<br/>(Coalescing LRU + AbuseGuard)"]
    DB[("Supabase PostgreSQL<br/>(RLS + Atomic RPCs)")]
    R2[("Cloudflare R2<br/>Private Bucket<br/>(9.5 GB Cap · 30d TTL)")]
    Catalog[("Supabase Storage<br/>Frames / Stickers / BG")]

    Booth -- "1. POST init / 3. POST complete" --> Publish
    Booth -- "2. 5× Parallel Presigned PUT" --> R2
    Publish -- "RPC begin / finalize" --> DB
    Publish -- "SigV4 Presign + HEAD Verify" --> R2

    Gallery -- "GET ?code=xxx / ?catalog=1" --> Manifest
    Manifest -- "Miss -> Query & Sign" --> DB
    Manifest -- "Presigned GET (1h)" --> R2
    Gallery -- "Load media (CORS)" --> R2
    Gallery -- "Load frames/stickers/BG" --> Catalog
```

### 1. Cơ sở dữ liệu Supabase PostgreSQL (Bật RLS chặt)
- `public.photobooth_albums`: metadata album (`draft` / `published`), `share_code`, `reserved_bytes` và `expires_at` (30 ngày).
- `public.photobooth_album_assets`: danh sách media theo `sort_order`. Đường dẫn có tiền tố `r2:` trỏ tới Cloudflare R2; đường dẫn không có tiền tố giữ tương thích ngược với album cũ trên Supabase Storage.
- `public.photobooth_album_upload_events`: lưu chuỗi băm HMAC-SHA256 của IP (không lưu IP thô) phục vụ kiểm soát hạn mức **300 album/giờ/IP** và **1.200 album/giờ toàn hệ thống**.
- `public.photobooth_frames`, `photobooth_stickers`, `photobooth_backgrounds`: danh mục tài nguyên công khai (chỉ đọc cho khách; ghi giới hạn `admin`).
- Toàn bộ bảng album riêng tư đã bật RLS và thu hồi quyền truy cập trực tiếp từ `anon` / `authenticated` (trả `HTTP 401` nếu truy vấn thẳng qua PostgREST).

### 2. Luồng tải lên (`album-publish`) & phát hành album (`album-manifest`)
- **`album-publish` (`r2-direct` 3 bước):**
  1. `action: "init"` kiểm tra origin (`ALLOWED_PHOTOBOOTH_ORIGINS`), định dạng/dung lượng (`≤ 12 MB/file`, `≤ 60 MB/album`), gọi atomic RPC `begin_album_upload` kiểm tra hạn mức giờ + trần cứng **9.5 GB R2**, tạo `draft`, ký `uploadToken` HMAC-SHA256 (hạn 10 phút) và trả về các URL Presigned `PUT` (hạn 300 giây, ký AWS SigV4 bằng Web Crypto).
  2. Client `ITMOment Booth` tải song song tối đa **5 tệp** trực tiếp lên Cloudflare R2.
  3. `action: "complete"` xác thực `uploadToken` constant-time, gọi `HEAD` song song xác minh dung lượng & `Content-Type` thực trên R2, sau đó chạy atomic RPC `finalize_album_publish` để ghi assets và chuyển trạng thái `published`.
  4. `action: "abort"` dọn sạch bản nháp và các đối tượng R2 tải dở nếu upload thất bại. Nếu R2 chưa cấu hình, tự chuyển về nhánh `multipart/form-data`.
- **`album-manifest` (Tối ưu chịu tải 200+ khách đồng thời):**
  - Dùng `CoalescingLruCache` (tối đa 250 album, TTL 5 phút) để gộp request đồng thời và phục vụ cache hits với `0 ms` DB query.
  - Tự ký Presigned `GET` URL (hạn 1 giờ, `Cache-Control: private, max-age=3600, immutable`) cho đối tượng R2.
  - Phía trình duyệt dùng `fetchAlbum` có **timeout 12s + retry 1 lần**, cache manifest trong bộ nhớ (LRU 30 mục) + `sessionStorage` (4 phút), và giới hạn `mediaFileCache` LRU 12 mục (chỉ làm ấm ảnh tĩnh trên mobile để không tải đúp video MP4).

### 3. Bảo vệ chống spam & DDoS L7 (`AbuseGuard`)
Tích hợp sẵn trong [supabase/functions/_shared/abuse-guard.ts](supabase/functions/_shared/abuse-guard.ts) cho cả `album-manifest` và `album-publish`:
- **Chấm điểm hành vi bất thường (người thật `200`/`201` = `0` điểm, không chặn nhầm khách chung Wi-Fi hội trường):**
  - Request lỗi / giả mạo ở `album-publish`: `+3` điểm.
  - Ghost `init` (tạo draft liên tục không hoàn tất): `+4` điểm.
  - Quét mã sai / `404` ở `album-manifest`: `+2` điểm + lưu **Negative Cache `404` riêng** (30 giây, tối đa 250 mục — không đẩy album thật ra khỏi cache chính).
  - Lặp `&fresh=1` trong `< 30 giây`: `+3` điểm và ép trả từ cache (chống phá cache xuyên DB).
- **Xử phạt leo thang khi đạt `15` điểm** (tự giảm `-1` điểm mỗi 20 giây; sạch sau 2 giờ sẽ reset lịch sử):
  - **Lần 1:** Khóa **1 phút** (`HTTP 429` + `Retry-After`).
  - **Tái phạm lần 2:** Khóa **5 phút**.
  - **Tái phạm lần 3+:** Khóa **1 giờ**.

---

## Cấu trúc thư mục

```text
LiveGallery/
├── index.html                          # Entry HTML + inline script chống nháy theme (đã khóa hash CSP)
├── vercel.json                         # SPA rewrite, cache /assets 1 năm, CSP & security headers
├── src/
│   ├── App.tsx                         # Điều hướng /, /i/:code, /create & lớp SnowfallOverlay
│   ├── DecorStudio.tsx                 # Phòng trang trí sticker & ghép nền
│   ├── SavePhotoModal.tsx              # Hộp thoại lưu ảnh dự phòng trên iOS/Android
│   ├── components/                     # AlbumViewer, LandingPage, DiyPhotoboothStudio, SaveAllModal, Chrome, SnowfallOverlay...
│   ├── decor/                          # Logic model, canvas render (tự giải phóng VRAM), localStorage
│   ├── hooks/                          # useTheme (winter / dark / light)
│   ├── i18n/                           # Đa ngôn ngữ VI / EN / RU + bộ dịch thông báo lỗi
│   ├── lib/
│   │   ├── gallery/                    # client.ts (timeout/retry/cache), manifest.ts, mediaSave.ts (LRU 12)
│   │   ├── diy/                        # catalog.ts, compose.ts, geometry.ts cho /create
│   │   ├── qrCode.ts                   # Bộ tạo QR thuần TypeScript
│   │   └── storyVideoExport.ts         # Xuất video dọc 1080×1920
│   └── styles/                         # base, landing, viewer, decor, diy, modal, status, winter, responsive
├── supabase/
│   ├── config.toml                     # verify_jwt = false cho album-publish & album-manifest
│   ├── migrations/                     # Toàn bộ schema DB, RLS, RPCs & catalog frames/stickers/backgrounds
│   └── functions/
│       ├── _shared/                    # abuse-guard.ts, r2.ts, sigv4.ts, upload-token.ts, supabase-rest.ts
│       ├── album-manifest/             # Edge Function trả manifest + cache coalescing
│       └── album-publish/              # Edge Function init / complete / abort / multipart
└── tests/                              # 11 file test Vitest (82 unit test: R2, AbuseGuard, cache, QR, DIY, CSP...)
```

---

## Chạy local

Yêu cầu: **Node.js 20+** và **pnpm 11+**.

1. Cài đặt phụ thuộc và tạo tệp môi trường:

```bash
pnpm install
cp .env.example .env.local
```

2. Điền biến công khai vào `.env.local` *(không đặt `service_role` hoặc khóa R2 ở frontend)*:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
# Tùy chọn nếu đặt album-manifest sau domain riêng:
# VITE_GALLERY_API_URL=https://<project-ref>.supabase.co/functions/v1/album-manifest
```

3. Khởi chạy máy chủ phát triển:

```bash
pnpm dev
```

---

## Scripts & Kiểm thử

```bash
pnpm lint         # Oxlint toàn bộ mã nguồn
pnpm typecheck    # Kiểm tra kiểu TypeScript (tsc -b)
pnpm test         # Chạy 82 unit test Vitest (bao gồm kiểm tra CSP hash, R2 SigV4, AbuseGuard)
pnpm build        # Build bản production vào dist/
pnpm preview      # Xem trước bản production cục bộ
```

**Kết quả kiểm thử chịu tải thực tế trên production:**
- **200 khách đồng thời trên 1 album nóng:** `200/200` thành công trong `383 ms` (`522 req/s`, `0 ms` DB).
- **200 khách đồng thời trên 20 album khác nhau (warm):** `200/200` thành công trong `385.6 ms` (`518.7 req/s`, `p50 = 86.1 ms`).
- **100 lượt mở DIY catalog (`?catalog=1`):** `100/100` thành công trong `221.6 ms` (`451.3 req/s`).
- **60 lượt tải media song song từ R2:** `60/60` thành công (`25.98 MB` trong `3.93s`).

---

## Cấu hình Cloudflare R2 & Supabase Edge Functions

### 1. Cloudflare R2 (Gói miễn phí 10 GB, 0 phí egress)
1. Tạo bucket riêng tư (ví dụ `khoanhkhac-albums`), **không** bật Public Access hay `r2.dev`.
2. Tạo API Token với quyền tối thiểu **Object Read & Write** chỉ áp dụng cho bucket này.
3. Cấu hình **CORS Policy** cho bucket (bắt buộc có cả domain `ITMOment Booth` lẫn `ITMOment Gallery`):

```json
[
  {
    "AllowedOrigins": [
      "https://photobooth-itmo.vercel.app",
      "https://livegallery-itmo.vercel.app",
      "http://localhost:5173",
      "http://localhost:4173"
    ],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag", "Content-Length"],
    "MaxAgeSeconds": 3600
  }
]
```

4. Tạo **Object Lifecycle Rule** xóa tự động sau **30 ngày** (khớp `expires_at` trong PostgreSQL).
5. Hệ thống tự khóa cứng ở **9.5 GB** qua RPC `get_active_r2_storage_bytes()` (trả `HTTP 507` khi đầy; có thể đặt `R2_MAX_STORAGE_BYTES=0` để tạm ngắt upload khẩn cấp mà không ảnh hưởng khách đang xem ảnh).

### 2. Supabase Secrets & Deploy Edge Functions

```bash
supabase secrets set \
  LIVE_GALLERY_URL="https://livegallery-itmo.vercel.app" \
  ALLOWED_PHOTOBOOTH_ORIGINS="https://photobooth-itmo.vercel.app" \
  ALBUM_SIGNING_SECRET="<chuoi-ngau-nhien-32-byte>" \
  R2_ACCOUNT_ID="<cloudflare-account-id>" \
  R2_ACCESS_KEY_ID="<r2-access-key-id>" \
  R2_SECRET_ACCESS_KEY="<r2-secret-access-key>" \
  R2_BUCKET_NAME="khoanhkhac-albums"

supabase functions deploy album-publish album-manifest
```

---

## Triển khai lên Vercel

Tệp `vercel.json` đã cấu hình sẵn:
- **SPA Rewrite:** Điều hướng `/i/<share_code>`, `/create` về `/index.html` (giữ nguyên `/assets/*`, `/_vercel/*`, `/favicon.svg`, `/robots.txt`).
- **Cache bất biến:** `Cache-Control: public, max-age=31536000, immutable` cho `/assets/*`.
- **Bảo mật & Quyền riêng tư:** `HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow, noarchive` cho `/i/*`, và **CSP chặt** khóa theo đúng SHA-256 của đoạn inline script theme trong `index.html` (nếu sửa script trong `index.html`, nhớ cập nhật hash tương ứng — `tests/r2.test.ts` sẽ kiểm tra tự động).

Cài đặt trong **Vercel Project Settings**:
- Framework Preset: **Vite** · Build Command: `pnpm run build` · Output Directory: `dist`.
- Environment Variables: `VITE_SUPABASE_URL` (và tùy chọn `VITE_GALLERY_API_URL`).
