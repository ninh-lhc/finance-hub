import { usesCurrentRules } from './ledgerPeriod.js';
import { isSalaryExpense, REFUND, PASS_THROUGH_EXPENSE, PASS_THROUGH_INCOME } from './salaryPicture.js';

export const PERSONAL_REFUND = 'Hoàn chi cá nhân';
export const EXTRA_INCOME = 'Thu nhập bổ sung';

// Historical receipts remain in the ledger, never in the new picker.
export function refundOptions(ledger, date) {
  if (!usesCurrentRules(date)) return [];
  return [...ledger.purchases.values()].filter(({transaction, remaining}) =>
    remaining > 0 && transaction.date <= date &&
    usesCurrentRules(transaction.date));
}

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
    if (usesCurrentRules(transaction.date) && eligiblePurchase(transaction)) purchases.set(transaction.id, {
      transaction, received: 0, remaining: Number(transaction.amount), sameMonth: 0,
    });
  }
  const receipts = rows.filter(row => usesCurrentRules(row.date) && row.type === 'INCOME' && (row.category === PERSONAL_REFUND || (row.category === PASS_THROUGH_INCOME && row.receiptParts?.length)) && row.id !== excludeId)
    .sort((a,b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)) || a.id.localeCompare(b.id));
  for (const row of receipts) {
    let principal = 0, discount = 0;
    const lines = row.receiptParts?.length ? row.receiptParts :
      [{ id: row.refundFor, amount: Number(row.refundPrincipal ?? row.amount) }];
    for (const line of lines) {
      if (line.advance) continue;
      const item = purchases.get(line.id);
      if (!item || item.transaction.date > row.date) continue;
      const paid = Math.min(item.remaining, Number(row.amount) - principal, line.amount);
      item.remaining -= paid;
      item.received += paid;
      principal += paid;
      if (row.date.slice(0,7) === item.transaction.date.slice(0,7)) {
        item.sameMonth += paid;
        discount += paid;
      }
    }
    const extra = Math.min(Number(row.refundExtra || 0), Number(row.amount) - principal);
    parts.set(row.id, { principal, extra, discount, sameMonth: discount === principal });
  }
  function project(list = []) {
    return list.map(row => {
      if (!usesCurrentRules(row.date)) return row;
      const discount = row.type === 'EXPENSE' && purchases.get(row.id)?.sameMonth;
      if (discount) return { ...row, amount: Number(row.amount) - discount, sourceReceipt: row };
      if (row.category === PASS_THROUGH_INCOME && parts.get(row.id)?.principal && !row.sourceReceipt) {
        return { ...row, amount: row.amount - parts.get(row.id).principal, sourceReceipt: row };
      }
      if (row.type !== 'INCOME' || row.category !== PERSONAL_REFUND) return row;
      const extra = parts.get(row.id)?.extra || 0;
      return { ...row, category: extra ? EXTRA_INCOME : REFUND, amount: extra, sourceReceipt: row };
    });
  }
  return { project, parts, purchases };
}

// A single wallet movement can settle both advances and personal purchases.
export function planReceipt(form, options) {
  const picks = form.picks ?? (form.receiptExpenseId ? [{ id: form.receiptExpenseId }] : []);
  const byId = new Map(options.map(item => [item.transaction.id, item]));
  const total = Number(form.amount || 0);
  const lines = picks.map(({ id, amount }) => {
    const item = byId.get(id);
    const remaining = item?.remaining || 0;
    const paid = Number(amount ?? (picks.length === 1 ? Math.min(total, remaining) : remaining));
    return { id, amount: paid, advance: item?.transaction.category === PASS_THROUGH_EXPENSE, item };
  });
  const sum = lines.reduce((n,l) => n + l.amount, 0);
  const capacity = lines.reduce((n,l) => n + (l.item?.remaining || 0), 0);
  const extra = Math.max(0, total - capacity);
  const difference = total - sum - extra;
  const valid = lines.length > 0 && new Set(lines.map(l => l.id)).size === lines.length &&
    lines.every(l => l.item && Number.isSafeInteger(l.amount) && l.amount > 0 && l.amount <= l.item.remaining) &&
    Number.isSafeInteger(total) && difference === 0;
  return { lines, extra, difference, valid, capacity, payload: {
    category: lines.some(l => l.advance) ? PASS_THROUGH_INCOME : PERSONAL_REFUND,
    receiptParts: lines.map(({id, amount, advance}) => ({id, amount, advance})),
    refundExtra: extra,
  } };
}
