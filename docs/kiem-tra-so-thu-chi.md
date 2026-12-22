# Theo dõi sửa lỗi sổ thu chi

## Đã xử lý

- [x] Giữ hai lần hoàn cùng số tiền khi có mã và thời điểm tạo khác nhau. Bản sao đổi mã nhưng giữ nguyên thời điểm tạo chỉ tính một lần. Nếu thiếu thời điểm tạo gốc, cảnh báo các khoản giống nhau đã bị bỏ qua để người dùng đối chiếu.
- [x] Giữ số liệu tháng 11/2026 khi lập báo cáo. Quy tắc hoàn cá nhân bắt đầu từ 01/12/2026.
- [x] Ẩn nội dung tài chính của Tổng quan khi bấm Ẩn số dư. Kiểm thử HTML bao gồm cả biểu đồ và 6 hũ.
- [x] Đối chiếu số dư từng ví với lịch sử. Khi có số dư đầu kỳ đã ghi, dùng sổ để loại ảnh hưởng của điều chỉnh ngoài sổ. Khi thiếu mốc, ghi rõ số ước tính và chênh lệch.
- [x] Tách phần tải lịch sử khỏi App. Báo cáo năm dùng lại các tháng đã tải, chỉ truy vấn thêm khi kỳ so sánh nằm ngoài lịch sử.
- [x] Tách tên khoản chi và ô phân bổ thành hai dòng ở màn hình nhận lại tiền.
- [x] Đã kiểm tra Tổng quan và Nhận lại tiền trên Edge 320, 390 và 1440 px với ghi chú dài và chế độ tối. Đã thử nhập số ở 320 × 430 px để mô phỏng phần màn hình còn lại khi mở bàn phím. Chưa thử trên điện thoại vật lý.
- [x] Đo số truy vấn lịch sử bằng Firestore mô phỏng. Lần đầu 84 tháng, lưu thông thường 1 tháng, chuyển kỳ 2 tháng. Tải lại đầy đủ khi mất phiên bản, đổi tài khoản hoặc sửa hàng loạt. Chưa đo chi phí thực tế.
- [x] Kiểm tra khóa tháng 11 trong trình giả lập Firestore. Đạt 28/28 kiểm thử quy tắc.
- [x] Đối chiếu số học từ ảnh tháng 12. Tổng còn lại của sáu hũ bằng tổng ví khả dụng. Đây là kiểm tra tại thời điểm chụp.

- [x] Kiểm thử sửa khoản chi đã nhận tiền, nhận gộp, đồng bộ khác tháng bằng Firestore mô phỏng và xuất nhập CSV sổ mẫu. Đối chiếu biến động từng ví, thông tin quỹ, công nợ, báo cáo và tiền còn lại của 6 hũ. Tệp giao dịch không thay thế số dư đầu kỳ.

## Cần tiếp tục

- [ ] Đối chiếu quy tắc đang chạy sau khi đăng nhập Firebase CLI. Dự án còn đường dẫn đồng bộ công khai. Kiểm tra tài khoản nào còn dùng trước khi triển khai quy tắc khóa tháng 11, tránh ngắt đồng bộ.
- [ ] Đối chiếu số dư cuối ngày 30/11/2026 theo từng ví với sao kê hoặc số dư người dùng xác nhận và bản ghi giao dịch. Chưa có sao kê trong dự án. Khi thiếu số dư đầu kỳ và lịch sử điều chỉnh, không tự tạo giao dịch bù.
