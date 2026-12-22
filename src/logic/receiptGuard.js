import { requireWritable, usesCurrentRules } from './ledgerPeriod.js';
import { buildFinanceContext, PASS_THROUGH_EXPENSE, PASS_THROUGH_INCOME } from './salaryPicture.js';
import { planReceipt, refundLedger } from './personalRefunds.js';

export function conflict(message = 'Sổ đã thay đổi. Hãy kiểm tra lại các khoản nhận trước khi lưu.') {
  return Object.assign(new Error(message), { code: 'receipt-conflict' });
}

// Recheck against all payments, including payments dated after a backdated edit.
export function validateReceiptChange(rows, links, id, next, manualTarget) {
  const original = id && rows.find(row => row.id === id);
  requireWritable(original?.date, next?.date);
  if (id && !original) throw conflict();
  const others = rows.filter(row => row.id !== id);
  const context = buildFinanceContext(others, [], links);
  const advances = context.advances();
  const refunds = refundLedger(others);
  if (original?.type === 'EXPENSE') {
    const received = original.category === PASS_THROUGH_EXPENSE
      ? buildFinanceContext(rows, [], links).advances().find(item => item.transaction.id === id)?.received
      : refundLedger(rows).purchases.get(id)?.received;
    if (received && (!next || next.type !== original.type || next.category !== original.category ||
        next.date !== original.date || next.amount < received || next.goalId !== (original.goalId || ''))) {
      throw conflict('Hãy sửa khoản nhận lại trước khi thay đổi khoản chi gốc.');
    }
  }
  if (manualTarget !== undefined) {
    if (original?.category !== PASS_THROUGH_INCOME || original.receiptParts?.length) throw conflict();
    if (manualTarget) {
      const target = advances.find(item => item.transaction.id === manualTarget);
      if (!target || target.transaction.date > original.date || target.remaining <= 0) throw conflict();
      const updated = buildFinanceContext(rows, [], [...links, {receiptKey:id,expenseKey:manualTarget}]);
      if (updated.receipt(original)?.matched > target.remaining) throw conflict('Khoản chi đã có lần nhận khác. Hãy kiểm tra số tiền còn thiếu.');
    }
    return;
  }
  if (!next?.receiptParts?.length) return;
  const options = [...advances, ...refunds.purchases.values()].filter(item =>
    usesCurrentRules(item.transaction.date) && usesCurrentRules(next.date) &&
    item.remaining > 0 && item.transaction.date <= next.date);
  const plan = planReceipt({amount:next.amount, picks:next.receiptParts}, options);
  if (!plan.valid || plan.extra !== next.refundExtra || plan.payload.category !== next.category ||
      plan.lines.some((line, i) => line.advance !== next.receiptParts[i].advance)) throw conflict();
}

// Firestore retries must compare with the SAME revision that preceded the history read.
export async function checkReceiptRevision(transaction, guard, periods = []) {
  if (!guard) return;
  const current = (await transaction.get(guard.ref)).data()?.revision || 0;
  if (current !== guard.revision) throw conflict();
  transaction.set(guard.ref, {revision: current + 1, periods});
}

// Validate the entire file before the first chunk is written. A receipt can precede its purchase in CSV order.
export function validateImportedReceipts(existing, rows, links) {
  const entries = rows.map(row => ({...row.data,id:row.id}));
  const ledger = existing.concat(entries.filter(row => row.type === 'EXPENSE'));
  const targets = new Map(links.map(link => [link.receiptKey,link.expenseKey]));
  const receipts = entries.filter(row => row.type === 'INCOME' && usesCurrentRules(row.date))
    .sort((a,b) => a.date.localeCompare(b.date));
  for (const row of receipts) {
    const target = targets.get(row.id);
    let parts = row.receiptParts;
    if (!parts?.length && row.refundFor) parts = [{id:row.refundFor,advance:false,amount:row.refundPrincipal}];
    if (!parts?.length && target) parts = [{id:target,advance:true,amount:row.amount - (row.confirmedCommission || 0)}];
    if (!parts?.length) continue;
    const normalized = {...row,receiptParts:parts,refundExtra:row.refundExtra ?? row.confirmedCommission ?? 0};
    try {
      validateReceiptChange(ledger,links,null,normalized);
    } catch {
      throw conflict('Chưa nhập tệp. Kiểm tra khoản hoàn ngày ' + row.date + ' vì thiếu giao dịch gốc hoặc vượt số tiền còn được nhận.');
    }
    ledger.push(normalized);
  }
}
