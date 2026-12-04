# Hướng dẫn bật Đồng bộ 2 chiều Realtime & Phân quyền Quản trị viên (Firebase Spark — 0đ)

`DEFAULT_FIREBASE_CONFIG` của project `kano-sinh-vien-sync` đã được gắn sẵn trong `js/cloud-sync.js`. Thành viên mở web sẽ chỉ thấy nút **Đăng nhập bằng Google** gọn gàng (tự động ẩn phần cấu hình kỹ thuật Firebase).

---

## Bước 1: Bật Đăng nhập Google (Authentication)
1. Vào Firebase Console → **Build → Authentication → Get started**.
2. Tab **Sign-in method** → chọn **Google** → bật **Enable** → chọn email hỗ trợ → **Save**.
3. Tab **Settings → Authorized domains** → thêm `vuonghoawork.github.io` *(mặc định `localhost` đã có sẵn)*.

## Bước 2: Cài Security Rules phân quyền Quản trị viên / Thành viên
Vào **Build → Realtime Database → tab Rules**, dán đúng bộ quy tắc bảo mật sau rồi bấm **Publish**:

```json
{
  "rules": {
    "users": {
      "$uid": {
        ".read": "auth != null && auth.uid == $uid",
        ".write": "auth != null && auth.uid == $uid"
      }
    },
    "admins": {
      ".read": "auth != null && root.child('admins').child(auth.uid).val() === true",
      ".write": "auth != null && root.child('admins').child(auth.uid).val() === true",
      "$uid": {
        ".read": "auth != null && auth.uid == $uid"
      }
    },
    "user_directory": {
      ".read": "auth != null && root.child('admins').child(auth.uid).val() === true",
      "$uid": {
        ".write": "auth != null && (auth.uid == $uid || root.child('admins').child(auth.uid).val() === true)"
      }
    },
    "announcements": {
      ".read": true,
      ".write": "auth != null && root.child('admins').child(auth.uid).val() === true"
    },
    "shared_templates": {
      ".read": true,
      ".write": "auth != null && root.child('admins').child(auth.uid).val() === true"
    }
  }
}
```

**Đảm bảo bảo mật tuyệt đối:**
- `users/$uid`: Dữ liệu cá nhân (Nhật ký, Tài chính, Sức khỏe, TKB, Kanban) **chỉ chính chủ tài khoản đọc/ghi được** — ngay cả Quản trị viên cũng không xem được dữ liệu riêng tư của thành viên.
- `announcements` & `shared_templates`: Mọi người đều đọc được, **chỉ Quản trị viên** mới được phát thông báo & mẫu chung.
- `user_directory`: Chỉ lưu tên, email và thời gian hoạt động gần nhất để Admin xem số lượng thành viên & cấp/gỡ quyền đồng quản trị.

## Bước 3: Kích hoạt quyền Quản trị viên đầu tiên cho chính bạn (1 lần duy nhất — không cần `?admin=1`)
1. Mở web Kano bình thường → bấm **Đăng nhập bằng Google** với tài khoản Gmail của bạn.
2. Vào Firebase Console → **Build → Authentication → tab Users** → copy mã ở cột **User UID** tương ứng với Gmail của bạn *(hoặc xem trong Realtime Database → Data → `user_directory`)*.
3. Vào Firebase Console → **Build → Realtime Database → tab Data** → bấm dấu **`+`** ở gốc dữ liệu, thêm:
   - Name: `admins` → bên trong thêm Name: `<UID_cua_ban>`, Value: `true` → bấm **Add**.
4. Tải lại trang Kano (`F5`) → bạn sẽ tự động hiện huy hiệu **👑 Quản trị viên** và có toàn quyền phát thông báo, phát mẫu chung, xem danh sách thành viên, cấp/gỡ quyền Admin và chỉnh cấu hình Firebase!
