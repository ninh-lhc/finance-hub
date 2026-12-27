import { normalizeCategory } from './sixJars.js';
import { PASS_THROUGH_EXPENSE, REMITTANCE } from './salaryPicture.js';

// From most specific to fallback. Only offer categories that exist in this ledger.
const marketplace = /\b(shopee|tik ?tok( shop)?)\b/;
const fundPayment = /\b(tra|hoan|nap|gui|chuyen|bo|danh)( lai)?( tien)?( vao| vo| ve| cho)?( quy(?! co quan| cong doan| tap the)| tiet kiem)\b/;
const rules = [
  [/\b(quy co quan|quy cong doan|doan phi|quy tap the)\b/, ['Đóng góp']],
  [/\b(an (uong|toi|trua|sang)( di choi)?( vao)? cuoi tuan|di an( ngoai)? cuoi tuan|nha hang|an lau|quan an)\b/, ['Ăn ngoài', 'Ăn uống']],
  [/\b(xem phim|ve phim|rap phim|cgv|lotte cinema)\b/, ['Phim ảnh', 'Giải trí']],
  [/\b(khach san|ve may bay|du lich|tour he|resort|homestay)\b/, ['Du lịch', 'Di chuyển']],
  [/\b(li xi|qua tet|le tet|sam tet|cho tet|an tet)\b/, ['Lễ Tết', 'Quà tặng']],
  [/\b(dam tiec|dam cuoi|mung cuoi|dam gio|tiec cuoi|di dam|tien mung)\b/, ['Đám tiệc']],
  [/\b(chat ?gpt|openai|claude|gemini|copilot|ai|codex|perplexity)\b/, ['Trí tuệ nhân tạo', 'Dịch vụ số', 'Phần mềm']],
  [/\b(e ?book|kindle|sach dien tu)\b/, ['Ebook', 'Sách']],
  [/\b(game|the garena|nap kim cuong|nap quan huy)\b/, ['Game', 'Giải trí']],
  [/\b(office|windows|ban quyen|phan mem|microsoft|adobe|canva)\b/, ['Phần mềm', 'Dịch vụ số']],
  [/\b(sua xe|sua nha|sua may|thay nhot|bao duong)\b/, ['Sửa chữa']],
  [/\b(sac|cap usb|tai nghe|op lung|ban phim|chuot may tinh)\b/, ['Phụ kiện', 'Điện tử']],
  [/\b(may hut bui|noi com|may giat|tu lanh|quat dien|bep tu|do bep)\b/, ['Gia dụng', 'Thiết bị']],
  [/\b(cuoc dien thoai|tien dien thoai)\b/, ['Hóa đơn']],
  [/\b(may moc|trang thiet bi|may in|may tinh|laptop|man hinh|may anh)\b/, ['Thiết bị', 'Điện tử', 'Mua sắm']],
  [/\b(dien thoai|tivi|ti vi|loa bluetooth)\b/, ['Điện tử', 'Thiết bị']],
  [/\b(tien dien|tien nuoc|hoa don|internet|wifi|cuoc mang|cuoc dien thoai|tien nha)\b/, ['Hóa đơn']],
  [/\b(do xang|xang|gui xe|rua xe|grab|taxi|ve xe|xe buyt|phi cau duong)\b/, ['Di chuyển']],
  [/\b(an sang|an trua|an toi|com|pho|banh mi|bun bo|ca phe|cafe|tra sua|an vat|uong nuoc|nuoc mia|nuoc ep|nuoc ngot)\b/, ['Ăn uống', 'Ăn ngoài']],
  [/\b(an ngoai)\b/, ['Ăn ngoài', 'Ăn uống']],
  [/\b(di cho|sieu thi|rau|thit|trai cay|hoa qua|thuc pham|bach hoa xanh|bhx)\b/, ['Thực phẩm', 'Ăn uống']],
  [/\b(kham|benh vien|phong kham|nha khoa|vien phi)\b/, ['Khám bệnh']],
  [/\b(xet nghiem|sieu am)\b/, ['Xét nghiệm', 'Khám bệnh']],
  [/\b(thuoc|nha thuoc|long chau|vitamin)\b/, ['Thuốc men']],
  [/\b(cat toc|goi dau|spa|my pham)\b/, ['Chăm sóc', 'Đồ cá nhân']],
  [/\b(quan ao|ao thun|giay dep|ao khoac|tui xach)\b/, ['Đồ cá nhân', 'Mua sắm']],
  [/\b(netflix|spotify|youtube premium|icloud|google drive)\b/, ['Dịch vụ số', 'Giải trí']],
  [/\b(hoc phi|tien hoc|khoa hoc|hoc them)\b/, ['Học tập']],
  [/\b(sach)\b/, ['Sách', 'Ebook', 'Học tập']],
  [/\b(qua tang|tang qua|qua sinh nhat)\b/, ['Quà tặng']],
  [/\b(tham benh|tham om|vieng tang)\b/, ['Thăm hỏi']],
  [/\b(di choi|khu vui choi|cong vien|so thu)\b/, ['Đi chơi', 'Giải trí']],
  [/\b(tu thien|ung ho|quyen gop|dong quy)\b/, ['Đóng góp']],
];

function cleanNote(note) {
  return normalizeCategory(note || '').replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim();
}

const guidance = new Map(Object.entries({
  'Ăn uống': 'Bữa ăn thường ngày, ăn vặt, uống nước, cà phê.',
  'Ăn ngoài': 'Ăn nhà hàng, ăn lẩu hoặc đi ăn cuối tuần.',
  'Thực phẩm': 'Đi Bách Hóa Xanh (BHX), mua thực phẩm và trái cây.',
  'Gia dụng': 'Đồ dùng trong nhà như nồi cơm, máy hút bụi.',
  'Thiết bị': 'Máy móc phục vụ công việc như máy in, laptop.',
  'Điện tử': 'Điện thoại, tivi, loa và đồ điện tử cá nhân.',
  'Phụ kiện': 'Đồ dùng kèm thiết bị như cáp, sạc, ốp lưng.',
  'Đồ cá nhân': 'Quần áo, giày dép, vật dụng cá nhân.',
  'Mua sắm': 'Mua đồ dùng khi chưa có nhóm cụ thể hơn.',
  'Mua khác': 'Món mua lẻ ngoài các nhóm đồ dùng đã có.',
  'Hóa đơn': 'Tiền điện, nước, internet, thuê nhà và cước điện thoại.',
  'Di chuyển': 'Xăng, gửi xe, taxi, vé xe và phí đi đường.',
  'Sửa chữa': 'Sửa đồ, sửa xe, thay nhớt và bảo dưỡng.',
  'Khám bệnh': 'Tiền khám bác sĩ, viện phí và nha khoa.',
  'Xét nghiệm': 'Xét nghiệm, siêu âm hoặc chụp chiếu riêng.',
  'Thuốc men': 'Thuốc và sản phẩm mua tại nhà thuốc.',
  'Chăm sóc': 'Cắt tóc, gội đầu, mỹ phẩm và chăm sóc cơ thể.',
  'Trí tuệ nhân tạo': 'Công cụ AI như ChatGPT, Claude, Gemini.',
  'Phần mềm': 'Bản quyền ứng dụng như Office hoặc Windows.',
  'Dịch vụ số': 'Gói lưu trữ, nghe nhạc, xem phim trực tuyến.',
  'Học tập': 'Học phí và khóa học của bạn.',
  'Sách': 'Sách giấy, giáo trình in.',
  'Ebook': 'Sách điện tử, sách đọc trên Kindle.',
  'Phim ảnh': 'Vé xem phim tại rạp.',
  'Giải trí': 'Hoạt động giải trí chưa có nhóm riêng.',
  'Đi chơi': 'Vé vào khu vui chơi, tham quan trong ngày.',
  'Game': 'Mua game, nạp tiền trong trò chơi.',
  'Du lịch': 'Khách sạn, vé và dịch vụ cho chuyến du lịch.',
  'Đám tiệc': 'Mừng cưới, đám giỗ, dự tiệc.',
  'Quà tặng': 'Mua quà sinh nhật, tặng người khác.',
  'Lễ Tết': 'Lì xì và quà dịp lễ Tết.',
  'Thăm hỏi': 'Thăm người ốm, viếng tang.',
  'Đóng góp': 'Đóng quỹ cơ quan, công đoàn hoặc góp tiền từ thiện.',
  'Chi hộ': 'Bạn ứng trước và sẽ được người khác trả lại.',
  'Trả tiền thu hộ': 'Giao lại tiền người khác đã nhờ bạn giữ.',
}).map(([name, hint]) => [normalizeCategory(name), hint]));

export function categoryHint(name, childCategory) {
  const key = normalizeCategory(name || '');
  if (name && (name === childCategory || key === 'con cai' || key === 'chi cho con')) {
    return 'Khoản dành riêng cho con như học phí, bỉm sữa.';
  }
  return guidance.get(key) || 'Danh mục riêng của bạn.';
}

export function suggestExpenses(note, categories, childCategory) {
  const text = cleanNote(note);
  if (text.length < 3 && text !== 'ai') return [];
  const available = new Map(categories.map(name => [normalizeCategory(name), name]));
  const scores = new Map();
  const offer = (name, score) => {
    const category = available.get(normalizeCategory(name));
    if (!category || category === PASS_THROUGH_EXPENSE || category === REMITTANCE || category === 'Chuyển khoản đi') return;
    scores.set(category, Math.max(scores.get(category) || 0, score));
  };
  // Never infer a debt from an ordinary purchase with a similar description.
  if (/\b(tra|giao|chuyen)( lai)?( tien)? thu ho\b/.test(text)) return categories.includes(REMITTANCE) ? [REMITTANCE] : [];
  if (/\b(chi ho|tra ho|mua ho|mua dum|thanh toan ho)\b/.test(text) && categories.includes(PASS_THROUGH_EXPENSE)) {
    return [PASS_THROUGH_EXPENSE];
  }
  if (fundPayment.test(text)) return [];
  for (const [key, name] of available) {
    if (key && (' ' + text + ' ').includes(' ' + key + ' ')) offer(name, 80);
  }
  if (/\b(cho con|hoc phi (cua )?(con|be)|tien hoc (cua )?(con|be)|bim sua|tien con)\b/.test(text)) {
    const child = [childCategory, 'Con Cái', 'Chi cho con'].find(name => name && available.has(normalizeCategory(name)));
    if (child) offer(child, 85);
  }
  for (const [pattern, names] of rules) {
    if (!pattern.test(text)) continue;
    const best = names.find(name => available.has(normalizeCategory(name)));
    if (best) {
      offer(best, 82);
      break;
    }
  }
  if (!scores.size && marketplace.test(text)) offer('Mua sắm', 1);
  return [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a)).slice(0, 3);
}

export function expensePrompt(note, suggestions) {
  const text = cleanNote(note);
  if (text.length < 3) return '';
  if (fundPayment.test(text) && !suggestions.length) {
    return 'Nếu đây là tiền trả quỹ khẩn cấp hoặc gửi tiết kiệm, hãy dùng chức năng quỹ để tránh ghi thêm chi tiêu.';
  }
  if (marketplace.test(text) && (!suggestions.length || normalizeCategory(suggestions[0]) === 'mua sam')) {
    return 'Bạn mua gì trên sàn? Thêm tên món, ví dụ “Tai nghe Shopee” hoặc “Nồi cơm TikTok”.';
  }
  if (!suggestions.length && text.length >= 5) {
    return 'Thử ghi tên món hoặc mục đích chi. Bạn cũng có thể mở “Phân biệt danh mục” bên dưới.';
  }
  return '';
}
