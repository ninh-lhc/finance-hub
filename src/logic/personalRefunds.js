import { isSalaryExpense, REFUND } from './salaryPicture.js';

export const PERSONAL_REFUND = 'Hoàn chi cá nhân';
export const EXTRA_INCOME = 'Thu nhập bổ sung';

export function eligiblePurchase(row) {
  return row.id && isSalaryExpense(row) && !row.transferId && !row.goalDelta &&
    !['Cho vay', 'Trả nợ', 'Hoàn quỹ khẩn cấp'].includes(row.category);
}

export function refundSplit(amount, remaining) {
  const received = Math.max(0, Number(amount) || 0);
  const principal = Math.min(received, remaining);
  return { principal, extra: received - principal, netCost: remaining - principal };
}

// Only projections for reporting change. Wallet balances and the journal use gross rows.
export function refundLedger(rows, excludeId) {
  const purchases = new Map();
  const parts = new Map();
  for (const transaction of rows) {
    if (eligiblePurchase(transaction)) purchases.set(transaction.id, {
      transaction, received: 0, remaining: Number(transaction.amount), sameMonth: 0,
    });
  }
  const receipts = rows.filter(row => row.type === 'INCOME' && row.category === PERSONAL_REFUND && row.id !== excludeId)
    .sort((a,b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)) || a.id.localeCompare(b.id));
  for (const row of receipts) {
    const item = purchases.get(row.refundFor);
    if (!item || item.transaction.date > row.date) continue;
    const principal = Math.min(item.remaining, Number(row.amount), Number(row.refundPrincipal ?? row.amount));
    const extra = Math.min(Number(row.refundExtra || 0), Number(row.amount) - principal);
    const sameMonth = row.date.slice(0,7) === item.transaction.date.slice(0,7);
    item.remaining -= principal;
    item.received += principal;
    if (sameMonth) item.sameMonth += principal;
    parts.set(row.id, { principal, extra, sameMonth });
  }
  function project(list = []) {
    return list.map(row => {
      const discount = row.type === 'EXPENSE' && purchases.get(row.id)?.sameMonth;
      if (discount) return { ...row, amount: Number(row.amount) - discount, sourceReceipt: row };
      if (row.type !== 'INCOME' || row.category !== PERSONAL_REFUND) return row;
      const extra = parts.get(row.id)?.extra || 0;
      return { ...row, category: extra ? EXTRA_INCOME : REFUND, amount: extra, sourceReceipt: row };
    });
  }
  return { project, parts, purchases };
}
