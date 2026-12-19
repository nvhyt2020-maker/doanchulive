# Cầu nối TikTok LIVE cho Đoán Chữ Studio

Thư mục này chứa máy chủ WebSocket siêu nhẹ (1 file `server.js`) giúp đọc bình luận từ phiên TikTok LIVE rồi gửi thẳng vào màn hình **Live Game** để tự động chấm điểm và xếp hạng.

## Cách 1: Chạy trực tiếp trên máy tính đang live (Ổn định & ít bị TikTok chặn nhất)

1. Cài [Node.js](https://nodejs.org) (bản 18 trở lên).
2. Mở Terminal tại thư mục `tiktok-bridge`:
   ```bash
   npm install
   npm start
   ```
3. Trên web game → **Vào tạo game** → bật **Kết nối TikTok LIVE**:
   - Link cầu nối: `ws://localhost:8080`
   - Username kênh TikTok: nhập tên kênh (không cần dấu `@`)
4. Bấm **Live Game** khi kênh đang phát trực tiếp.

## Cách 2: Đưa lên online miễn phí bằng Render hoặc Railway

### Trên Render
1. Đẩy cả dự án lên GitHub.
2. Đăng nhập [Render](https://render.com) → **New** → **Web Service** → chọn repository GitHub.
3. Điền **Root Directory**: `tiktok-bridge`, **Build Command**: `npm install`, **Start Command**: `npm start`.
4. Sau khi Deploy xong, bạn nhận được link dạng `https://ten-app.onrender.com`.
5. Trong game, dán link dạng **`wss://ten-app.onrender.com`** (đổi `https://` thành `wss://`) cùng username kênh TikTok.

### Trên Railway
1. Đăng nhập [Railway](https://railway.app) → **New Project** → **Deploy from GitHub repo**.
2. Trong **Settings → Root Directory** đặt `tiktok-bridge`.
3. Lấy domain công khai được cấp và đổi `https://` thành `wss://` để dán vào ô **Link cầu nối**.

> Lưu ý: `tiktok-live-connector` là thư viện cộng đồng; đôi khi IP máy chủ đám mây bị TikTok hạn chế hơn mạng nhà. Gói miễn phí của Render sẽ tạm nghỉ sau một lúc không dùng nên lần nối đầu có thể chờ 30–50 giây.
