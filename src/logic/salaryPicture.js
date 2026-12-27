import { isArchive, usesCurrentRules } from './ledgerPeriod.js';
import utils from '../utils/format.js';
import { isCountedExpense, isCountedIncome } from './monthComparison.js';

export const PASS_THROUGH_EXPENSE = 'Chi hộ';
export const PASS_THROUGH_INCOME = 'Thu nợ/Hoàn ứng';

function fold(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function isEmergencyGoal(goal) {
  return goal?.isEmergencyFund === true || fold(goal?.name).includes('khan cap');
}

function emergencyIds(goals) {
  return new Set((goals || []).filter(isEmergencyGoal).map((goal) => goal.id).filter(Boolean));
}

export function isFundBorrow(transaction, goals) {
  if (!isSalaryExpense(transaction)) return false;
  return emergencyIds(goals).has(transaction?.goalId) && Number(transaction?.goalDelta || 0) < 0;
}

export function isFundTransferOut(transaction, goals) {
  return transaction?.category === 'Chuyển khoản đi'
    && emergencyIds(goals).has(transaction?.goalId)
    && Number(transaction?.goalDelta || 0) < 0;
}

export function isFundTransferIn(transaction, goals) {
  return transaction?.category === 'Chuyển khoản đến'
    && emergencyIds(goals).has(transaction?.goalId)
    && Number(transaction?.goalDelta || 0) > 0;
}

function coverFundTransfers(transactions, goals) {
  const incomingByTransfer = new Map();
  const outs = [];
  let transferRepaid = 0;
  (transactions || []).forEach((transaction) => {
    if (transaction?.category === 'Chuyển khoản đến' && transaction.transferId) {
      incomingByTransfer.set(transaction.transferId, transaction);
    }
    if (isFundTransferOut(transaction, goals)) outs.push(transaction);
    if (isFundTransferIn(transaction, goals) && !transaction.fundRepaymentId) transferRepaid += Number(transaction.amount || 0);
  });

  const transfers = outs.map((out) => {
    const incoming = incomingByTransfer.get(out.transferId);
    return {
      transaction: out,
      amount: Number(out.amount || 0),
      toWallet: incoming?.wallet || '',
      date: String(out.date || ''),
    };
  });
  const repayments = (transactions || []).filter((transaction) => isFundTransferIn(transaction, goals));
  const borrowedByGoal = {};
  outs.forEach((out) => {
    borrowedByGoal[out.goalId] = (borrowedByGoal[out.goalId] || 0) + Number(out.amount || 0);
  });
  const borrowed = Object.values(borrowedByGoal).reduce((sum, amount) => sum + amount, 0);
  return { borrowed, transferRepaid, transfers, repayments };
}

export function transactionKey(transaction) {
  return transaction?.id ? transaction.id
    : `${transaction?.date}|${transaction?.transferId || ''}|${transaction?.category}|${transaction?.wallet}|${transaction?.amount}|${transaction?.goalDelta || 0}`;
}

export function unpaidTransferDebt({ pastTransactions = [], laterTransactions = [], goals = [], year, month } = {}) {
  const limit = `${year}-${String(Number(month) + 1).padStart(2, '0')}`;
  const seen = new Set();
  let borrowed = 0;
  let repaid = 0;
  const read = (transaction, allowLaterRepay) => {
    const date = String(transaction?.date || '');
    const before = date.slice(0, 7) < limit;
    const borrow = before && isFundTransferOut(transaction, goals);
    const repay = (before || allowLaterRepay) && isFundTransferIn(transaction, goals);
    if (!borrow && !repay) return;
    const key = `${borrow ? 'out' : 'in'}|${transactionKey(transaction)}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (borrow) borrowed += Number(transaction.amount || 0);
    if (repay) repaid += Number(transaction.amount || 0);
  };
  (pastTransactions || []).forEach((transaction) => read(transaction, false));
  (laterTransactions || []).forEach((transaction) => read(transaction, true));
  return Math.max(0, borrowed - repaid);
}

export const REFUND = 'Hoàn tiền mua hàng';
export const COLLECTION = 'Thu hộ';
export const REMITTANCE = 'Trả tiền thu hộ';

export function heldAt(rows, through = '9999-12-31') {
  return rows.reduce((sum, row) => {
    if (row.date > through) return sum;
    if (row.type === 'INCOME' && row.category === COLLECTION) return sum + Number(row.amount);
    if (row.type === 'EXPENSE' && row.category === REMITTANCE) return sum - Number(row.amount);
    return sum;
  }, 0);
}

// Remittances are not linked to individual collections. Release the paying
// wallet's reserve first, then other wallets in order of first collection.
export function heldByWalletAt(ordered, through) {
  const reserved = new Map();
  for (const row of ordered) {
    if (row.date > through) break;
    if (row.type === 'INCOME' && row.category === COLLECTION) {
      reserved.set(row.wallet, (reserved.get(row.wallet) || 0) + Number(row.amount));
    } else if (row.type === 'EXPENSE' && row.category === REMITTANCE) {
      let left = Number(row.amount);
      for (const wallet of new Set([row.linkedWallet || row.wallet, ...reserved.keys()])) {
        const amount = reserved.get(wallet) || 0;
        if (amount > left) {
          reserved.set(wallet, amount - left);
          break;
        }
        reserved.delete(wallet);
        left -= amount;
        if (!left) break;
      }
    }
  }
  return reserved;
}

export function isSalaryIncome(row) {
  return isCountedIncome(row) && ![PASS_THROUGH_INCOME, COLLECTION, REFUND, 'Hoàn chi cá nhân'].includes(row.category);
}

export function isSalaryExpense(transaction) {
  return isCountedExpense(transaction) && ![PASS_THROUGH_EXPENSE, REMITTANCE].includes(transaction.category);
}

export function repaymentTotal(repayments, { year, month, from, to } = {}) {
  return (repayments || []).reduce((sum, item) => {
    if (item?.kind === 'helped') return sum;
    const date = String(item?.payDate || '');
    if (!date) return sum;
    if (from && to && (date < from || date > to)) return sum;
    if (year != null && Number(date.slice(0, 4)) !== Number(year)) return sum;
    if (month != null && Number(date.slice(5, 7)) - 1 !== Number(month)) return sum;
    return sum + Number(item.amount || 0);
  }, 0);
}

export function buildSalaryPicture({ transactions = [], goals = [], repaid = 0, context, through } = {}) {
  const funds = emergencyIds(goals);
  let otherIncome = 0;
  let reimbursement = 0;
  let helped = 0;
  let helpedFromFund = 0;
  let personalExpense = 0;
  let fundBorrow = 0;
  const fundBorrowByGoal = {};
  const helpedFromFundByGoal = {};

  (transactions || []).forEach((transaction) => {
    const amount = Number(transaction?.amount || 0);
    if (!amount) return;
    if (isCountedIncome(transaction)) {
      if (transaction.category === PASS_THROUGH_INCOME) reimbursement += amount;
      else if (isSalaryIncome(transaction)) otherIncome += amount;
      return;
    }
    if (!isCountedExpense(transaction) || transaction.category === REMITTANCE) return;
    const fromFund = funds.has(transaction.goalId) && Number(transaction.goalDelta || 0) < 0;
    if (transaction.category === PASS_THROUGH_EXPENSE) {
      helped += amount;
      if (fromFund) {
        helpedFromFund += amount;
        helpedFromFundByGoal[transaction.goalId] = (helpedFromFundByGoal[transaction.goalId] || 0) + amount;
      }
      return;
    }
    if (fromFund) {
      fundBorrow += amount;
      fundBorrowByGoal[transaction.goalId] = (fundBorrowByGoal[transaction.goalId] || 0) + amount;
    }
    personalExpense += amount;
  });

  const coverage = coverFundTransfers(transactions, goals);
  fundBorrow += coverage.borrowed;

  const ledger = context || buildFinanceContext(transactions, goals);
  const { matched, unreimbursed, unmatchedReimbursement, commission: embedded } = ledger.reconcile(transactions, through);
  const commission = embedded + transactions.reduce((sum, row) => row.type === 'INCOME' && row.category === 'Hoa hồng' ? sum + Number(row.amount) : sum, 0);
  const income = otherIncome + embedded;
  const expense = personalExpense;
  const repayment = Math.max(0, Number(repaid || 0) + coverage.transferRepaid);
  return {
    income,
    expense,
    surplus: income - expense,
    held: ledger.heldAt(through),
    collected: transactions.reduce((sum, row) => row.type === 'INCOME' && row.category === COLLECTION ? sum + Number(row.amount) : sum, 0),
    returned: transactions.reduce((sum, row) => row.type === 'EXPENSE' && row.category === REMITTANCE ? sum + Number(row.amount) : sum, 0),
    outstandingAdvances: ledger.outstandingAt(through),
    commission,
    unreimbursed,
    matched,
    helped,
    reimbursement,
    unmatchedReimbursement,
    fundBorrow,
    helpedFromFund,
    fundBorrowByGoal,
    helpedFromFundByGoal,
    repaid: repayment,
  };
}

// November 2026 was settled before item-by-item tracking started.
// Retain historical amounts without creating wallet movements or new debts.
export const isClosedAdvanceMonth = row => isArchive(row?.date);

export function splitReceipt(amount, remaining) {
  const received = Math.max(0, Number(amount) || 0);
  return {
    principal: Math.min(received, remaining),
    commission: Math.max(0, received - remaining),
    outstanding: Math.max(0, remaining - received),
  };
}

export function personalIncomeEntry(row, context) {
  if (isSalaryIncome(row)) return row;
  if (row.type !== 'INCOME' || row.category !== PASS_THROUGH_INCOME) return null;
  const amount = context?.receipt(row)?.commission;
  return amount ? { ...row, category: 'Hoa hồng', amount, sourceReceipt: row.sourceReceipt || row } : null;
}

export function buildFinanceContext(transactions, goals, reimbursementLinks = []) {
  const open = [];
  let closedPrincipal = 0;
  const receipts = new Map();
  const choices = new Map();
  const links = new Map(reimbursementLinks.map(({ receiptKey, expenseKey }) => [receiptKey, expenseKey]));
  const ordered = [...transactions].sort((left, right) => String(left.date).localeCompare(String(right.date))
    || Number(left.type === 'INCOME') - Number(right.type === 'INCOME')
    || String(left.createdAt || '').localeCompare(String(right.createdAt || ''))
    || transactionKey(left).localeCompare(transactionKey(right)));
  for (const transaction of ordered) {
    const amount = Number(transaction.amount || 0);
    if (amount <= 0) continue;
    if (isClosedAdvanceMonth(transaction)) {
      if (transaction.type === 'EXPENSE' && transaction.category === PASS_THROUGH_EXPENSE) closedPrincipal += amount;
      continue;
    }
    if (transaction.type === 'EXPENSE' && transaction.category === PASS_THROUGH_EXPENSE) {
      open.push({ transaction, remaining: amount, payments: [] });
    }
    if (transaction.type !== 'INCOME' || transaction.category !== PASS_THROUGH_INCOME) continue;
    const receiptKey = transactionKey(transaction);
    if (transaction.receiptParts?.length) {
      const allocations = [];
      let matched = 0;
      let expected = 0;
      for (const line of transaction.receiptParts) {
        if (!line.advance) continue;
        expected += line.amount;
        const item = open.find(entry => entry.transaction.id === line.id && usesCurrentRules(entry.transaction.date) === usesCurrentRules(transaction.date));
        if (!item) continue;
        const paid = Math.min(line.amount, item.remaining);
        if (!paid) continue;
        item.remaining -= paid;
        matched += paid;
        item.payments.push({ date: transaction.date, amount: paid });
        allocations.push({ expense: item.transaction, amount: paid });
      }
      receipts.set(receiptKey, { matched, allocations, commission: transaction.refundExtra || 0, unmatched: expected - matched });
      continue;
    }
    const linkedExpense = links.get(receiptKey);
    const candidates = open.filter(item => item.remaining > 0 && usesCurrentRules(item.transaction.date) === usesCurrentRules(transaction.date));
    // Capture the open advances before this receipt or later same-day receipts pay them.
    choices.set(receiptKey, candidates.map((item) => item.transaction));
    // Equal amounts alone are not evidence that a payment belongs to an advance.
    const legacyMatches = !usesCurrentRules(transaction.date) ? candidates.filter(item => item.remaining === amount) : [];
    const toSettle = linkedExpense ? candidates.filter(item => transactionKey(item.transaction) === linkedExpense)
      : legacyMatches.length === 1 ? legacyMatches : [];
    if (!toSettle.length) continue;
    let remainder = amount;
    const allocations = [];
    for (const item of toSettle) {
      const paid = Math.min(remainder, item.remaining);
      if (paid > 0) {
        item.remaining -= paid;
        item.payments.push({ date: transaction.date, amount: paid });
        allocations.push({ expense: item.transaction, amount: paid });
        remainder -= paid;
      }
      if (!remainder) break;
    }
    // A later edit must not create a larger commission than the one shown at entry.
    const commission = linkedExpense && transaction.commissionFor === linkedExpense
      && transaction.confirmedCommission === remainder ? remainder : 0;
    receipts.set(receiptKey, { matched: amount - remainder, commission, unmatched: remainder - commission, allocations });
  }
  // Keep the former monthly aggregate split for recorded November receipts.
  for (const row of ordered) {
    if (!isClosedAdvanceMonth(row) || row.type !== 'INCOME' || row.category !== PASS_THROUGH_INCOME) continue;
    const amount = Number(row.amount || 0);
    const matched = Math.min(closedPrincipal, amount);
    closedPrincipal -= matched;
    receipts.set(transactionKey(row), { matched, commission: amount - matched, unmatched: 0, allocations: [] });
  }
  const expenses = new Map(open.map((item) => [transactionKey(item.transaction), item]));

  return {
    heldAt: through => heldAt(ordered, through),
    heldByWalletAt: through => heldByWalletAt(ordered, through),
    outstandingAt: (through = '9999-12-31') => open.reduce((sum, item) =>
      item.transaction.date > through || usesCurrentRules(item.transaction.date) !== usesCurrentRules(through) ? sum : sum + Number(item.transaction.amount)
        - item.payments.reduce((paid, p) => p.date > through ? paid : paid + p.amount, 0), 0),
    advances: (through = '9999-12-31') => open.filter(item => item.transaction.date <= through && usesCurrentRules(item.transaction.date) === usesCurrentRules(through)).map(item => {
      const received = item.payments.reduce((sum, p) => p.date <= through ? sum + p.amount : sum, 0);
      const remaining = Number(item.transaction.amount) - received;
      return { transaction: item.transaction, received, remaining,
        settledDate: remaining === 0 ? item.payments.at(-1)?.date : undefined };
    }),
    receipt: (transaction) => receipts.get(transactionKey(transaction)),
    candidates: (receipt) => choices.get(transactionKey(receipt)) || [],
    linkedExpenseKey: (receipt) => isClosedAdvanceMonth(receipt) ? undefined : links.get(transactionKey(receipt)),
    reconcile(scope, through = scope.reduce((latest, transaction) => transaction.date > latest ? transaction.date : latest, '')) {
      let matched = 0;
      let commission = 0;
      let unreimbursed = 0;
      let unmatchedReimbursement = 0;
      for (const transaction of scope) {
        const key = transactionKey(transaction);
        const expense = expenses.get(key);
        if (expense) {
          const paid = expense.payments.filter((payment) => payment.date <= through)
            .reduce((sum, payment) => sum + payment.amount, 0);
          unreimbursed += Number(transaction.amount || 0) - paid;
        }
        if (transaction.type !== 'INCOME' || transaction.category !== PASS_THROUGH_INCOME) continue;
        const receipt = receipts.get(key);
        if (receipt) {
          matched += receipt.matched;
          commission += receipt.commission;
          unmatchedReimbursement += receipt.unmatched;
        } else {
          unmatchedReimbursement += Number(transaction.amount || 0);
        }
      }
      return { matched, commission, unreimbursed, unmatchedReimbursement };
    },
  };
}

export function coveredAmount(repayments, { goalId, debtYear, debtMonth, kind }) {
  return (repayments || []).reduce((sum, item) => {
    if (item?.goalId !== goalId || item?.kind !== kind) return sum;
    if (Number(item.debtYear) !== Number(debtYear) || Number(item.debtMonth) !== Number(debtMonth)) return sum;
    return sum + Number(item.amount || 0);
  }, 0);
}

export function unpaidFundOffers({ transactions, goals, repayments, year, month }) {
  const picture = buildSalaryPicture({ transactions, goals });
  return Object.entries(picture.fundBorrowByGoal).map(([goalId, borrowed]) => {
    const covered = coveredAmount(repayments, { goalId, debtYear: year, debtMonth: month, kind: 'borrow' });
    return { goalId, amount: Math.max(0, borrowed - covered) };
  }).filter((item) => item.amount > 0);
}

export function monthlyFundRepaymentOffers({ history, goals, repayments, payDate }) {
  const payMonth = payDate.slice(0, 7);
  if (repayments.some((item) => item.kind === 'borrow' && item.payDate?.slice(0, 7) === payMonth)) {
    return [];
  }

  const inputs = { history, goals, repayments, beforeMonth: payMonth };
  const dueAtPayDate = outstandingFundLoans({ ...inputs, through: payDate });
  const remaining = outstandingFundLoans({ ...inputs, through: '9999-12-31' });
  return dueAtPayDate.flatMap((loan) => {
    const current = remaining.find((item) => (
      item.goalId === loan.goalId && item.debtYear === loan.debtYear && item.debtMonth === loan.debtMonth
    ));
    return current ? [{ ...loan, amount: Math.min(loan.amount, current.amount) }] : [];
  });
}

// Existing loans reconstruct the balance before the first outstanding withdrawal.
// A savings target can change independently and is never used as the debt baseline.
export function previewFundMovement(goal, loans, delta) {
  const current = Number(goal.amount || 0);
  const owed = loans.reduce((sum, loan) => sum + (loan.goalId === goal.id ? loan.amount : 0), 0);
  const baseline = current + owed;
  const balance = current + delta;
  return { baseline, balance, owed, remaining: Math.max(0, baseline - balance) };
}

export function outstandingFundLoans({ history, goals, repayments, through, beforeMonth = '' }) {
  const events = [];
  const funds = emergencyIds(goals);
  for (const { period, transactions } of history) {
    for (const transaction of transactions) {
      const date = transaction.date || `${period}-01`;
      if (date > through || !funds.has(transaction.goalId)) continue;
      if ((isFundBorrow(transaction, goals) || isFundTransferOut(transaction, goals))
        && (!beforeMonth || period < beforeMonth)) {
        events.push({ date, createdAt: transaction.createdAt, period, goalId: transaction.goalId, amount: Number(transaction.amount), order: 0 });
      } else if (isFundTransferIn(transaction, goals) && !transaction.fundRepaymentId) {
        events.push({ date, createdAt: transaction.createdAt, goalId: transaction.goalId, amount: Number(transaction.amount), order: 1 });
      }
    }
  }
  for (const item of repayments) {
    if (item.kind !== 'borrow' || !item.payDate || item.payDate > through) continue;
    const period = `${item.debtYear}-${String(Number(item.debtMonth) + 1).padStart(2, '0')}`;
    events.push({ date: item.payDate, createdAt: item.createdAt, period, goalId: item.goalId, amount: Number(item.amount), order: 2 });
  }

  const balances = new Map();
  for (const event of events.sort((a, b) => a.date.localeCompare(b.date)
    || String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.order - b.order)) {
    const key = `${event.period}|${event.goalId}`;
    if (event.order === 0) {
      const [year, month] = event.period.split('-').map(Number);
      const loan = balances.get(key) || { goalId: event.goalId, amount: 0, debtYear: year, debtMonth: month - 1 };
      loan.amount += event.amount;
      balances.set(key, loan);
    } else {
      let remaining = event.amount;
      const targeted = event.order === 2 ? balances.get(key) : null;
      if (event.order === 2 && !targeted) continue;
      if (targeted) {
        const applied = Math.min(targeted.amount, remaining);
        targeted.amount -= applied;
        remaining -= applied;
      }
      for (const loan of balances.values()) {
        if (loan.goalId !== event.goalId || remaining <= 0) continue;
        const applied = Math.min(loan.amount, remaining);
        loan.amount -= applied;
        remaining -= applied;
      }
    }
  }
  return [...balances.values()].filter((loan) => loan.amount > 0);
}

export function unpaidHelpedLocks({ transactions, goals, repayments }) {
  const picture = buildSalaryPicture({ transactions, goals });
  return Object.entries(picture.helpedFromFundByGoal).map(([goalId, helped]) => {
    const covered = (repayments || []).reduce((sum, item) => (
      item?.goalId === goalId && item?.kind === 'helped' ? sum + Number(item.amount || 0) : sum
    ), 0);
    return { goalId, amount: Math.max(0, helped - covered) };
  }).filter((item) => item.amount > 0);
}

function flowEntry(transaction, amount, extra = {}) {
  return {
    id: transaction?.id,
    date: transaction?.date || '',
    note: transaction?.note || '',
    category: transaction?.category || '',
    wallet: transaction?.linkedWallet || transaction?.wallet || '',
    amount: Number(amount || 0),
    transaction,
    ...extra,
  };
}

function byRecent(left, right) {
  return String(right.date || '').localeCompare(String(left.date || ''))
    || right.amount - left.amount;
}

export function listFlowItems(transactions = [], goals = [], context, through = '9999-12-31') {
  const helped = [];
  const reimbursements = [];
  const directSpends = [];
  const funds = emergencyIds(goals);
  (transactions || []).forEach((transaction) => {
    const amount = Number(transaction?.amount || 0);
    if (!amount) return;
    if (isCountedIncome(transaction) && transaction.category === PASS_THROUGH_INCOME) {
      const receipt = context?.receipt(transaction);
      const unmatched = Boolean(context && (!receipt || receipt.unmatched));
      reimbursements.push(flowEntry(transaction, amount, {
        matched: receipt?.matched || 0,
        unmatched,
        pending: receipt?.unmatched ?? amount,
        commission: receipt?.commission || 0,
        allocations: receipt?.allocations || [],
        candidates: context?.candidates(transaction) || [],
        linkedExpenseKey: context?.linkedExpenseKey(transaction),
      }));
    }
    if (isCountedExpense(transaction) && transaction.category === PASS_THROUGH_EXPENSE) {
      helped.push(flowEntry(transaction, amount, { settled: isClosedAdvanceMonth(transaction), fromFund: funds.has(transaction.goalId) && Number(transaction.goalDelta || 0) < 0 }));
    }
    if (isFundBorrow(transaction, goals)) directSpends.push(flowEntry(transaction, amount));
  });
  const coverage = coverFundTransfers(transactions, goals);
  // Keep only receipts from the selected period/wallet under each advance.
  // The closing balance still includes payments from other wallets.
  const balances = new Map(context?.advances(through).map(item => [transactionKey(item.transaction), item]));
  const byExpense = new Map(helped.map(item => [transactionKey(item.transaction), item]));
  for (const [key, item] of byExpense) {
    item.payments = [];
    item.remaining = item.settled ? 0 : balances.get(key)?.remaining ?? item.amount;
  }
  const separateReceipts = [];
  for (const receipt of reimbursements) {
    let outside = 0;
    for (const { expense, amount } of receipt.allocations) {
      const item = byExpense.get(transactionKey(expense));
      if (item) item.payments.push({ receipt, amount });
      else outside += amount;
    }
    if (receipt.pending || outside || !receipt.allocations.length) {
      separateReceipts.push({ ...receipt, outside: receipt.allocations.length ? outside : receipt.matched });
    }
  }
  const directTotal = directSpends.reduce((sum, item) => sum + item.amount, 0);
  return {
    separateReceipts: separateReceipts.sort(byRecent),
    helped: helped.sort(byRecent),
    reimbursements: reimbursements.sort(byRecent),
    transfers: coverage.transfers.map((item) => flowEntry(item.transaction, item.amount, { toWallet: item.toWallet })).sort(byRecent),
    spends: directSpends.sort(byRecent),
    repayments: coverage.repayments.map((transaction) => flowEntry(transaction, transaction.amount)).sort(byRecent),
    spent: directTotal,
  };
}

export function salaryPictureLines(picture) {
  if (!picture) return [];
  const lines = [];
  if (picture.helped > 0) lines.push('Đã chi hộ ' + utils.formatVND(picture.helped));
  if (picture.matched > 0) {
    lines.push(`Chi hộ ${utils.formatVND(picture.matched)} đã thu lại`);
  }
  if (picture.commission > 0) lines.push(`Hoa hồng ${utils.formatVND(picture.commission)}`);
  const outstanding = picture.outstandingAdvances ?? picture.unreimbursed;
  if (outstanding > 0) lines.push(`Chi hộ chưa ghép đến cuối kỳ ${utils.formatVND(outstanding)}`);
  if (picture.unmatchedReimbursement > 0) lines.push(`Chờ đối chiếu trong Báo cáo ${utils.formatVND(picture.unmatchedReimbursement)}`);
  if (picture.held > 0) lines.push(`Tiền thu hộ cần trả ${utils.formatVND(picture.held)}`);
  if (picture.held < 0) lines.push('Trả tiền thu hộ vượt số đã nhận');
  if (picture.fundBorrow > 0) lines.push(`Mượn quỹ khẩn cấp ${utils.formatVND(picture.fundBorrow)}`);
  if (picture.outstandingBorrow > 0) lines.push(`Còn nợ quỹ khẩn cấp ${utils.formatVND(picture.outstandingBorrow)}`);
  if (picture.repaid > 0 && picture.outstandingBorrow === 0) lines.push("Đã trả đủ quỹ khẩn cấp");
  if (picture.repaid > 0) lines.push(`Trả quỹ khẩn cấp ${utils.formatVND(picture.repaid)}`);
  return lines;
}
