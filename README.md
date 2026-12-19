# Đoán Chữ Studio

Ứng dụng web tạo và trình chiếu game đoán chữ tiếng Việt, hỗ trợ quản lý ngân hàng câu hỏi trên Firebase Firestore, nhập câu hỏi từ file Word (`.docx`) theo chế độ ghi tiếp, tùy chỉnh hình nền/nhạc nền và chơi toàn màn hình trên máy tính lẫn điện thoại.

## Cấu trúc mã nguồn

- `src/config/firebase.ts`: Khởi tạo Firebase (`gamedoanchupro`) và hỗ trợ ghi đè bằng biến môi trường `VITE_FIREBASE_*` trên Vercel.
- `src/config/defaults.ts`: Chủ đề mặc định, 5 hình nền studio mặc định, bộ câu hỏi mẫu, và mẫu Firestore Rules.
- `src/services/dataRepository.ts`: Tầng truy xuất dữ liệu tách biệt (Firestore + fallback tự động sang `localStorage` khi Rules chưa mở quyền).
- `src/utils/wordParser.ts`: Bộ đọc file Word `.docx` (`mammoth`) / `.txt` theo chuẩn `Câu X.` / `Chủ đề:` / `Đáp án: ... | ...`.
- `src/utils/audio.ts`: Bộ phát âm thanh hỗ trợ link MP3 riêng và âm thanh Web Audio mặc định.
- `src/utils/crypto.ts`: Băm SHA-256 kèm salt cho thông tin đăng nhập quản trị.
- `src/components/`: Các giao diện tách biệt (`HomeView`, `AdminLogin`, `AdminDashboard`, `GameSetupView`, `LiveGameView`, `Header`).

## 1. Cấu hình Firebase Firestore Rules

Trong Firebase Console (`gamedoanchupro`) → **Firestore Database** → **Rules**, thay nội dung mặc định bằng file `firestore.rules` trong dự án này rồi bấm **Publish**.

## 2. Chạy trên máy

```bash
npm install
npm run dev
```

## 3. Đồng bộ GitHub & triển khai Vercel

1. Đẩy mã nguồn lên repository GitHub của bạn.
2. Đăng nhập [Vercel](https://vercel.com) → **Add New Project** → chọn repository GitHub vừa đẩy.
3. Framework preset chọn **Vite**, lệnh build `npm run build`, thư mục output `dist`.
4. (Tùy chọn) Thêm các biến môi trường `VITE_FIREBASE_*` theo `.env.example`.
5. Bấm **Deploy**. File `vercel.json` đã được cấu hình sẵn.
