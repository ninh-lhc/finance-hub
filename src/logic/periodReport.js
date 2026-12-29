import { isSalary, salaryBudget, salaryForMonth } from './salaryPeriods.js';
import { refundLedger } from './personalRefunds.js';
import {
  annualAverageMonths,
  expenseByCategory,
  isCountedExpense,
  isCountedIncome,
} from './monthComparison.js';
import { personalIncomeEntry, buildFinanceContext, buildSalaryPicture, isSalaryExpense, listFlowItems, outstandingFundLoans, repaymentTotal } from './salaryPicture.js';

const TREND_LIMIT = 6;
const TOP_EXPENSE_LIMIT = 10;

export function transactionWallet(transaction) {
  return transaction?.linkedWallet || transaction?.wallet || 'Không rõ ví';
}

export function inclusiveDayCount(from, to) {
  const start = Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)));
  const end = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)));
  if (Number.isNaN(start) || Number.isNaN(end)) return 1;
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
}

export function monthsInRange(from, to) {
  const start = new Date(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, 1);
  const end = new Date(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, 1);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];
  const months = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    months.push(key);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}

function orderedRange(from, to) {
  if (from && to && from > to) return { from: to, to: from };
  return { from, to };
}

function inRange(transaction, from, to) {
  const date = transaction?.date;
  if (!date || !from || !to) return false;
  return date >= from && date <= to;
}

function shareRows(totals, total) {
  return Object.entries(totals)
    .map(([name, amount]) => ({
      name,
      amount,
      share: total > 0 ? amount / total : 0,
    }))
    .sort((left, right) => right.amount - left.amount || left.name.localeCompare(right.name, 'vi'));
}

function drillRow(transaction, amount) {
  return {
    id: transaction?.id,
    date: transaction?.date || '',
    note: transaction?.note || '',
    category: transaction?.category || 'Khác',
    wallet: transactionWallet(transaction),
    amount: Number(amount || 0),
    transaction,
  };
}

function groupDrillRows(rows, keyOf) {
  const groups = {};
  rows.forEach((row) => {
    const key = keyOf(row);
    groups[key] = groups[key] || [];
    groups[key].push(row);
  });
  Object.values(groups).forEach((list) => {
    list.sort((left, right) => String(right.date).localeCompare(String(left.date)) || right.amount - left.amount);
  });
  return groups;
}

function totalsBy(transactions, predicate, keyOf) {
  const totals = {};
  (transactions || []).filter(predicate).forEach((transaction) => {
    const name = keyOf(transaction);
    totals[name] = (totals[name] || 0) + Number(transaction.amount || 0);
  });
  return totals;
}

function pictureFor(transactions, goals, repayments, from, to, context) {
  return buildSalaryPicture({
    transactions,
    goals,
    repaid: repaymentTotal(repayments, { from, to }),
    context,
    through: to,
  });
}

export function buildPeriodReport({
  transactions = [],
  from,
  to,
  wallet = 'ALL',
  goals = [],
  repayments = [],
  history,
  reimbursementLinks,
} = {}) {
  const range = orderedRange(from, to);
  // Rebuild net expenses at the cutoff before filtering by wallet or start date.
  const gross = row => row.sourceReceipt || row;
  const rows = (transactions || []).map(gross);
  const historyRows = history ? history.flatMap(entry => entry.transactions).map(gross) : rows;
  const refunds = refundLedger(historyRows.filter(row => row.date <= range.to));
  const period = refunds.project(rows).filter((transaction) => {
    if (!inRange(transaction, range.from, range.to)) return false;
    if (wallet && wallet !== 'ALL' && transactionWallet(transaction) !== wallet) return false;
    return true;
  });
  const context = buildFinanceContext(historyRows, goals, reimbursementLinks);
  const scopedRepayments = wallet === 'ALL' ? repayments : repayments.filter((item) => (
    (item.sourceWallet || goals.find((goal) => goal.id === item.goalId)?.wallet) === wallet
  ));
  const summary = pictureFor(period, goals, scopedRepayments, range.from, range.to, context);
  if (history) {
    const scopedGoals = wallet === 'ALL' ? goals : goals.filter((goal) => goal.wallet === wallet);
    summary.outstandingBorrow = outstandingFundLoans({ history, goals: scopedGoals, repayments, through: range.to })
      .reduce((sum, item) => sum + item.amount, 0);
  }
  const months = monthsInRange(range.from, range.to);
  // Salary allocations only have month precision.
  const [year, month, day] = range.to.split('-').map(Number);
  const fullMonths = range.from.endsWith('-01') && day === new Date(year, month, 0).getDate();
  const salaries = historyRows.filter(row => isSalary(row) &&
    (!wallet || wallet === 'ALL' || transactionWallet(row) === wallet));
  const salaryBreakdown = fullMonths ? months.reduce((total, key) => {
    const plan = salaryBudget(salaries, key);
    total.received += plan.received;
    total.byPeriod += salaryForMonth(salaries, key);
    total.allocated += plan.allocated;
    return total;
  }, { received: 0, byPeriod: 0, allocated: 0 }) : null;
  const monthly = months.map((key) => {
    const monthTransactions = period.filter((transaction) => String(transaction.date || '').startsWith(key));
    const from = range.from.startsWith(key) ? range.from : `${key}-01`;
    const to = range.to.startsWith(key) ? range.to : `${key}-31`;
    const monthSummary = pictureFor(monthTransactions, goals, scopedRepayments, from, to, context);
    return {
      key,
      label: `${key.slice(5)}/${key.slice(2, 4)}`,
      income: monthSummary.income,
      expense: monthSummary.expense,
      surplus: monthSummary.surplus,
    };
  });
  const monthCount = Math.max(months.length, 1);
  const averageMonths = monthCount === 12 && range.from === year + '-01-01' && range.to === year + '-12-31'
    ? annualAverageMonths(year) : monthCount;
  const dayCount = inclusiveDayCount(range.from, range.to);
  const flow = listFlowItems(period, goals, context, range.to);
  const personalExpenses = period.filter((transaction) => isSalaryExpense(transaction, goals));
  const personalIncome = period.map(row => personalIncomeEntry(row, context)).filter(Boolean);
  const expenseCategories = shareRows(
    expenseByCategory(personalExpenses),
    summary.expense,
  );
  const incomeTotals = totalsBy(personalIncome, () => true, (transaction) => transaction.category || 'Khác');
  const incomeCategories = shareRows(incomeTotals, summary.income);
  const walletExpenses = shareRows(
    totalsBy(personalExpenses, () => true, transactionWallet),
    summary.expense,
  );
  const trendNames = expenseCategories.slice(0, TREND_LIMIT).map((item) => item.name);
  const trends = trendNames.map((name) => ({
    name,
    points: months.map((key) => {
      const raw = period
        .filter((transaction) => isSalaryExpense(transaction, goals)
          && String(transaction.date || '').startsWith(key)
          && (transaction.category || 'Khác') === name)
        .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
      return raw;
    }),
  }));
  const expenseRows = personalExpenses.flatMap((transaction) => {
    const amount = Number(transaction.amount || 0);
    return amount > 0 ? [drillRow(transaction, amount)] : [];
  });
  const incomeRows = personalIncome.map((transaction) => drillRow(transaction, transaction.amount));
  const drilldown = {
    expense: groupDrillRows(expenseRows, (row) => row.category),
    income: groupDrillRows(incomeRows, (row) => row.category),
    wallet: groupDrillRows(expenseRows, (row) => row.wallet),
  };


  // Group the same net entries used for drill-down, so refunds stay on the purchase.
  const intervals = [];
  if (months.length === 1) {
    const last = Number(range.to.slice(-2));
    for (let day = Number(range.from.slice(-2)); day <= last; day += 7) {
      const end = Math.min(last, day + 6);
      const total = rows => rows.reduce((sum, row) => {
        const d = Number(row.date.slice(8, 10));
        return sum + (d >= day && d <= end ? row.amount : 0);
      }, 0);
      const income = total(incomeRows);
      const expense = total(expenseRows);
      intervals.push({ label: day === end ? String(day) : day + '–' + end, income, expense, surplus: income - expense });
    }
  }
  const topExpenses = expenseRows
    .sort((left, right) => right.amount - left.amount || right.date.localeCompare(left.date))
    .slice(0, TOP_EXPENSE_LIMIT);

  return {
    intervals,
    expenseCount: expenseRows.length,
    salaryBreakdown,
    from: range.from,
    to: range.to,
    wallet: wallet || 'ALL',
    income: summary.income,
    expense: summary.expense,
    surplus: summary.surplus,
    incomeCount: incomeRows.length,
    count: period.filter((transaction) => isCountedIncome(transaction) || isCountedExpense(transaction)).length,
    dayCount,
    monthCount,
    averagePerDay: summary.expense / dayCount,
    averageMonths,
    averageMonthlyExpense: summary.expense / averageMonths,
    savingsRate: summary.income > 0 ? summary.surplus / summary.income : null,
    monthly,
    maxMonthly: Math.max(...monthly.map((month) => Math.max(month.income, month.expense)), 1),
    expenseCategories,
    incomeCategories,
    walletExpenses,
    trends,
    maxTrend: Math.max(...trends.flatMap((trend) => trend.points), 1),
    topExpenses,
    picture: summary,
    flow,
    drilldown,
  };
}
