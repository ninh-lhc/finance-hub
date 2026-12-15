import { buildSalaryPicture, isSalaryExpense, repaymentTotal, subtractFundedSpend, unpaidFundOffers, unpaidTransferDebt } from './salaryPicture.js';
import { salaryForMonth } from './salaryPeriods.js';

const OPENING_BALANCE = 'Số dư đầu kỳ';
const TRANSFER_IN = 'Chuyển khoản đến';
const TRANSFER_OUT = 'Chuyển khoản đi';

export function isCountedIncome(transaction) {
  return transaction?.type === 'INCOME'
    && transaction.category !== TRANSFER_IN
    && transaction.category !== OPENING_BALANCE;
}

export function isCountedExpense(transaction) {
  return transaction?.type === 'EXPENSE' && transaction.category !== TRANSFER_OUT;
}

export function sumAmounts(transactions, predicate) {
  return (transactions || [])
    .filter(predicate)
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
}

export function expenseByCategory(transactions) {
  const totals = {};
  (transactions || []).filter(isCountedExpense).forEach((transaction) => {
    const name = transaction.category || 'Khác';
    totals[name] = (totals[name] || 0) + Number(transaction.amount || 0);
  });
  return totals;
}

export function previousPeriod(selectedYear, selectedMonth) {
  if (selectedMonth <= 0) {
    return { year: selectedYear - 1, month: 11 };
  }
  return { year: selectedYear, month: selectedMonth - 1 };
}

export function filterByYearMonth(transactions, year, month) {
  return (transactions || []).filter((transaction) => {
    if (!transaction?.date) return false;
    const [yearText, monthText] = String(transaction.date).split('-');
    return Number(yearText) === year && Number(monthText) - 1 === month;
  });
}

export function summarizeCounted(transactions) {
  const income = sumAmounts(transactions, isCountedIncome);
  const expense = sumAmounts(transactions, isCountedExpense);
  return { income, expense, surplus: income - expense };
}

export function buildAmountDelta(current, previous) {
  const amount = current - previous;
  if (!previous) {
    return {
      amount,
      percent: null,
      direction: current > 0 ? 'up' : current < 0 ? 'down' : 'flat',
    };
  }
  const percent = (amount / previous) * 100;
  return {
    amount,
    percent,
    direction: amount > 0 ? 'up' : amount < 0 ? 'down' : 'flat',
  };
}

export function buildMonthComparison({
  currentTransactions = [],
  previousTransactions = [],
  yearTransactions = [],
  selectedYear,
  selectedMonth,
  ready = false,
  goals = [],
  repayments = [],
  outstandingBorrow,
  context,
  salaryHistory,
}) {
  const previous = previousPeriod(selectedYear, selectedMonth);
  const currentPicture = buildSalaryPicture({
    transactions: currentTransactions,
    goals,
    repaid: repaymentTotal(repayments, { year: selectedYear, month: selectedMonth }),
    context,
    through: `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-31`,
  });
  const previousPicture = buildSalaryPicture({
    transactions: previousTransactions,
    goals,
    repaid: repaymentTotal(repayments, { year: previous.year, month: previous.month }),
    context,
    through: `${previous.year}-${String(previous.month + 1).padStart(2, '0')}-31`,
  });
  currentPicture.outstandingBorrow = outstandingBorrow ?? (unpaidFundOffers({
    transactions: previousTransactions,
    goals,
    repayments,
    year: previous.year,
    month: previous.month,
  }).reduce((sum, item) => sum + item.amount, 0) + unpaidTransferDebt({
    pastTransactions: [...(yearTransactions || []), ...(previousTransactions || [])],
    laterTransactions: currentTransactions,
    goals,
    year: selectedYear,
    month: selectedMonth,
  }));
  const income = currentPicture.income;
  const expense = currentPicture.expense;
  const previousIncome = previousPicture.income;
  const previousExpense = previousPicture.expense;

  const categoriesFor = (transactions, picture) => subtractFundedSpend(
    expenseByCategory(transactions.filter((transaction) => isSalaryExpense(transaction, goals))),
    picture.fundedSpendByCategory,
  );
  const currentCategories = categoriesFor(currentTransactions, currentPicture);
  const previousCategories = categoriesFor(previousTransactions, previousPicture);
  const yearCategoryTotals = {};
  const monthlyExpenses = Array.from({ length: 12 }, (_, month) => {
    const transactions = filterByYearMonth(yearTransactions, selectedYear, month);
    const categories = month === selectedMonth ? currentCategories : categoriesFor(
      transactions,
      buildSalaryPicture({ transactions, goals, context }),
    );
    for (const [name, amount] of Object.entries(categories)) {
      yearCategoryTotals[name] = (yearCategoryTotals[name] || 0) + amount;
    }
    return Object.values(categories).reduce((sum, amount) => sum + amount, 0);
  });
  const monthsWithExpense = monthlyExpenses.filter((value) => value > 0).length;
  const averageDivisor = Math.max(monthsWithExpense, 1);

  const names = new Set([
    ...Object.keys(currentCategories),
    ...Object.keys(previousCategories),
  ]);

  const categories = [...names].map((name) => ({
    name,
    current: currentCategories[name] || 0,
    previous: previousCategories[name] || 0,
    yearAverage: (yearCategoryTotals[name] || 0) / averageDivisor,
  })).sort((left, right) => right.current - left.current || right.previous - left.previous);

  return {
    salaryByPeriod: salaryHistory && {
      current: salaryForMonth(salaryHistory, `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`),
      previous: salaryForMonth(salaryHistory, `${previous.year}-${String(previous.month + 1).padStart(2, '0')}`),
    },
    ready: Boolean(ready),
    previousMonth: previous.month,
    previousYear: previous.year,
    income,
    expense,
    surplus: currentPicture.surplus,
    previousIncome,
    previousExpense,
    previousSurplus: previousPicture.surplus,
    incomeDelta: buildAmountDelta(income, previousIncome),
    expenseDelta: buildAmountDelta(expense, previousExpense),
    surplusDelta: buildAmountDelta(currentPicture.surplus, previousPicture.surplus),
    picture: currentPicture,
    monthlyExpenses,
    maxMonthlyExpense: Math.max(...monthlyExpenses, 1),
    categories,
  };
}
