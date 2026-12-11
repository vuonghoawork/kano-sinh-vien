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
      ".write": "auth != null && root.child('admins').child(auth.uid).val() === true",
      "donation": {
        ".validate": "newData.hasChildren(['enabled'])",
        "enabled": { ".validate": "newData.isBoolean()" },
        "url": { ".validate": "newData.isString() && newData.val().length <= 1000" },
        "purpose": { ".validate": "newData.isString() && newData.val().length <= 280" },
        "bank": { ".validate": "newData.isString() && newData.val().length <= 100" },
        "recipient": { ".validate": "newData.isString() && newData.val().length <= 100" },
        "account": { ".validate": "newData.isString() && newData.val().length <= 40" },
        "qr": { ".validate": "newData.isString() && newData.val().length <= 174796" },
        "amounts": {
          ".validate": "newData.hasChild('0')",
          "$index": {
            ".validate": "($index === '0' || $index === '1' || $index === '2') && newData.isNumber() && newData.val() > 0 && newData.val() <= 1000000000"
          }
        },
        "$other": { ".validate": false }
      }
    },
    "shared_templates": {
      ".read": true,
      ".write": "auth != null && root.child('admins').child(auth.uid).val() === true"
    },
    "site_stats": {
      "total": {
        ".read": true,
        "$uid": {
          ".write": "auth != null && auth.uid == $uid && auth.token.firebase.sign_in_provider == 'anonymous' && !root.child('site_stats').child('total').isNumber() && !data.exists() && newData.exists()",
          ".validate": "newData.val() === true"
        }
      },
      "daily": {
        "$date": {
          ".read": true,
          "$uid": {
            ".write": "auth != null && auth.uid == $uid && auth.token.firebase.sign_in_provider == 'anonymous' && !root.child('site_stats').child('daily').child($date).isNumber() && !data.exists() && newData.exists() && $date.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)",
            ".validate": "newData.val() === true"
          }
        }
      },
      "online": {
        ".read": true,
        "$uid": {
          "$connectionId": {
            ".write": "auth != null && auth.uid == $uid && auth.token.firebase.sign_in_provider == 'anonymous'",
            ".validate": "newData.val() === true"
          }
        }
      }
    }
  }
}
```

**Đảm bảo bảo mật tuyệt đối:**
- `users/$uid`: Dữ liệu cá nhân (Nhật ký, Tài chính, Sức khỏe, TKB, Kanban) **chỉ chính chủ tài khoản đọc/ghi được** — ngay cả Quản trị viên cũng không xem được dữ liệu riêng tư của thành viên.
- `announcements` & `shared_templates`: Mọi người đều đọc được, **chỉ Quản trị viên** mới được phát thông báo & mẫu chung.
- `user_directory`: Chỉ lưu tên, email và thời gian hoạt động gần nhất để Admin xem số lượng thành viên & cấp/gỡ quyền đồng quản trị.
- `announcements/donation`: Cấu hình ủng hộ dùng quyền đọc công khai và quyền ghi của quản trị viên đã có ở `announcements`. Với Firebase mặc định của Kano, bạn có thể lưu từ ứng dụng mà không cần tạo nhánh này trước. Nếu dự án riêng đã cấp quyền cho `public_settings/donation`, ứng dụng vẫn đọc và lưu ở nhánh đó.
- `site_stats` lưu các mã khách ẩn danh. **Đang hoạt động** đếm trình duyệt còn ít nhất một kết nối mở. Firebase gỡ kết nối khi phát hiện tab đóng hoặc đường truyền bị ngắt. **Hôm nay** tính theo giờ Việt Nam, còn **Tổng khách** tính từ khi bật nhánh mới. Mỗi mã khách chỉ được ghi một lần cho tổng và một lần mỗi ngày.

Vào **Authentication → Sign-in method → Anonymous** và bật đăng nhập ẩn danh nếu chưa bật. Trong **Realtime Database → Rules**, sao chép riêng nhánh `site_stats` ở trên vào bên trong đối tượng `rules` hiện tại, rồi bấm **Publish**. Firebase tự tạo bản ghi khi khách truy cập. Một khách dùng nhiều hồ sơ trình duyệt hoặc thiết bị sẽ được tính riêng trên mỗi hồ sơ.

Nếu `site_stats` đã có Rules dùng bộ đếm số, hãy thay nguyên nhánh Rules đó bằng nhánh ở trên để quyền ghi theo mã khách có hiệu lực. Nếu tab Data đã có số tại `site_stats/total` hoặc `site_stats/daily/<ngày>`, hãy giữ bản sao trước khi chuyển dữ liệu. Số tổng cũ chỉ chứa số lượt, nên không thể dùng nó để suy ra danh sách khách duy nhất.

Trong Kano, mở **Quản trị → Ủng hộ**, nhập đường dẫn HTTPS hoặc thông tin chuyển khoản, rồi bật **Công bố kênh ủng hộ** và lưu. Chỉ tải lên mã QR và thông tin tài khoản dành để công khai. Công tắc công bố điều khiển hiển thị trong ứng dụng. Xóa dữ liệu tài khoản và ảnh QR khỏi cấu hình nếu muốn ngừng công khai chúng.

## Bước 3: Kích hoạt quyền Quản trị viên đầu tiên cho chính bạn (1 lần duy nhất — không cần `?admin=1`)
1. Mở web Kano bình thường → bấm **Đăng nhập bằng Google** với tài khoản Gmail của bạn.
2. Vào Firebase Console → **Build → Authentication → tab Users** → copy mã ở cột **User UID** tương ứng với Gmail của bạn *(hoặc xem trong Realtime Database → Data → `user_directory`)*.
3. Vào Firebase Console → **Build → Realtime Database → tab Data** → bấm dấu **`+`** ở gốc dữ liệu, thêm:
   - Name: `admins` → bên trong thêm Name: `<UID_cua_ban>`, Value: `true` → bấm **Add**.
4. Tải lại trang Kano (`F5`) → bạn sẽ tự động hiện huy hiệu **👑 Quản trị viên** và có toàn quyền phát thông báo, phát mẫu chung, xem danh sách thành viên, cấp/gỡ quyền Admin và chỉnh cấu hình Firebase!
