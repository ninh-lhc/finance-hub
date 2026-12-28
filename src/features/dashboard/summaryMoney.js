import utils from '../../utils/format.js';

export function compactVnd(amount) {
  const value = Number(amount) || 0;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs < 1000) return `${sign}${Math.round(abs)}`;
  if (abs >= 1000000) {
    const millions = abs / 1000000;
    const digits = millions >= 10 ? 0 : 1;
    return `${sign}${millions.toFixed(digits).replace('.0', '').replace('.', ',')}tr`;
  }
  return `${sign}${Math.round(abs / 1000)}k`;
}

export function shownMoney(show, amount, compact = false) {
  if (!show) return '••••';
  return compact ? compactVnd(amount) : utils.formatVND(amount);
}
