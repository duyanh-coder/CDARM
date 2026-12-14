# PLAN.md — Kế hoạch xây dựng ứng dụng Remote PC **CDARM**

## 1. Mục tiêu sản phẩm
Xây dựng **CDARM** — ứng dụng điều khiển máy tính từ xa chuyên cho **làm việc từ xa**, hoạt động mượt mà trên **Windows (`window_os`)** và **macOS (`mac_os`)**, đáp ứng các tiêu chí:
- **Nhỏ gọn:** Bộ cài `< 15 MB`, RAM khi nghỉ `< 50 MB`, khi stream `< 150 MB`.
- **Độ trễ thấp:** `< 50 ms` trong LAN, `< 120 ms` qua Internet (P2P).
- **An toàn:** Mã hóa đầu cuối (E2EE), xác thực bằng Device ID + One-time PIN hoặc Unattended Password.
- **Dễ kiểm thử:** Giao diện chuẩn hóa theo `AGENT.md` để **Computer Use** có thể tự động test E2E.

---

## 2. Lựa chọn Tech Stack

- **Backend / Core:** **Rust** — tốc độ gần C/C++, không cần runtime/GC, biên dịch ra binary duy nhất cho Windows (`x86_64-pc-windows-msvc`) và macOS (`aarch64-apple-darwin`, `x86_64-apple-darwin`).
- **UI Framework:** **Tauri v2** (Vanilla TypeScript + CSS tối giản) — tận dụng WebView2 (Windows) và WKWebView (macOS), không nhúng Chromium nên cực nhẹ (~8–12 MB tổng app), đồng thời giữ nguyên cấu trúc DOM + `data-testid` thân thiện với Computer Use.
- **Capture & Encode:**
  - Windows: `windows-rs` + **DXGI Desktop Duplication** + **MediaFoundation H.264**.
  - macOS: `screencapturekit` + **VideoToolbox H.264**.
- **Input Injection:**
  - Windows: Win32 `SendInput` (xử lý được cả UAC/màn hình khóa nếu chạy dạng Windows Service ở phase nâng cao).
  - macOS: `CoreGraphics` (`CGEventCreateMouseEvent`, `CGEventCreateKeyboardEvent`).
- **Transport / Network:**
  - **QUIC (`quinn`)** cho kênh điều khiển, clipboard và truyền file (multiplexing nhiều stream không bị head-of-line blocking).
  - **WebRTC (`str0m`)** hoặc **QUIC Unreliable Datagrams** cho video stream + **STUN/TURN** (hoặc Relay server tự viết bằng Rust) để xuyên NAT.

---

## 3. Lộ trình triển khai theo từng Phase

### Phase 0: Khởi tạo khung dự án & UI chuẩn hóa (Tuần 1)
- [ ] Khởi tạo workspace Tauri v2 + Rust (`src-tauri/`, `src/`).
- [ ] Thiết kế giao diện tối giản gồm 2 màn hình:
  1. **Home View:** Hiển thị `Your ID`, `One-time PIN`, nút `Refresh PIN`, form `Remote ID` + `PIN / Password` + `Connect`, trạng thái `Ready/Offline`, nút `Settings`.
  2. **Session View:** Canvas hiển thị màn hình remote + `session-toolbar` (`Display`, `Clipboard`, `Send File`, `Quality`, `Disconnect`).
- [ ] Gắn đầy đủ `data-testid` và `aria-label` theo đúng bảng quy chuẩn trong `AGENT.md`.
- [ ] Thêm cơ chế sinh `Device ID` (gắn với machine fingerprint) và `One-time PIN` ngẫu nhiên 6 ký tự.
- **Nghiệm thu:** Chạy được `npm run tauri dev` trên cả Windows & macOS; pass **TC-01, TC-02, TC-03** trong `AGENT.md`.

### Phase 1: Screen Capture & Video Pipeline (Tuần 2–3)
- [ ] Xây dựng trait `ScreenCapturer` chung trong `src-tauri/src/capture/`.
- [ ] Implement Windows capturer bằng DXGI Desktop Duplication (hỗ trợ multi-monitor, phát hiện dirty rects).
- [ ] Implement macOS capturer bằng `ScreenCaptureKit` + kiểm tra quyền `Screen Recording` (hiển thị banner hướng dẫn cấp quyền nếu thiếu).
- [ ] Tích hợp bộ mã hóa/giải mã phần cứng H.264 (MediaFoundation trên Windows, VideoToolbox trên macOS) và render lên `<canvas>` hoặc WebCodecs/WebGL ở frontend.
- **Nghiệm thu:** Capture & decode loopback 1080p đạt `>= 30 FPS`, CPU `< 15%`.

### Phase 2: Input Injection & Ánh xạ phím tắt (Tuần 4)
- [ ] Xây dựng trait `InputInjector` trong `src-tauri/src/input/`.
- [ ] Implement mouse move (tọa độ chuẩn hóa `0.0..1.0` để không phụ thuộc độ phân giải), click, double-click, scroll, drag-and-drop.
- [ ] Implement keyboard event với **OS Keymap Adapter**:
  - Tự động ánh xạ `Cmd` (macOS) <-> `Ctrl` (Windows) khi bật chế độ "Smart Work Keymap" (VD: Copy/Paste/Undo/Save).
  - Hỗ trợ gửi tổ hợp phím đặc biệt (`Ctrl+Alt+Del` hoặc `Alt+Tab` / `Cmd+Tab`).
- [ ] Kiểm tra quyền `Accessibility` trên macOS trước khi nhận input.
- **Nghiệm thu:** Pass **TC-05** trên cả kết nối Windows -> macOS và macOS -> Windows.

### Phase 3: Networking, Xuyên NAT & Bảo mật (Tuần 5–6)
- [ ] Hỗ trợ **Direct LAN Mode** (kết nối trực tiếp qua IP/Port `21115/21116` không cần internet).
- [ ] Viết **Signaling & Relay Server** tối giản (`server/`):
  - Đăng ký peer online theo `Device ID`.
  - Trao đổi SDP/ICE hoặc địa chỉ IP:Port công khai (STUN-like) để **UDP Hole Punching** kết nối P2P trực tiếp.
  - Fallback qua **Relay** khi cả 2 bên đều sau Symmetric NAT.
- [ ] Mã hóa đầu cuối (TLS 1.3 trên QUIC + xác thực phiên bằng PIN/Password qua PAKE hoặc challenge-response, không gửi password thô).
- [ ] Hỗ trợ **Unattended Access** (đặt mật khẩu cố định để tự vào máy văn phòng/máy nhà khi không có người bấm đồng ý).
- **Nghiệm thu:** Kết nối ổn định giữa 2 mạng khác nhau (VD: Wi-Fi nhà <-> 4G/văn phòng); pass **TC-04**.

### Phase 4: Tính năng làm việc từ xa (Tuần 7)
- [ ] **Clipboard Sync:** Tự động đồng bộ text 2 chiều khi copy ở máy này và focus sang cửa sổ remote.
- [ ] **File Transfer:** Gửi file qua stream QUIC riêng (có thanh tiến trình, không làm giật hình ảnh màn hình), lưu vào `Downloads/CDARM`.
- [ ] **Multi-monitor Switcher:** Nút `Display` trên `session-toolbar` cho phép chuyển giữa Màn hình 1, Màn hình 2 hoặc xem tất cả.
- [ ] **Adaptive Quality:** Tự động giảm bitrate/FPS khi mạng yếu, hoặc cho phép người dùng chọn thủ công (`Auto`, `Smooth 60fps`, `Sharp / Low Bandwidth`).
- **Nghiệm thu:** Pass **TC-06** và **TC-07**.

### Phase 5: Đóng gói gọn nhẹ & Kiểm thử tự động (Tuần 8)
- [ ] Tối ưu kích thước binary Rust (`opt-level = "z"`, `lto = true`, `strip = true` trong `Cargo.toml`).
- [ ] Build bộ cài:
  - Windows: `.msi` / `.exe` (NSIS) + bản **Portable `.exe`** (chạy ngay không cần cài).
  - macOS: `.dmg` Universal Binary (Apple Silicon + Intel).
- [ ] Chạy toàn bộ bộ test **TC-01 -> TC-07** bằng **Computer Use** trên cả `window_os` và `mac_os`, ghi nhận kết quả và sửa lỗi UI/UX.

---

## 4. Rủi ro kỹ thuật & Cách xử lý

| Rủi ro | Ảnh hưởng | Giải pháp |
| :--- | :--- | :--- |
| **macOS TCC Permissions** (Screen Recording & Accessibility) | Host macOS không truyền hình hoặc không nhận chuột/phím | Kiểm tra quyền ngay khi khởi động, hiện nút `Open System Settings` dẫn thẳng tới đúng mục Privacy |
| **UAC / Màn hình khóa trên Windows** | Không click được hộp thoại Administrator khi chạy quyền User thường | Giai đoạn đầu hiển thị cảnh báo; giai đoạn nâng cao chạy kèm Windows Service (`SYSTEM`) |
| **Khác biệt DPI / Retina (macOS) & Scaling (Windows)** | Con trỏ chuột bị lệch vị trí khi click | Luôn chuẩn hóa tọa độ chuột về tỷ lệ `[0.0, 1.0]` theo kích thước logical/physical của màn hình đang chọn |
| **Mạng công ty chặn P2P UDP** | Không kết nối trực tiếp được | Tự động fallback sang Relay qua TCP/QUIC cổng `443` |
