import { requireWritable, usesCurrentRules } from './ledgerPeriod.js';
import { buildFinanceContext, PASS_THROUGH_EXPENSE, PASS_THROUGH_INCOME } from './salaryPicture.js';
import { planReceipt, refundLedger } from './personalRefunds.js';

export function conflict(message = 'Sổ đã thay đổi. Hãy kiểm tra lại các khoản nhận trước khi lưu.') {
  return Object.assign(new Error(message), { code: 'receipt-conflict' });
}

function receiptOrder(a,b) {
  return a.date.localeCompare(b.date) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id);
}

// Only the split changes. Cash already received stays in the original wallet.
function revisePayments(rows, links, original, next, received) {
  const id = original.id;
  const manual = new Set(links.filter(link => link.expenseKey === id).map(link => link.receiptKey));
  const context = manual.size ? buildFinanceContext(rows, [], links) : null;
  const affected = [];
  let remaining = next.amount;
  let oldExtra = 0, extra = 0;
  const patches = [];
  for (const row of rows.filter(r => r.type === 'INCOME' && usesCurrentRules(r.date)).sort(receiptOrder)) {
    const line = row.receiptParts?.find(item => item.id === id);
    const linked = !row.receiptParts?.length && manual.has(row.id) && row.category === PASS_THROUGH_INCOME;
    if (!line && !linked && row.refundFor !== id) continue;
    affected.push(row.id);
    const match = linked && context.receipt(row);
    const confirmed = match?.commission > 0;
    const before = linked ? row.amount - (match?.matched || 0) : row.refundExtra || 0;
    const principal = linked ? row.amount - before : line?.amount ?? row.refundPrincipal ?? row.amount - before;
    const paid = Math.min(remaining, principal + before);
    if (paid <= 0) throw conflict('Hãy sửa lần nhận dư trước khi giảm khoản chi gốc.');
    remaining -= paid;
    const after = principal + before - paid;
    oldExtra += before;
    extra += after;
    if (after === before || (linked && !confirmed)) continue;
    const data = linked ? {confirmedCommission:after} : {
      refundExtra:after,
      ...(line ? {receiptParts:row.receiptParts.map(item => item === line ? {...item,amount:paid} : item)}
        : {refundPrincipal:paid}),
    };
    patches.push({id:row.id,date:row.date,data});
  }
  // Never silently redirect excess between unrelated purchases on a mixed receipt.
  if (patches.some(p => p.data.receiptParts?.length > 1)) {
    const edited = rows.map(row => row.id === id ? {...row,...next,id} : row);
    for (const patch of patches) {
      if (!(patch.data.receiptParts?.length > 1)) continue;
      const payment = edited.find(row => row.id === patch.id);
      try {
        validateReceiptChange(edited, links, patch.id, {...payment,...patch.data});
      } catch {
        throw conflict('Hãy điều chỉnh phân bổ của lần nhận gộp trước khi sửa khoản chi này.');
      }
    }
  }
  return {patches, affected, received, paid:next.amount - remaining, remaining, oldExtra, extra};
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
        next.date !== original.date || (next.goalId || '') !== (original.goalId || ''))) {
      throw conflict('Hãy sửa khoản nhận lại trước khi thay đổi khoản chi gốc.');
    }
    if (received && next.amount !== original.amount) return revisePayments(rows,links,original,next,received);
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
    .sort(receiptOrder);
  for (const row of receipts) {
    const target = targets.get(row.id);
    let parts = row.receiptParts;
    if (!parts?.length && row.refundFor) parts = [{id:row.refundFor,advance:false,amount:row.refundPrincipal}];
    if (!parts?.length && target) {
      const item = buildFinanceContext(ledger,[],links).advances().find(entry => entry.transaction.id === target);
      if (row.category !== PASS_THROUGH_INCOME || !item?.remaining || !usesCurrentRules(item.transaction.date) || item.transaction.date > row.date) {
        throw conflict('Không tìm thấy khoản chi hộ còn thiếu cho lần nhận ngày ' + row.date);
      }
      // Keep legacy excess pending unless explicitly confirmed at entry.
      ledger.push(row);
      continue;
    }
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
