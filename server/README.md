# CDARM Relay Server (`cdarm-relay`)

Server trung gian siêu nhẹ (cổng `21117`) giúp **CDARM** kết nối từ xa qua **Internet / 4G / khác mạng LAN** bằng **mã 9 chữ số** (toàn bộ dữ liệu hình ảnh & chuột/phím vẫn được mã hóa đầu cuối `ChaCha20Poly1305` trên thiết bị, server không thể đọc nội dung).

## 1. Chạy trực tiếp bằng Cargo
```bash
cargo run --release
```
*(Mặc định lắng nghe `0.0.0.0:21117`. Có thể đổi bằng biến môi trường `CDARM_RELAY_ADDR=0.0.0.0:443`.)*

## 2. Chạy bằng Docker trên VPS
```bash
docker build -t cdarm-relay .
docker run -d --name cdarm-relay -p 21117:21117 --restart unless-stopped cdarm-relay
```

## 3. Cách dùng trong app CDARM
1. Mở cổng **TCP 21117** trên Firewall của VPS/Cloud (hoặc dùng Ngrok / Cloudflare TCP Tunnel).
2. Trên cả máy **Host** và máy/điện thoại **Client**, vào **Options (⚙)** -> nhập `IP_VPS:21117` vào ô **Relay Server** -> bấm **Save**.
3. Nhập **mã 9 chữ số (`Your ID`)** + **PIN** của máy Host và bấm **Connect**.
