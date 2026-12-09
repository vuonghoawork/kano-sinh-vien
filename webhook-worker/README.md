# Kano Sinh Viên — Webhook Tự động Xác nhận Chuyển khoản (SePay / Casso → Firebase)

Worker miễn phí chạy trên **Cloudflare Workers** (100.000 lượt/ngày miễn phí), tự động bắt biến động số dư từ **SePay** hoặc **Casso** và kích hoạt ngay:
- **Gói Kano Pro** (`KANOPROHK...` / `KANOPROTD...`) → tự ghi `subscriptions/<uid>` + cập nhật `payment_orders/<orderCode>`
- **Ủng hộ nhà phát triển** (`KANODON...`) → tự cập nhật `donation_orders/<orderCode>` để web tự hiển thị lời cảm ơn.

---

## Cài đặt nhanh trong 5 phút

### Bước 1: Tạo Secret kết nối Firebase
1. Vào **Firebase Console → Project Settings → Service accounts → Generate new private key** (tải file `.json`).
2. Hoặc dùng Database Secret (nếu có).

### Bước 2: Deploy Cloudflare Worker (miễn phí)
```bash
cd webhook-worker
npx wrangler login
npx wrangler secret put WEBHOOK_SECRET
# Nhập 1 chuỗi bí mật bất kỳ (VD: kano_wh_2026_secret_xxx)

npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
# Dán toàn bộ nội dung file JSON Service Account từ Bước 1

npx wrangler deploy
```
Sau khi chạy xong, bạn sẽ nhận được URL dạng:
`https://kano-sinh-vien-webhook.<subdomain>.workers.dev`

### Bước 3: Gắn Webhook vào SePay (hoặc Casso)
- **Với SePay (sepay.vn):**
  1. Liên kết tài khoản ngân hàng (MB / Vietcombank / TPBank / ACB...).
  2. Vào **Webhooks → Thêm Webhook**:
     - **URL:** `https://kano-sinh-vien-webhook.<subdomain>.workers.dev`
     - **Kiểu chứng thực:** `API Key` → nhập đúng `WEBHOOK_SECRET` ở Bước 2.
     - **Sự kiện:** Chỉ chọn **Tiền vào (In)**.
- **Với Casso (casso.vn):**
  1. Vào **Thiết lập → Webhook → Thêm Webhook**:
     - **URL:** `https://kano-sinh-vien-webhook.<subdomain>.workers.dev`
     - **Secure Token:** nhập đúng `WEBHOOK_SECRET` ở Bước 2.

Xong! Từ lúc này, mỗi khi sinh viên quét mã VietQR trên **Kano Pro** hoặc **Ủng hộ nhà phát triển**, trình duyệt sẽ tự nhận tiền và kích hoạt trong **3–10 giây** mà không cần bấm bất kỳ nút xác nhận thủ công nào.
