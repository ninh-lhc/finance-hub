import { salaryBudget } from './salaryPeriods.js';
import { isChildCategory, normalizeCategory } from './sixJars.js';
import utils from '../utils/format.js';
import { CHART_COLORS } from '../constants/theme.js';
import { filterByYearMonth, previousPeriod } from './monthComparison.js';
import { heldByWalletAt, personalIncomeEntry, buildSalaryPicture, isSalaryExpense, repaymentTotal, unpaidFundOffers, unpaidTransferDebt } from './salaryPicture.js';
import { locksForWallet } from './planningEntities.js';

export function cashFlowAdvisor(rows, available, childCategory) {
  const totals = new Map();
  let expense = 0;
  for (const row of rows) {
    if (!isSalaryExpense(row) || row.fundRepaymentId || row.transferId) continue;
    const name = row.category || 'Khác';
    if (isChildCategory(name, childCategory)) continue;
    const key = normalizeCategory(name);
    if (/^(tra|hoan)( tien)?( ve| vao)? quy( khan cap)?$/.test(key)) continue;
    const amount = Number(row.amount || 0);
    expense += amount;
    totals.set(name, (totals.get(name) || 0) + amount);
  }
  let topExpense = null;
  for (const [name, value] of totals) {
    if (value > (topExpense?.value || 0)) topExpense = { name, value };
  }
  const budget = Math.max(0, available + expense);
  const spendRate = budget > 0 ? expense / budget * 100 : 0;
  const safeCap = budget * 0.8;
  return { budget, expense, topExpense, spendRate, safeCap, overCap: expense - safeCap };
}

function weekExpenseIdentity(transaction) {
  return transaction.id || `${transaction.date}|${transaction.amount}|${transaction.category}|${transaction.note || ''}`;
}

function shiftDate(dateStr, days) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  const nextMonth = String(date.getMonth() + 1).padStart(2, '0');
  const nextDay = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${nextMonth}-${nextDay}`;
}

function buildWeekInsight({ weeklyExpenses, isCurrentMonthView, sources }) {
  const categoryTotals = {};
  weeklyExpenses.forEach((bucket) => {
    (bucket.items || []).forEach((transaction) => {
      const name = transaction.category || 'Khác';
      categoryTotals[name] = (categoryTotals[name] || 0) + Number(transaction.amount || 0);
    });
  });
  const topCategories = Object.entries(categoryTotals)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([name, amount]) => ({ name, amount }));
  const peak = weeklyExpenses.reduce((best, bucket) => (bucket.total > best.total ? bucket : best), weeklyExpenses[0] || { total: 0, label: '' });
  let previousTotal = null;
  if (isCurrentMonthView && weeklyExpenses[0]?.dateStr) {
    const previousStart = shiftDate(weeklyExpenses[0].dateStr, -7);
    const previousEnd = shiftDate(weeklyExpenses[0].dateStr, -1);
    const seen = new Set();
    previousTotal = 0;
    sources.forEach((list) => {
      (list || []).forEach((transaction) => {
        if (!isSalaryExpense(transaction)) return;
        const identity = weekExpenseIdentity(transaction);
        if (seen.has(identity)) return;
        seen.add(identity);
        if (transaction.date >= previousStart && transaction.date <= previousEnd) {
          previousTotal += Number(transaction.amount || 0);
        }
      });
    });
  }
  return {
    previousTotal,
    topCategories,
    peakLabel: peak.total > 0 ? peak.label : '',
    peakTotal: peak.total || 0,
  };
}
export const deriveFinanceLogic = ({
  transactions,
  annualTransactions,
  boundaryTransactions = [],
  chartBoundaryTransactions = boundaryTransactions,
  salaryHistory,
  walletBalances,
  selectedMonth,
  selectedYear,
  wallets,
  categories,
  annualSelectedMonth,
  goals,
  fundRepayments = [],
  outstandingBorrow,
  context,
}) => {
  const getCategoryColor = (catName) => {
    if (!catName || typeof catName !== 'string') return '#A3AED0';
    if (catName.includes('Chuyển khoản')) return '#4318FF';
    const allCats = [...(categories?.INCOME || []), ...(categories?.EXPENSE || [])];
    const idx = allCats.indexOf(catName);
    if (idx === -1) {
        let hash = 0;
        for (let i = 0; i < catName.length; i++) hash = catName.charCodeAt(i) + ((hash << 5) - hash);
        return CHART_COLORS[Math.abs(hash) % CHART_COLORS.length];
    }
    return CHART_COLORS[idx % CHART_COLORS.length];
  };

  const getWalletColor = (wName) => {
    if (!wName || typeof wName !== 'string') return '#A3AED0';
    const idx = (wallets || []).indexOf(wName);
    if (idx === -1) {
        let hash = 0;
        for (let i = 0; i < wName.length; i++) hash = wName.charCodeAt(i) + ((hash << 5) - hash);
        return CHART_COLORS[Math.abs(hash) % CHART_COLORS.length];
    }
    return CHART_COLORS[idx % CHART_COLORS.length];
  };

  const monthData = [...transactions].sort((a,b) => {
     const dateDiff = new Date(b.date) - new Date(a.date);
     if (dateDiff !== 0) return dateDiff;
     return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  const through = selectedYear + '-' + String(selectedMonth + 1).padStart(2, '0') + '-31';
  const salaryPicture = buildSalaryPicture({
    transactions: monthData,
    goals,
    repaid: repaymentTotal(fundRepayments, { year: selectedYear, month: selectedMonth }),
    context,
    through,
  });
  const previous = previousPeriod(selectedYear, selectedMonth);
  const previousTransactions = selectedMonth === 0
    ? boundaryTransactions
    : filterByYearMonth(annualTransactions, previous.year, previous.month);
  salaryPicture.outstandingBorrow = outstandingBorrow ?? (unpaidFundOffers({
    transactions: previousTransactions,
    goals,
    repayments: fundRepayments,
    year: previous.year,
    month: previous.month,
  }).reduce((sum, item) => sum + item.amount, 0) + unpaidTransferDebt({
    pastTransactions: [...(annualTransactions || []), ...(boundaryTransactions || [])],
    laterTransactions: monthData,
    goals,
    year: selectedYear,
    month: selectedMonth,
  }));
  const income = salaryPicture.income;
  const expense = salaryPicture.expense;

  // ĐÃ SỬA: Chỉ tính tổng tiền của những ví đang hiện hữu (Bỏ qua các ví đã bị xóa)
  const globalBal = (wallets || []).reduce((s, w) => s + Number(walletBalances[w] || 0), 0);

  const expenseCats = monthData.filter((transaction) => isSalaryExpense(transaction, goals)).reduce((totals, transaction) => {
      const name = transaction.category || 'Khác';
      totals[name] = (totals[name] || 0) + Number(transaction.amount || 0);
      return totals;
    }, {});
  const expenseChart = Object.entries(expenseCats).sort((a,b) => b[1] - a[1]).map(([name, value]) => ({ name, value, color: getCategoryColor(name) }));

  const salaryPlan = salaryBudget(salaryHistory || [...boundaryTransactions, ...annualTransactions], through.slice(0, 7));
  const held = Math.max(0, salaryPicture.held);
  const reserves = held ? context?.heldByWalletAt?.(through) ?? heldByWalletAt([...monthData].reverse(), through) : new Map();
  let unallocated = held;
  let unassignedSalary = salaryPlan.reserved;
  const fullWalletList = (wallets || []).map((w) => {
      const bal = Number(walletBalances[w] || 0);
      const locks = locksForWallet(goals, w);
      const locked = locks.reduce((sum, lock) => sum + lock.amount, 0);
      const free = Math.max(0, bal - locked);
      const reserve = Math.min(unallocated, free, reserves.get(w) || 0);
      unallocated -= reserve;
      const deferred = Math.min(free - reserve, salaryPlan.byWallet.get(w) || 0);
      unassignedSalary -= deferred;
      return { name: w, value: bal, locked, held: reserve, deferred, spendable: free - reserve - deferred, locks, color: getWalletColor(w) };
  });
  // If the receiving wallet no longer covers the reserve, set aside the
  // uncovered part from the largest available balances without changing cash.
  const redistributed = unallocated > 0 || unassignedSalary > 0;
  if (redistributed) {
    for (const wallet of [...fullWalletList].sort((a, b) => b.spendable - a.spendable)) {
      const reserve = Math.min(wallet.spendable, unallocated);
      wallet.held += reserve;
      wallet.spendable -= reserve;
      unallocated -= reserve;
      const salary = Math.min(wallet.spendable, unassignedSalary);
      wallet.deferred += salary;
      wallet.spendable -= salary;
      unassignedSalary -= salary;
      if (!unallocated && !unassignedSalary) break;
    }
  }
  // Cover negative balances and underfunded locks after earmarking other reserves.
  let deficit = fullWalletList.reduce((sum, w) => sum + Math.max(0, w.locked - w.value), 0);
  if (deficit > 0) {
    for (const wallet of [...fullWalletList].sort((a, b) => b.spendable - a.spendable)) {
      wallet.cover = Math.min(deficit, wallet.spendable);
      wallet.spendable -= wallet.cover;
      deficit -= wallet.cover;
      if (!deficit) break;
    }
  }
  const walletChart = fullWalletList.filter(d => d.value > 0);
  const positiveTotal = walletChart.reduce((sum, wallet) => sum + wallet.value, 0);
  const negativeWallets = fullWalletList.filter(wallet => wallet.value < 0);

  let priorityGoal = null;
  if (goals.length > 0) {
    priorityGoal = goals.reduce((prev, current) => {
       const prevPercent = prev.target > 0 ? prev.amount / prev.target : 0;
       const currPercent = current.target > 0 ? current.amount / current.target : 0;
       return currPercent > prevPercent ? current : prev;
    });
  }

  const currentRealDate = new Date();
  const isCurrentMonthView = selectedYear === currentRealDate.getFullYear() && selectedMonth === currentRealDate.getMonth();

  let weeklyExpenses = [];

  if (isCurrentMonthView) {
      // NẾU LÀ THÁNG HIỆN TẠI: Hiển thị 7 ngày gần nhất
      weeklyExpenses = Array.from({length: 7}, (_, i) => {
          const d = new Date(currentRealDate);
          d.setDate(d.getDate() - (6 - i));
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const dayStr = String(d.getDate()).padStart(2, '0');
          const dateStr = `${d.getFullYear()}-${m}-${dayStr}`;
          let dayName = utils.getDayOfWeekVN(dateStr);
          if (i === 6) dayName = 'Hôm nay';
          return { dateStr, label: dayName, total: 0, items: [], incomes: [] };
      });

      const countedExpenseIds = new Set();
      const countedIncomeIds = new Set();
      const addWeekExpense = (transaction) => {
          if (!isSalaryExpense(transaction)) return;
          const identity = weekExpenseIdentity(transaction);
          if (countedExpenseIds.has(identity)) return;
          countedExpenseIds.add(identity);
          const dayObj = weeklyExpenses.find(d => d.dateStr === transaction.date);
          if (!dayObj) return;
          dayObj.total += Number(transaction.amount || 0);
          dayObj.items.push(transaction);
      };
      const addWeekIncome = (transaction) => {
          const personal = personalIncomeEntry(transaction, context);
          if (!personal) return;
          const identity = weekExpenseIdentity(transaction);
          if (countedIncomeIds.has(identity)) return;
          countedIncomeIds.add(identity);
          const dayObj = weeklyExpenses.find(d => d.dateStr === transaction.date);
          if (!dayObj) return;
          dayObj.incomes.push(personal);
      };
      monthData.forEach(addWeekExpense);
      monthData.forEach(addWeekIncome);
      (annualTransactions || []).forEach(addWeekExpense);
      (annualTransactions || []).forEach(addWeekIncome);
      (boundaryTransactions || []).forEach(addWeekExpense);
      (boundaryTransactions || []).forEach(addWeekIncome);
  } else {
      // NẾU LÀ THÁNG TRONG QUÁ KHỨ: Hiển thị tổng hợp theo 4 Tuần
      weeklyExpenses = [
          { label: 'Tuần 1', start: 1, end: 7, total: 0, items: [], incomes: [] },
          { label: 'Tuần 2', start: 8, end: 14, total: 0, items: [], incomes: [] },
          { label: 'Tuần 3', start: 15, end: 21, total: 0, items: [], incomes: [] },
          { label: 'Tuần 4', start: 22, end: 31, total: 0, items: [], incomes: [] }
      ];

      monthData.forEach(t => {
          if (!t.date) return;
          const day = parseInt(t.date.split('-')[2], 10);
          const bucket = day <= 7 ? weeklyExpenses[0] : day <= 14 ? weeklyExpenses[1] : day <= 21 ? weeklyExpenses[2] : weeklyExpenses[3];
          if (isSalaryExpense(t)) {
            bucket.total += Number(t.amount || 0);
            bucket.items.push(t);
          } else {
            const personal = personalIncomeEntry(t, context);
            if (personal) bucket.incomes.push(personal);
          }
      });
  }

  const weekInsight = buildWeekInsight({
    weeklyExpenses,
    isCurrentMonthView,
    sources: [monthData, annualTransactions, boundaryTransactions],
  });

  const maxWeeklyExpense = Math.max(...weeklyExpenses.map(d => d.total), 1);
  const topWallet = walletChart.length > 0 ? walletChart.reduce((prev, curr) => (prev.value > curr.value) ? prev : curr) : { name: 'Chưa có ví', value: 0 };

  function summarizeMonth(rows, year, month) {
    const picture = buildSalaryPicture({
      transactions: filterByYearMonth(rows, year, month),
      goals, context,
      through: year + '-' + String(month + 1).padStart(2, '0') + '-31',
      repaid: repaymentTotal(fundRepayments, { year, month }),
    });
    return { year, month, income: picture.income, expense: picture.expense, surplus: picture.surplus };
  }
  const yearSummary = Array.from({ length: 12 }, (_, i) => summarizeMonth(annualTransactions, selectedYear, i));
  const recentMonths = Array.from({ length: 6 }, (_, i) => {
    const month = selectedMonth - 5 + i;
    return month < 0 ? summarizeMonth(chartBoundaryTransactions, selectedYear - 1, month + 12) : yearSummary[month];
  });

  const yearlyTotalExpense = yearSummary.reduce((s, m) => s + m.expense, 0);
  let activeMonths = 12;
  if (selectedYear === currentRealDate.getFullYear()) activeMonths = Math.max(1, currentRealDate.getMonth() + 1);
  else if (selectedYear > currentRealDate.getFullYear()) activeMonths = 1;
  const avgMonthlyExpense = yearlyTotalExpense / activeMonths;

  const annualScopeData = annualTransactions.filter(t => {
      if (!t.date) return false;
      const [y, m] = t.date.split('-');
      if (parseInt(y) !== selectedYear) return false;
      if (annualSelectedMonth !== 'ALL' && parseInt(m) - 1 !== parseInt(annualSelectedMonth)) return false;
      return true;
  });

  const scopePicture = buildSalaryPicture({
    transactions: annualScopeData,
    through: selectedYear + '-' + (annualSelectedMonth === 'ALL' ? '12' : String(Number(annualSelectedMonth) + 1).padStart(2, '0')) + '-31',
    goals,
    context,
    repaid: repaymentTotal(
      fundRepayments,
      annualSelectedMonth === 'ALL'
        ? { year: selectedYear }
        : { year: selectedYear, month: Number(annualSelectedMonth) },
    ),
  });
  const scopeIncome = scopePicture.income;
  const scopeExpense = scopePicture.expense;
  const scopeSurplus = scopePicture.surplus;

  // TÍNH TOÁN LƯỢNG TIỀN GỐC BAN ĐẦU ĐỂ GIẢI THÍCH SỰ CHÊNH LỆCH
  const scopeInitialBalance = annualScopeData.filter(t => t.type === 'INCOME' && t.category === 'Số dư đầu kỳ').reduce((s, t) => s + Number(t.amount || 0), 0);

  const scopeExpenseCats = annualScopeData.filter((transaction) => isSalaryExpense(transaction, goals)).reduce((totals, transaction) => {
      const name = transaction.category || 'Khác';
      totals[name] = (totals[name] || 0) + Number(transaction.amount || 0);
      return totals;
    }, {});
  const scopeExpenseChart = Object.entries(scopeExpenseCats).sort((a,b) => b[1] - a[1]).map(([name, value]) => ({ name, value, color: getCategoryColor(name) }));

  const activeWallets = new Set(wallets || []);
  const totalGoalsAmount = (goals || []).reduce((sum, goal) => {
    if (!goal?.wallet || !activeWallets.has(goal.wallet)) return sum;
    return sum + Number(goal.amount || 0);
  }, 0);
  const spendableBal = globalBal - totalGoalsAmount - held - salaryPlan.reserved;

  return {
    monthData, yearSummary, recentMonths, income, expense, globalBal, expenseChart, walletChart, positiveTotal, negativeWallets, fullWalletList, priorityGoal,
    weeklyExpenses, maxWeeklyExpense, weekInsight, topWallet, getCategoryColor, getWalletColor,
    totalGoalsAmount, held, salaryPlan, redistributed, spendableBal, isCurrentMonthView,
    salaryPicture,
    annualData: { scopeIncome, scopeExpense, scopeSurplus, scopeInitialBalance, scopeExpenseChart, avgMonthlyExpense, scopeTransactions: annualScopeData, picture: scopePicture }
  };
};

export const deriveTransactionView = ({
  transactions,
  searchQuery,
  filterType,
  filterWallet,
  filterCategory,
}) => {
  const filteredTransactions = transactions.filter(t => {
      const searchStr = searchQuery.toLowerCase();
      const searchNum = searchStr.replace(/[^0-9]/g, '');
      const matchSearch = (t.note || "").toLowerCase().includes(searchStr) ||
                          (t.category || "").toLowerCase().includes(searchStr) ||
                          (searchNum.length > 0 && String(t.amount).includes(searchNum));

      const matchType = filterType === 'ALL' || t.type === filterType;
      const matchWallet = filterWallet === 'ALL' || t.wallet === filterWallet || t.linkedWallet === filterWallet;
      const matchCat = filterCategory === 'ALL' || t.category === filterCategory;
      return matchSearch && matchType && matchWallet && matchCat;
  }).sort((a,b) => {
     const dateDiff = new Date(b.date) - new Date(a.date);
     if (dateDiff !== 0) return dateDiff;
     return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  return { filteredTransactions };
};
