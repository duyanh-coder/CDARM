# AGENT.md — Hướng dẫn cho AI Agent & Computer Use

Tài liệu này cung cấp ngữ cảnh, quy chuẩn giao diện và kịch bản kiểm thử để **AI Coding Agent** và **Computer Use Agent** (kiểm thử GUI trên `window_os` và `mac_os`) có thể build, chạy và xác minh ứng dụng **CDARM** một cách chính xác, an toàn.

---

## 1. Thông tin nhanh về ứng dụng

- **Tên ứng dụng:** `CDARM`
- **Mục tiêu:** Remote PC nhỏ gọn cho làm việc từ xa (Windows & macOS).
- **Cửa sổ chính (Window Title):** `CDARM`
- **Cửa sổ điều khiển phiên (Remote Session Window):** `CDARM - Remote Session [<TargetID>]`
- **Cổng mạng mặc định (LAN / Direct / Loopback):**
  - Signaling / Control: `TCP/UDP 21115` (hoặc cấu hình trong Settings)
  - Media / Data Stream: `UDP 21116` (P2P / QUIC / WebRTC)

---

## 2. Quy chuẩn UI để Computer Use dễ nhận diện

Khi phát triển frontend (`src/`), mọi thành phần tương tác chính **bắt buộc** giữ nguyên text hiển thị, `aria-label` và `data-testid` theo bảng dưới đây để Computer Use có thể click và đọc trạng thái ổn định:

| Thành phần UI | Label hiển thị | `data-testid` | Mô tả trạng thái |
| :--- | :--- | :--- | :--- |
| **Mã máy (Host ID)** | `Your ID` | `host-id-value` | Chuỗi 9 chữ số (VD: `123 456 789`) |
| **Mã PIN tạm thời** | `One-time PIN` | `host-pin-value` | Chuỗi 6 ký tự/số, có nút làm mới |
| **Nút làm mới PIN** | `Refresh PIN` | `btn-refresh-pin` | Tạo PIN mới, vô hiệu hóa PIN cũ |
| **Ô nhập ID đích** | `Remote ID` | `input-remote-id` | Placeholder: `Enter Remote ID or IP` |
| **Ô nhập PIN/Pass** | `PIN / Password` | `input-remote-pin` | Kiểu password (có nút hiện/ẩn) |
| **Nút Kết nối** | `Connect` | `btn-connect` | Chuyển sang `Connecting...` khi đang gọi |
| **Trạng thái kết nối** | `Ready` / `Connected` / `Offline` | `connection-status` | Hiển thị màu xanh (`Ready`/`Connected`), đỏ (`Offline`/`Error`) |
| **Thanh công cụ phiên** | Toolbar trên cùng | `session-toolbar` | Chứa nút `Display`, `Clipboard`, `Send File`, `Quality`, `Disconnect` |
| **Nút Ngắt kết nối** | `Disconnect` | `btn-disconnect` | Đóng phiên remote và trả về màn hình chính |
| **Cài đặt** | `Settings` | `btn-settings` | Mở modal cấu hình (Port, Unattended Password, Quality) |
| **Trạng thái Host ngầm** | `Background Agent` | `host-agent-status` | Hiển thị `Running` / `Stopped` |
| **Nút chấp nhận kết nối (Host)** | `Accept` | `btn-accept-incoming` | Chấp nhận phiên kết nối đến trên máy Host |
| **Nút từ chối kết nối (Host)** | `Dismiss` | `btn-reject-incoming` | Từ chối phiên kết nối đến trên máy Host |
| **Bật/tắt Unattended Access** | `Unattended Access` | `toggle-unattended` | Cho phép kết nối tự động bằng mật khẩu cố định |

---

## 3. Lệnh Build & Kiểm tra trước khi mở GUI

### Trên Windows (`window_os`)
```powershell
# Kiểm tra code Rust & test unit
cd src-tauri; cargo test; cd ..

# Chạy app ở chế độ dev (mở cửa sổ GUI)
npm run tauri dev
```

### Trên macOS (`mac_os`)
```bash
# Kiểm tra code Rust & test unit
(cd src-tauri && cargo test)

# Chạy app ở chế độ dev
npm run tauri dev
```

> **Lưu ý cho Computer Use trên macOS:** Nếu app báo thiếu quyền `Screen Recording` hoặc `Accessibility`, cửa sổ CDARM sẽ hiển thị banner cảnh báo `Missing Permissions` kèm nút `Open System Settings`. Agent cần ghi nhận trạng thái này (hoặc báo người dùng cấp quyền nếu sandbox không tự bấm được TCC prompt).

---

## 4. Kịch bản kiểm thử bằng Computer Use (E2E Checklist)

Khi dùng Computer Use để kiểm tra app CDARM, thực hiện lần lượt các bước sau:

### TC-01: Khởi động & Trạng thái sẵn sàng
- **Hành động:** Mở ứng dụng `CDARM`.
- **Kỳ vọng:**
  - Cửa sổ `CDARM` xuất hiện trong vòng `< 3 giây`, kích thước gọn nhẹ (mặc định ~`720x480`).
  - `connection-status` hiển thị `Ready` (nếu có mạng/signaling) hoặc `LAN Only` (nếu offline).
  - `host-id-value` và `host-pin-value` hiển thị đầy đủ, không trống.

### TC-02: Làm mới PIN & Sao chép ID
- **Hành động:** Click `btn-refresh-pin`.
- **Kỳ vọng:** Giá trị tại `host-pin-value` thay đổi sang mã mới khác mã cũ.

### TC-03: Kiểm tra Validation đầu vào
- **Hành động:** Để trống `input-remote-id` và click `btn-connect`.
- **Kỳ vọng:** App không crash, hiển thị thông báo lỗi rõ ràng (VD: `Please enter a valid Remote ID`).
- **Hành động:** Nhập ID không tồn tại (VD: `000000000`) và click `btn-connect`.
- **Kỳ vọng:** Sau timeout (5–10s), hiển thị `Peer not found or offline` và nút `Connect` có thể bấm lại.

### TC-04: Kết nối Loopback / LAN (2 máy hoặc 1 máy tự test)
- **Cảnh báo an toàn (QUAN TRỌNG):** Nếu test **Loopback trên cùng 1 máy**, **KHÔNG** di chuột vào vùng canvas đang stream chính màn hình hiện tại khi đang bật chế độ gửi input chuột liên tục (tránh hiệu ứng vô cực / cướp chuột). Nên dùng cờ `--view-only` hoặc test giữa 2 máy (Windows <-> macOS).
- **Hành động:** Nhập `Remote ID` (hoặc `127.0.0.1` trong chế độ Direct LAN) và `PIN`, click `btn-connect`.
- **Kỳ vọng:**
  - Mở cửa sổ/view phiên làm việc `CDARM - Remote Session`.
  - Hình ảnh màn hình máy đích hiển thị rõ nét, FPS ổn định (`>= 24 fps` trong LAN).
  - `session-toolbar` hiển thị ở cạnh trên.

### TC-05: Điều khiển Chuột & Bàn phím
- **Hành động:** Trong cửa sổ phiên remote, click vào một icon/vùng trống hoặc mở Notepad/TextEdit trên máy đích và gõ chuỗi `CDARM_TEST_OK`.
- **Kỳ vọng:** Chuỗi `CDARM_TEST_OK` xuất hiện chính xác trên máy đích. Tổ hợp phím `Ctrl+C`/`Ctrl+V` (Windows) hoặc `Cmd+C`/`Cmd+V` (macOS) hoạt động đúng.

### TC-06: Đồng bộ Clipboard & Truyền File
- **Hành động:** Copy đoạn text `CDARM_CLIP_123` ở máy điều khiển, chuyển sang máy đích và dán (`Paste`). Sau đó dùng nút `Send File` chọn 1 file `.txt` nhỏ (`< 1 MB`).
- **Kỳ vọng:** Text dán ra đúng `CDARM_CLIP_123`; file `.txt` nhận được ở thư mục `Downloads/CDARM` (hoặc thư mục đã chọn) bên máy đích với kích thước khớp 100%.

### TC-07: Ngắt kết nối & Thu dọn tài nguyên
- **Hành động:** Click `btn-disconnect` trên `session-toolbar`.
- **Kỳ vọng:** Phiên đóng ngay lập tức, quay về màn hình chính `CDARM`, RAM/CPU trở về mức nghỉ (`< 1% CPU`).

---

## 5. Quy tắc dành cho Agent khi sửa code

1. **Không phá vỡ `data-testid`:** Nếu đổi giao diện, luôn giữ nguyên các `data-testid` ở Mục 2.
2. **Tách biệt code theo OS:** Code đặc thù hệ điều hành phải đặt trong module riêng và dùng `#[cfg(target_os = "windows")]` / `#[cfg(target_os = "macos")]`.
3. **Ưu tiên sự gọn nhẹ:** Không thêm dependency nặng không cần thiết (không nhúng Chromium/Electron, không nhúng FFmpeg binary khổng lồ nếu OS đã có sẵn MediaFoundation/VideoToolbox).
4. **Bảo mật log:** Tuyệt đối không in `PIN`, `Password`, hoặc `Session Key` dạng plaintext ra console/file log.
