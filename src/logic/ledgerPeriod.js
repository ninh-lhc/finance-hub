export const RULE_START = '2026-12-01';
export const ARCHIVE_MESSAGE = 'Tháng 11/2026 chỉ dùng để đối chiếu. Không thể thay đổi giao dịch trong tháng này.';
export const isArchive = date => date?.slice(0, 7) === '2026-11';
export const usesCurrentRules = date => Boolean(date && date >= RULE_START);

export function requireWritable(...dates) {
  if (dates.some(isArchive)) throw Object.assign(new Error(ARCHIVE_MESSAGE), { code: 'archive' });
}
