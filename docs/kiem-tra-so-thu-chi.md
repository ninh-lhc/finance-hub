# Theo dõi sửa lỗi sổ thu chi

## Đã xử lý

- [x] Giữ hai lần hoàn cùng số tiền khi có mã và thời điểm tạo khác nhau. Bản sao đổi mã nhưng giữ nguyên thời điểm tạo chỉ tính một lần. Nếu thiếu thời điểm tạo gốc, cảnh báo các khoản giống nhau đã bị bỏ qua để người dùng đối chiếu.
- [x] Giữ số liệu tháng 11/2026 khi lập báo cáo. Quy tắc hoàn cá nhân bắt đầu từ 01/12/2026.
- [x] Ẩn nội dung tài chính của Tổng quan khi bấm Ẩn số dư. Kiểm thử HTML bao gồm cả biểu đồ và 6 hũ.
- [x] Đối chiếu số dư từng ví với lịch sử. Khi có số dư đầu kỳ đã ghi, dùng sổ để loại ảnh hưởng của điều chỉnh ngoài sổ. Khi thiếu mốc, ghi rõ số ước tính và chênh lệch.
- [x] Tách phần tải lịch sử khỏi App. Báo cáo năm dùng lại các tháng đã tải, chỉ truy vấn thêm khi kỳ so sánh nằm ngoài lịch sử.
- [x] Tách tên khoản chi và ô phân bổ thành hai dòng ở màn hình nhận lại tiền.

## Cần tiếp tục

- [ ] Kiểm tra trực quan Tổng quan và Nhận lại tiền ở chiều rộng 320, 390 và 1440 px. Thử thêm bàn phím số, ghi chú dài và chế độ tối. Môi trường hiện tại chỉ kiểm tra được HTML.
- [ ] Đối chiếu quy tắc Firestore đang chạy sau khi đăng nhập Firebase CLI. Xác minh đồng bộ cũ trước khi áp dụng khóa tháng 11. Không triển khai nguyên bộ quy tắc nếu còn dùng đường dẫn đồng bộ công khai.
- [ ] Đo lại số lượt đọc Firestore khi lưu. Phần tải lịch sử ban đầu và làm mới vẫn quét tối đa 84 tháng. Cần giữ kiểm tra phiên bản sổ khi tối ưu.
- [ ] Nếu thiếu cả giao dịch đầu kỳ và lịch sử điều chỉnh, chỉ xác nhận số dư quá khứ sau khi đối chiếu sao kê. Không tự tạo giao dịch bù.
