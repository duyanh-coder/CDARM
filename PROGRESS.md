# PROGRESS.md — Trạng thái & Kịch bản Công việc CDARM

> File này lưu trữ trạng thái thực tế của từng giai đoạn phát triển **CDARM** tại local. Bất kỳ lúc nào quay lại làm việc, AI Agent hoặc lập trình viên chỉ cần đọc `PROGRESS.md` để biết đang ở giai đoạn nào và bước tiếp theo cần làm gì.

---

## Tổng quan tiến độ

| Giai đoạn | Tên giai đoạn | Trạng thái | Ghi chú |
| :--- | :--- | :--- | :--- |
| **Giai đoạn 1** | Cấu trúc dự án & Thiết kế UI kiểu AnyDesk (Client + Host Agent chạy ngầm) | **Hoàn thành** | Khung thư mục, UI Client, UI Session, UI Host Agent (Tray / Accept Popup), khung `src-tauri`, `npm run build` pass (`dist/` ~31.5 kB) |
| **Giai đoạn 2** | Kết nối Tauri Backend (ID, PIN, Unattended, Host State) & Kiểm thử UI Computer Use | **Hoàn thành** | Đã viết `state.rs` + 6 Tauri commands, `tauriBridge.ts`, tạo bộ icon Tauri (`icon.ico`/`icon.icns`), `cargo check` pass & pass 5/5 test UI Computer Use |
| **Giai đoạn 3** | Screen Capture & Video Pipeline (Windows & macOS) | **Hoàn thành** | `xcap` + `jpeg-encoder`, `list_displays`, `CaptureStreamManager` phát `cdarm://video-frame`, Session View hiển thị stream thật + FPS, `cargo test` & `npm run build` pass |
| **Giai đoạn 4** | Input Injection & Ánh xạ phím tắt Windows <-> macOS | **Hoàn thành** | `enigo` (`SendInput`/`CGEvent`), tọa độ chuẩn hóa đa màn hình, Smart Keymap `Ctrl`/`Cmd`, nút `Input: View Only / Interactive`, `cargo test` (3/3) & `npm run build` pass |
| **Giai đoạn 5** | Mạng Direct LAN, P2P Hole Punching, Relay & Bảo mật E2EE | **Hoàn thành** | TCP Direct LAN (`21115`), UDP LAN Discovery (`21116`), E2EE `ChaCha20Poly1305`, `cdarm-relay` (`server/`), `cargo test` (4/4) & `npm run build` pass |
| **Giai đoạn 6** | Tính năng làm việc từ xa, Đóng gói Windows & Build Android `.apk` | **Hoàn thành** | Clipboard 2 chiều, File Transfer E2EE (`Downloads/CDARM`), Touch cho Android, build Windows v0.2.0 (`1.1 MB` setup) & Android `.apk` (`5.4 MB`) |

---

## Chi tiết Giai đoạn 1 (Hiện tại)

### Mục tiêu
1. Thiết lập cấu trúc dự án chuẩn Tauri v2 + TypeScript (`src/`, `src-tauri/`).
2. Thiết kế giao diện giống **AnyDesk** (gọn nhẹ, trực quan, tông màu đỏ-xám/trắng sạch sẽ, hỗ trợ Dark/Light hoặc tối ưu cho làm việc).
3. Phân tách rõ 2 bản/chế độ trong kiến trúc:
   - **Bản chạy ngầm trên máy được remote (`Host Agent` / Tray Service):** Chạy nền trong System Tray (Windows) / Menu Bar (macOS), tự sinh ID & PIN, bật cửa sổ **Accept Connection** khi có người kết nối, hỗ trợ Unattended Password.
   - **Bản chạy trên máy điều khiển (`Client / Viewer`):** Giao diện chính nhập Remote ID, quản lý Recent Sessions / LAN Peers, và cửa sổ **Session View** có tab + toolbar điều khiển.
4. Giữ nguyên toàn bộ `data-testid` theo `AGENT.md` để Computer Use kiểm tra được ngay trên trình duyệt (`npm run dev`) hoặc trong Tauri app.

### Việc cần làm tiếp theo (Sau khi xong Giai đoạn 1)
1. Cài đặt Rust (`rustup`) trên máy dev Windows (và macOS khi test Mac).
2. Chạy `npm run tauri dev` để kiểm tra Tauri window + System Tray thật.
3. Bắt đầu **Giai đoạn 2**: Kết nối Tauri commands (`get_host_info`, `refresh_pin`, `set_unattended_password`, `start_host_agent`, `connect_peer`).
