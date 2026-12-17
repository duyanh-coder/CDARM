# Hướng dẫn Cài đặt & Sử dụng **CDARM**

**CDARM** (*Compact Desktop & Remote Management*) là ứng dụng điều khiển máy tính từ xa **nhỏ gọn, mã hóa đầu cuối E2EE (`ChaCha20Poly1305`)**, hỗ trợ **Windows**, **macOS** và **Android** (Client điều khiển).

---

## 1. Hướng dẫn Cài đặt

### A. Trên Windows (`window_os` — Làm Host hoặc Client)
1. Tải 1 trong 3 gói phát hành tại mục **Downloads** trong [README.md](./README.md):
   - **Bản cài đặt nhanh (khuyên dùng):** `CDARM_0.2.0_x64-setup.exe`
   - **Bản doanh nghiệp:** `CDARM_0.2.0_x64_en-US.msi`
   - **Bản chạy ngay không cần cài:** `CDARM_0.2.0_x64-portable.exe`
2. Khi mở lần đầu, nếu **Windows Defender Firewall** hiện thông báo, bấm **Allow access** (cho phép cả Private/Public network) để nhận kết nối LAN.
3. Khi chạy trên máy cần được điều khiển, CDARM tự chạy kèm icon ở **System Tray** (khay hệ thống góc phải dưới).

### B. Trên macOS (`mac_os` — Làm Host hoặc Client)
1. Tải file `.dmg` từ trang **GitHub Releases** (hoặc build từ source bằng `npm run tauri build`).
2. Kéo **CDARM.app** vào thư mục **Applications**.
3. Nếu làm máy **Host** (máy bị điều khiển), bắt buộc cấp 2 quyền trong **System Settings → Privacy & Security**:
   - **Screen & System Audio Recording** (Ghi màn hình)
   - **Accessibility** (Trợ năng — để điều khiển chuột & bàn phím)

### C. Trên Android (Làm Client điều khiển PC từ xa)
1. Tải file `CDARM_0.2.0_android-arm64.apk` về điện thoại.
2. Cho phép cài đặt ứng dụng từ nguồn không xác định (*Install unknown apps*) và tiến hành cài đặt.

---

## 2. Hướng dẫn Sử dụng

### A. Chuẩn bị trên máy được điều khiển (Host — Windows / macOS)
1. Mở **CDARM**, xem thông tin tại thẻ **Máy này (This Desk)**:
   - **Your ID (Mã 9 số):** Dùng khi kết nối qua Relay Server / Internet.
   - **IP LAN:** Dùng khi kết nối trực tiếp trong cùng mạng Wi-Fi / LAN (VD: `192.168.1.15`).
   - **PIN một lần:** Mã bảo mật ngẫu nhiên (có nút **Đổi PIN** bất cứ lúc nào).
2. Chuyển sang tab **`⚙ Setting`** để cấu hình nâng cao:
   - **Truy cập không cần xác nhận (Unattended Access):** Đặt mật khẩu cố định để tự đăng nhập khi không có người ngồi trước máy.
   - **Tự động Chấp nhận (Auto-Accept):** Bật để tự động cho phép kết nối khi đúng PIN (không cần bấm nút `Accept`).
   - **Quyền phiên kết nối:** Bật/tắt quyền Chuột & Bàn phím, Clipboard, Truyền File.

### B. Điều khiển từ máy khác hoặc điện thoại Android (Client)
1. Chọn ngôn ngữ giao diện ở góc trên bên phải (**Tiếng Việt** / **English**).
2. Nhập **IP LAN** (nếu cùng Wi-Fi) hoặc **Mã 9 chữ số** (nếu dùng Relay Server) và **PIN / Mật khẩu** vào thanh kết nối trên cùng → bấm **Kết nối (Connect)**.
3. **Mẹo kết nối nhanh:**
   - Tick **Lưu Địa chỉ & PIN/Mật khẩu** để tự nhớ cho lần mở app sau.
   - Hoặc bấm **`+ Lưu máy (+ Save Account)`** để lưu nhiều máy cố định và bấm **Kết nối nhanh (1-Click Connect)** chỉ với 1 chạm.
   - Mục **Lịch sử kết nối (Recent)** tự động lưu các máy bạn đã từng kết nối thành công.

### C. Thao tác trong phiên điều khiển (Session View)
- **Thanh công cụ trên cùng:**
  - `⛶ Toàn màn hình (Fullscreen)`: Phóng rộng toàn màn hình.
  - `🖱 Con trỏ: BẬT/TẮT`: Hiện/ẩn con trỏ mũi tên ảo trên màn hình remote.
  - `-` / `100%` / `+`: **Zoom In / Zoom Out** (100% – 300%) và cuộn xem chi tiết trên điện thoại.
  - `⌨ Phím (Keys)`: Mở thanh phím chức năng (`Esc`, `Tab`, `Enter`, `Win/Cmd`, `Alt+Tab`, `Ctrl+C/V/Z`, `Ctrl+Alt+Del`, `F1–F12`) và ô **gõ chữ bằng bàn phím ảo Android**.
  - `Display` / `Clipboard` / `Gửi File` / `Quality` / `Ngắt kết nối`.
- **Nút Menu Nổi (`☰` góc phải dưới — tương tự AnyDesk):**
  - Chứa nhanh: **Fullscreen**, **Hiện/Ẩn con trỏ**, **Zoom**, **Bàn phím Android**, **3 chế độ chuột** (*Touchpad Di chuyển/Chạm*, *Chạm trực tiếp Direct*, *Kéo thả Drag Mode*, *Chuột phải*), **Phím nhanh** và **Ngắt kết nối**.

---

## 3. Hướng dẫn Remote từ xa qua Internet / 4G (Khi không cùng Wi-Fi)

Để kết nối từ xa qua Internet bằng **mã 9 chữ số**, CDARM cần 1 server trung gian `cdarm-relay` (mã nguồn nằm trong thư mục [`server/`](./server)).

### Phương án 1: Có VPS / Cloud riêng (Khuyên dùng cho ổn định lâu dài)
1. Trên VPS (mở cổng **TCP 21117**), chạy:
   ```bash
   cd server
   cargo run --release
   # Hoặc bằng Docker:
   docker build -t cdarm-relay .
   docker run -d --name cdarm-relay -p 21117:21117 --restart unless-stopped cdarm-relay
   ```
2. Trên cả máy **Host** và **Client/Android**, vào **`⚙ Tùy chọn (Options)`** → nhập `IP_VPS:21117` vào ô **Relay Server** → bấm **Lưu**.
3. Khi màn hình chính hiện **`Relay: Connected`**, nhập **mã 9 chữ số** + **PIN** để kết nối từ mọi nơi.

### Phương án 2: Không có VPS — Dùng `bore.pub` (Miễn phí, chạy được cả từ Android 4G)
1. Cài `bore-cli` 1 lần trên máy tính:
   ```powershell
   cargo install bore-cli
   ```
2. Mở 2 cửa sổ terminal trên máy tính:
   - Terminal 1: `cd server; cargo run --release`
   - Terminal 2: `bore local 21117 --to bore.pub` *(nhận địa chỉ dạng `bore.pub:41234`)*
3. Nhập `bore.pub:41234` vào ô **Relay Server** trong **⚙ Tùy chọn** trên cả **Host** và **Android** → kết nối bằng **mã 9 chữ số**.

### Phương án 3: Không có VPS — Dùng Cloudflare TCP Tunnel (`cloudflared`, cho PC ↔ PC)
> *Lưu ý: Cloudflare TCP Tunnel yêu cầu có 1 tên miền gắn Cloudflare (Free) và chạy `cloudflared` ở cả 2 đầu PC (chưa hỗ trợ trực tiếp trên Android).*
1. Trên máy Host chạy `cdarm-relay` ở cổng `21117`.
2. Tạo và chạy tunnel:
   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create cdarm-relay
   cloudflared tunnel route dns cdarm-relay relay.tenmiencuaban.com
   cloudflared tunnel run --url tcp://localhost:21117 cdarm-relay
   ```
3. Trên máy Client (Windows/macOS), chạy:
   ```powershell
   cloudflared access tcp --hostname relay.tenmiencuaban.com --url localhost:21117
   ```
4. Nhập `127.0.0.1:21117` vào ô **Relay Server** trên cả 2 máy và kết nối bằng **mã 9 chữ số**.

### Phương án 4: Dùng Tailscale (Không cần chạy `cdarm-relay`, hỗ trợ Android + Windows + macOS)
1. Cài app **Tailscale** miễn phí trên các thiết bị và đăng nhập cùng 1 tài khoản.
2. Lấy IP ảo Tailscale của máy tính (dạng `100.x.x.x`) nhập trực tiếp vào **CDARM** để kết nối xuyên mọi mạng như đang ở trong LAN.

---

## 4. Xử lý sự cố thường gặp

- **Không kết nối được trong LAN:** Kiểm tra 2 máy có cùng lớp mạng Wi-Fi không, và đã cho phép **CDARM** qua Windows Defender Firewall chưa.
- **Không điều khiển được chuột/phím trên macOS:** Kiểm tra lại quyền **Accessibility** và **Screen Recording** trong *System Settings → Privacy & Security*.
- **File gửi sang PC lưu ở đâu?** Toàn bộ file nhận được tự động lưu an toàn tại thư mục `Downloads/CDARM` trên máy đích.
