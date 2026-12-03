# Hướng dẫn bật Đồng bộ 2 chiều Realtime miễn phí (Firebase Spark Plan — 0đ)

Chỉ cần **chủ app thiết lập 1 lần duy nhất (~3 phút)**. Sau khi điền cấu hình vào `js/cloud-sync.js` (hoặc dán trong phần cài đặt), cả bạn và bạn bè chỉ cần bấm **1 nút "Đăng nhập bằng Google"** là Laptop ↔ Điện thoại tự đồng bộ 2 chiều theo thời gian thực!

---

## Bước 1: Tạo Project Firebase miễn phí
1. Truy cập `https://console.firebase.google.com/` → bấm **Add project** (đặt tên ví dụ `kano-sinh-vien`, có thể tắt Google Analytics cho nhanh).
2. Trong Project vừa tạo, bấm biểu tượng **`</>` (Web)** để đăng ký Web App → đặt tên `Kano Web` → copy đoạn `firebaseConfig` (chứa `apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId`).

## Bước 2: Bật Đăng nhập Google (Authentication)
1. Menu trái chọn **Build → Authentication → Get started**.
2. Tab **Sign-in method** → chọn **Google** → bật **Enable** → chọn email hỗ trợ → **Save**.
3. Tab **Settings → Authorized domains** → bấm **Add domain** và thêm:
   - `vuonghoawork.github.io`
   - *(mặc định `localhost` đã có sẵn để test cục bộ)*

## Bước 3: Bật Realtime Database & cài Security Rules riêng tư
1. Menu trái chọn **Build → Realtime Database → Create Database** (chọn khu vực **Singapore** cho nhanh, chọn chế độ **Start in locked mode**).
2. Copy dòng **Database URL** (dạng `https://kano-sinh-vien-default-rtdb.asia-southeast1.firebasedatabase.app`) nếu `firebaseConfig` ở Bước 1 chưa có trường `databaseURL`.
3. Vào tab **Rules** của Realtime Database, dán đúng đoạn quy tắc bảo mật sau rồi bấm **Publish** (đảm bảo mỗi sinh viên chỉ đọc/ghi được đúng dữ liệu của tài khoản Google của chính họ):

```json
{
  "rules": {
    "users": {
      "$uid": {
        ".read": "auth != null && auth.uid == $uid",
        ".write": "auth != null && auth.uid == $uid"
      }
    }
  }
}
```

## Bước 4: Gắn vào Kano Sinh Viên
- **Cách A (Khuyên dùng để chia sẻ cho bạn bè):** Mở file `js/cloud-sync.js`, dán 5 giá trị (`apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId`) vào `DEFAULT_FIREBASE_CONFIG` rồi push lên GitHub Pages → mọi người vào web chỉ cần bấm **Đăng nhập bằng Google** là dùng ngay!
- **Cách B (Thử nhanh trên máy):** Mở app Kano → **Cài đặt App / Sao lưu** → mục **Đồng bộ 2 chiều Realtime (Firebase)** → dán `firebaseConfig` vào ô cấu hình → bấm **Lưu cấu hình Firebase** → bấm **Đăng nhập bằng Google**.
