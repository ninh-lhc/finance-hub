import { buildSalaryPicture, isSalaryExpense, repaymentTotal } from './salaryPicture.js';
import { salaryForMonth } from './salaryPeriods.js';

export const SIX_JARS = [
  { id: 'needs', label: 'Sinh hoạt', weight: 55, ideas: ['Ăn uống', 'Di chuyển', 'Hóa đơn', 'Khám bệnh', 'Thuốc men', 'Đồ dùng gia đình'] },
  { id: 'savings', label: 'Dự phòng', weight: 10, ideas: ['Sửa nhà', 'Sửa xe', 'Thiết bị gia đình'] },
  { id: 'freedom', label: 'Đầu tư', weight: 10, ideas: ['Đầu tư định kỳ', 'Mua vàng', 'Chứng chỉ quỹ'] },
  { id: 'education', label: 'Học tập', weight: 10, ideas: ['Sách', 'Khóa học', 'Ngoại ngữ'] },
  { id: 'play', label: 'Hưởng thụ', weight: 10, ideas: ['Mua sắm', 'Giải trí', 'Du lịch', 'Cà phê'] },
  { id: 'giving', label: 'Hiếu hỉ', weight: 5, ideas: ['Đám tiệc', 'Quà tặng', 'Biếu gia đình', 'Từ thiện'] },
];

export const DEFAULT_JAR_SETTINGS = {
  childCategory: 'Chi cho con',
  childTarget: 4_000_000,
  categoryJars: SIX_JARS.flatMap(({ id, ideas }) => ideas.map((name) => [name, id])),
};

// Firestore supports arrays of objects but rejects arrays of tuples.
export function encodeJarSettings(settings) {
  return { ...settings, assignmentVersion: 3, categoryJars: settings.categoryJars.map(([category, jar]) => ({ category, jar })) };
}

export function decodeJarSettings(settings, categories = []) {
  if (!settings) return null;
  const { assignmentVersion = 1, ...config } = settings;
  const assignments = new Map((config.categoryJars || []).map((entry) =>
    Array.isArray(entry) ? entry : [entry.category, entry.jar]));
  if (assignmentVersion < 3) {
    for (const category of new Set([...categories, ...assignments.keys()])) {
      const jar = matchJar(category, config.childCategory);
      if (!jar) assignments.delete(category);
      else if (!assignments.has(category) || assignments.get(category) === 'needs') assignments.set(category, jar);
    }
  }
  return { ...config, categoryJars: [...assignments] };
}

function normalizeCategory(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export function missingJarIdeas(categories) {
  const existing = new Set(categories.map(normalizeCategory));
  return SIX_JARS.map(({ id, label, ideas }) => ({
    id, label, ideas: ideas.filter((name) => !existing.has(normalizeCategory(name))),
  })).filter(({ ideas }) => ideas.length);
}

const categoryRules = [
  ['giving', /\b(hieu hi|dam tiec|dam cuoi|dam gio|dam tang|tiec cuoi|mung cuoi|li xi|tu thien|quyen gop|ung ho|cho di|qua tang|bieu tang|bieu gia dinh)\b/],
  ['freedom', /\b(dau tu|chung khoan|co phieu|trai phieu|tu do tai chinh|mua vang|chung chi quy|tich san)\b/],
  ['savings', /\b(tiet kiem|du phong|khan cap|tich luy|mua lon|sua nha|sua xe|thiet bi gia dinh)\b/],
  ['education', /\b(hoc tap|hoc phi|khoa hoc|giao duc|sach|ky nang|ngoai ngu)\b/],
  ['play', /\b(giai tri|du lich|huong thu|ca phe|mua sam|so thich|xem phim)\b/],
];

const ideaJars = new Map(DEFAULT_JAR_SETTINGS.categoryJars.map(([name, id]) => [normalizeCategory(name), id]));

export function matchJar(category, childCategory) {
  const key = normalizeCategory(category);
  if (key === normalizeCategory(childCategory || '') ||
    /^(chi ho|chuyen khoan di|chuyen khoan den|hoan quy( khan cap)?|tra quy( khan cap)?|con cai|chi cho con)$/.test(key)) return null;
  return ideaJars.get(key) || categoryRules.find(([, pattern]) => pattern.test(key))?.[0] || 'needs';
}

export function suggestJarSettings(categories) {
  const childCategory = categories.find((category) => normalizeCategory(category) === 'chi cho con')
    || categories.find((category) => /^(tien (cho )?con|chi phi (cho )?con|nuoi con|chu cap (cho )?con|cho con|con cai)$/.test(normalizeCategory(category)))
    || DEFAULT_JAR_SETTINGS.childCategory;
  return {
    ...DEFAULT_JAR_SETTINGS,
    childCategory,
    categoryJars: [...new Set(categories)].flatMap((category) => {
      const jar = matchJar(category, childCategory);
      return jar ? [[category, jar]] : [];
    }),
  };
}

function jarSpending(transactions, goals, context, assignments, childCategory) {
  const totals = new Map();
  for (const row of transactions) {
    if (row.category === childCategory || !isSalaryExpense(row, goals)) continue;
    const amount = Math.max(0, Number(row.amount || 0) - (context?.funded(row) || 0));
    const jar = assignments.get(row.category) || '';
    totals.set(jar, (totals.get(jar) || 0) + amount);
  }
  return totals;
}

// Allocate in whole đồng. A transfer can only use the donor's unspent balance.
const donorOrder = ['play', 'savings', 'giving', 'education', 'needs', 'freedom'];

function balanceJars(jars, opening) {
  const transfers = [];
  for (const jar of jars) {
    jar.allocation = jar.limit;
    jar.opening = opening[jar.id] || 0;
    jar.limit += jar.opening;
    jar.remaining = jar.limit - jar.spent;
    jar.shortfall = Math.max(0, -jar.remaining);
  }
  const donors = donorOrder.map((id) => jars.find((jar) => jar.id === id));
  for (const target of jars) {
    for (const source of donors) {
      if (target.remaining >= 0) break;
      if (source.remaining <= 0) continue;
      const amount = Math.min(source.remaining, -target.remaining);
      source.remaining -= amount;
      source.limit -= amount;
      target.remaining += amount;
      target.limit += amount;
      transfers.push({ from: source.id, to: target.id, amount });
    }
  }
  return transfers;
}

export function buildSixJarPlan({ settings, transactions, previousTransactions = [], goals, context, repayments, year, month, budgets = [], salaryForBudget, previousSalary = 0, opening = {} }) {
  const assignments = new Map(settings.categoryJars.filter(([, jar]) => SIX_JARS.some(({ id }) => id === jar)));
  let salary = 0;
  let childPaid = 0;
  let childFunded = 0;
  for (const row of transactions) {
    if (row.type === 'INCOME' && row.category === 'Lương') salary += Number(row.amount || 0);
    if (row.type === 'EXPENSE' && row.category === settings.childCategory) {
      const amount = Number(row.amount || 0);
      childPaid += amount;
      childFunded += isSalaryExpense(row, goals) ? Math.min(amount, context?.funded(row) || 0) : amount;
    }
  }
  salary = salaryForBudget ?? salary;

  const repaid = buildSalaryPicture({
    transactions, goals, repaid: repaymentTotal(repayments, { year, month }),
  }).repaid;
  const childBudget = budgets.find(({ category, amount }) => category === settings.childCategory && Number(amount) > 0);
  const childTarget = childBudget ? Number(childBudget.amount) : settings.childTarget;
  const estimated = salary <= 0 && previousSalary > 0;
  const budgetSalary = estimated ? previousSalary : salary;
  const ready = budgetSalary > 0 || Object.values(opening).some(Boolean);
  const childReserve = estimated ? Math.max(0, childTarget - childPaid) : 0;
  const childDeduction = childPaid - childFunded + childReserve;
  const actual = jarSpending(transactions, goals, context, assignments, settings.childCategory);
  const unassigned = actual.get('') || 0;
  const net = Math.floor(budgetSalary - childDeduction - repaid - unassigned);
  const available = Math.max(0, net);
  const previous = jarSpending(previousTransactions, goals, context, assignments, settings.childCategory);
  const mappedPrevious = SIX_JARS.reduce((sum, { id }) => sum + (previous.get(id) || 0), 0);
  const jars = SIX_JARS.map(({ id, label, weight }) => {
    const lastSpent = previous.get(id) || 0;
    const exact = available * weight / 100;
    return { id, label, lastSpent, spent: actual.get(id) || 0, limit: Math.floor(exact), fraction: exact % 1 };
  });
  const remainder = available - jars.reduce((sum, jar) => sum + jar.limit, 0);
  const roundingOrder = [...jars].sort((left, right) => right.fraction - left.fraction);
  for (const jar of roundingOrder.slice(0, remainder)) jar.limit += 1;
  const transfers = balanceJars(jars, { ...opening, savings: (opening.savings || 0) + Math.min(0, net) });

  return {
    salary, estimated, budgetSalary, childPaid, childFunded, childTarget, childReserve, childDeduction,
    repaid, ready, available, mappedPrevious,
    unassigned, transfers, uncovered: Math.max(0, -net),
    previousUnassigned: previous.get('') || 0,
    jars,
  };
}

function periodKey(year, month) {
  const date = new Date(Date.UTC(year, month, 1));
  return date.toISOString().slice(0, 7);
}

export function buildJarHistory({ history, ...options }) {
  const { year, month } = options;
  const current = periodKey(year, month);
  const rows = history.flatMap((entry) => entry.transactions);
  const byMonth = new Map(history.map((entry) => [entry.period, entry.transactions]));
  const salary = (key) => salaryForMonth(rows, key, 'salaryBudgetMonth');
  const previous = periodKey(year, month - 1);
  const recent = [];
  let opening = {};
  let started = false;
  let swept = 0;
  // Rebuild from actual salaries only, so estimates never turn into savings.
  for (const key of [...byMonth.keys()].filter((key) => key < current).sort()) {
    const income = salary(key);
    if (!started && !income) continue;
    started = true;
    const past = buildSixJarPlan({
      ...options, transactions: byMonth.get(key), salaryForBudget: income,
      year: Number(key.slice(0, 4)), month: Number(key.slice(5)) - 1, opening,
    });
    if (key >= periodKey(year, month - 3)) recent.push(past);
    opening = Object.fromEntries(past.jars.map((jar) => [jar.id, jar.remaining]));
    swept = Math.max(0, opening.needs);
    opening.needs -= swept;
    opening.savings += swept;
  }
  const plan = buildSixJarPlan({
    ...options, salaryForBudget: salary(current), previousSalary: salary(previous),
    previousTransactions: byMonth.get(previous), opening,
  });
  const totals = SIX_JARS.map((_, i) => recent.reduce((sum, item) => sum + item.jars[i].spent, 0));
  const total = totals.reduce((sum, amount) => sum + amount, 0);
  const suggestions = recent.length === 3 && total > 0 ? SIX_JARS.map(({ id, label, weight }, i) => ({
    id, label, weight, average: Math.round(totals[i] / 3),
    suggested: (weight + totals[i] * 100 / total) / 2,
  })) : [];
  return { ...plan, swept, suggestions };
}
