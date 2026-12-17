# CDARM — Compact Desktop & Remote Management

**CDARM** là ứng dụng điều khiển máy tính từ xa (Remote PC) **nhỏ gọn, độ trễ thấp**, thiết kế chuyên biệt cho nhu cầu **làm việc từ xa** trên cả **Windows (`window_os`)** và **macOS (`mac_os`)**.

---

## Tải về (Downloads — v0.2.0)

| Hệ điều hành | Loại gói | Dung lượng | Link tải trực tiếp |
| :--- | :--- | :--- | :--- |
| **Windows (x64)** | Bộ cài đặt nhanh (`.exe` NSIS) | ~1.1 MB | [Tải CDARM_0.2.0_x64-setup.exe](https://github.com/duyanh-coder/CDARM/raw/main/releases/v0.2.0/CDARM_0.2.0_x64-setup.exe) |
| **Windows (x64)** | Bộ cài đặt doanh nghiệp (`.msi`) | ~1.6 MB | [Tải CDARM_0.2.0_x64_en-US.msi](https://github.com/duyanh-coder/CDARM/raw/main/releases/v0.2.0/CDARM_0.2.0_x64_en-US.msi) |
| **Windows (x64)** | Bản chạy ngay không cần cài (`Portable`) | ~2.9 MB | [Tải CDARM_0.2.0_x64-portable.exe](https://github.com/duyanh-coder/CDARM/raw/main/releases/v0.2.0/CDARM_0.2.0_x64-portable.exe) |
| **Android (arm64)** | File cài đặt `.apk` (Client điều khiển PC từ xa) | ~5.4 MB | [Tải CDARM_0.2.0_android-arm64.apk](https://github.com/duyanh-coder/CDARM/raw/main/releases/v0.2.0/CDARM_0.2.0_android-arm64.apk) |
| **macOS (Apple Silicon & Intel)** | Bộ cài đặt `.dmg` Universal | — | Xem [GitHub Releases](https://github.com/duyanh-coder/CDARM/releases) (build tự động qua GitHub Actions) |

> **Lưu ý:** Toàn bộ các bản build phát hành mới nhất (Windows & macOS) cũng được cập nhật tại trang **[Releases](https://github.com/duyanh-coder/CDARM/releases)**.

---

## Mục tiêu & Đặc điểm nổi bật

- **Nhỏ gọn & Nhẹ (Lightweight):** Dung lượng bộ cài mục tiêu `< 15 MB`, tiêu tốn RAM thấp khi chạy nền, khởi động nhanh.
- **Đa nền tảng (Cross-platform):** Hỗ trợ điều khiển chéo giữa **Windows 10/11** và **macOS (Apple Silicon & Intel, macOS 13+)**.
- **Tối ưu cho làm việc từ xa:**
  - Truyền hình ảnh màn hình mượt mà (H.264 / VP8 hardware-accelerated khi khả dụng, tự động điều chỉnh bitrate theo băng thông).
  - Điều khiển chuột & bàn phím chính xác, hỗ trợ ánh xạ phím tắt giữa Windows (`Ctrl`) và macOS (`Cmd`).
  - Đồng bộ Clipboard 2 chiều (Text).
  - Truyền file nhanh (kéo thả hoặc chọn file).
  - Hỗ trợ đa màn hình (chọn màn hình cần điều khiển).
- **Bảo mật:** Mã hóa đầu cuối (E2EE / DTLS-SRTP hoặc Noise Protocol), xác thực bằng **Device ID + PIN động / Mật khẩu cố định** (Unattended Access).

---

## Kiến trúc công nghệ đề xuất

| Thành phần | Công nghệ | Lý do lựa chọn |
| :--- | :--- | :--- |
| **Core & Backend** | Rust | Hiệu năng cao, an toàn bộ nhớ, binary nhỏ gọn, gọi trực tiếp OS API |
| **Desktop UI** | Tauri v2 (HTML/TS tối giản) | Sử dụng WebView có sẵn của OS (WebView2 / WKWebView), nhẹ hơn Electron rất nhiều |
| **Screen Capture** | Windows: DXGI Desktop Duplication<br>macOS: ScreenCaptureKit | Tốc độ cao, tiêu tốn ít CPU |
| **Input Injection** | Windows: Win32 `SendInput`<br>macOS: `CGEvent` | Độ trễ thấp, chuẩn xác cho phím tắt làm việc |
| **Video Codec** | H.264 (MediaFoundation / VideoToolbox) + fallback software | Tận dụng phần cứng để giảm tải CPU/pin |
| **Networking** | QUIC (`quinn`) hoặc WebRTC (`str0m` / `webrtc-rs`) + Signaling/Relay server nhẹ | Xuyên NAT (STUN/TURN/Hole Punching), độ trễ thấp |

---

## Cấu trúc thư mục dự kiến

```text
CDARM/
├── README.md               # Tổng quan dự án, hướng dẫn cài đặt & chạy
├── AGENT.md                # Hướng dẫn dành cho AI Agent & Computer Use kiểm thử
├── PLAN.md                 # Kế hoạch phát triển chi tiết theo từng giai đoạn
├── src-tauri/              # Rust backend (capture, encode, input, network, Tauri commands)
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs
│       ├── capture/        # Screen capture cho Windows & macOS
│       ├── input/          # Mouse & Keyboard injection
│       ├── codec/          # Video encode / decode
│       ├── network/        # P2P / Relay / E2EE session
│       └── clipboard/      # Clipboard sync & file transfer
├── src/                    # Frontend UI (Tauri WebView)
│   ├── index.html
│   ├── main.ts
│   └── styles.css
└── server/                 # Signaling & Relay server tối giản (Rust/Go)
```

---

## Yêu cầu hệ thống & Quyền (Permissions)

### Windows (`window_os`)
- Windows 10 (1903+) hoặc Windows 11 (x64 / ARM64).
- WebView2 Runtime (thường có sẵn trên Windows 10/11).
- Cho phép kết nối mạng qua Windows Defender Firewall khi lần đầu chạy.

### macOS (`mac_os`)
- macOS 13 Ventura trở lên (Universal Binary: `aarch64-apple-darwin` & `x86_64-apple-darwin`).
- Bắt buộc cấp 2 quyền trong **System Settings > Privacy & Security** khi làm Host (máy bị điều khiển):
  1. **Screen & System Audio Recording** (Ghi màn hình)
  2. **Accessibility** (Trợ năng — để điều khiển chuột & bàn phím)

---

## Hướng dẫn Build & Chạy (Dành cho Dev / Test)

> *Lưu ý: Các lệnh dưới đây áp dụng sau khi khởi tạo khung dự án Tauri + Rust.*

### Chạy môi trường Development
```bash
# Cài đặt dependencies frontend
npm install

# Chạy app ở chế độ dev
npm run tauri dev
```

### Build bản phát hành (Production)
```bash
# Build installer gọn nhẹ cho OS hiện tại (.msi/.exe trên Windows, .dmg/.app trên macOS)
npm run tauri build
```

### Kiểm thử nhanh cục bộ (Loopback Test)
1. Mở CDARM ở chế độ Host (hoặc chạy với cờ `--loopback-test` nếu đã tích hợp).
2. Lấy **Your ID** và **PIN** hiển thị trên màn hình chính.
3. Nhập ID/PIN vào phần **Connect to Remote PC** (trên cùng máy hoặc máy thứ 2 trong LAN) để kiểm tra luồng kết nối, hình ảnh và điều khiển.

---

## Tài liệu liên quan

- [Guide.md](./Guide.md): **Hướng dẫn cài đặt & sử dụng chi tiết** (Windows, macOS, Android, Relay Server, Bore, Cloudflare TCP Tunnel, Tailscale).
- [PLAN.md](./PLAN.md): Lộ trình thiết kế, các Phase triển khai và tiêu chí nghiệm thu.
- [AGENT.md](./AGENT.md): Quy chuẩn vận hành và kịch bản kiểm thử tự động bằng **Computer Use**.
