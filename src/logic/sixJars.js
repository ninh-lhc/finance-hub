import { isSalary } from './salaryPeriods.js';
import { readGoalBalanceLink } from './goalMovement.js';
import { getTransactionBalanceImpact } from './transactionBalance.js';
import { buildSalaryPicture, isSalaryExpense, repaymentTotal, PASS_THROUGH_EXPENSE, PASS_THROUGH_INCOME } from './salaryPicture.js';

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

function jarSpending(transactions, goals, assignments, childCategory) {
  const totals = new Map();
  for (const row of transactions) {
    if (row.category === childCategory || !isSalaryExpense(row, goals)) continue;
    const amount = Math.max(0, Number(row.amount || 0));
    const jar = assignments.get(row.category) || '';
    totals.set(jar, (totals.get(jar) || 0) + amount);
  }
  return totals;
}

// Allocate in whole đồng. A transfer can only use the donor's unspent balance.
const donorOrder = ['play', 'savings', 'giving', 'education', 'needs', 'freedom'];

function balanceJars(jars) {
  const transfers = [];
  for (const jar of jars) {
    jar.allocation = jar.limit;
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

function splitBalance(amount) {
  const parts = SIX_JARS.map(({ weight }) => ({ value: Math.floor(amount * weight / 100), fraction: (amount * weight) % 100 }));
  const extra = amount - parts.reduce((sum, part) => sum + part.value, 0);
  for (const part of [...parts].sort((a, b) => b.fraction - a.fraction).slice(0, extra)) part.value++;
  return parts.map((part) => part.value);
}

// Reverse only recorded movements. A balance edit is not a new income.
function cashFlow(rows, wallets, goals) {
  const active = wallets && new Set(wallets);
  const funds = new Map((goals || []).filter(g => !active || active.has(g.wallet)).map(g => [g.id, g]));
  const flow = { net: 0, locked: 0, released: 0, deposited: 0, salary: 0, receipts: [], paid: 0, transfers: 0,
    advances: 0, recoveries: [], recovered: 0 };
  for (const row of rows) {
    const goal = funds.get(row.goalId);
    const delta = goal ? readGoalBalanceLink(row, goal).goalDelta : 0;
    flow.locked += delta;
    flow.released += Math.max(0, -delta);
    flow.deposited += Math.max(0, delta);
    const impact = getTransactionBalanceImpact(row);
    const value = active ? [...impact].reduce((sum, [name, n]) => active.has(name) ? sum + n : sum, 0)
      : Number(row.amount || 0) * (row.type === 'INCOME' ? 1 : -1);
    flow.net += value;
    if (row.transferId || ['Chuyển khoản đi', 'Chuyển khoản đến'].includes(row.category)) flow.transfers += value;
    else if (isSalary(row) && value > 0) {
      flow.salary += value;
      if (!flow.payday || row.date < flow.payday) flow.payday = row.date;
    } else if (value > 0 && row.category === PASS_THROUGH_INCOME) {
      flow.recoveries.push(row);
      flow.recovered += value;
    } else if (value > 0) flow.receipts.push(row);
    else {
      flow.paid -= value;
      if (row.category === PASS_THROUGH_EXPENSE) flow.advances -= value;
    }
  }
  return flow;
}

export function buildSixJarPlan({ settings, transactions, previousTransactions = [], goals, repayments, year, month, wallets, walletTotal, locked = 0 }) {
  const assignments = new Map(settings.categoryJars.filter(([, jar]) => SIX_JARS.some(({ id }) => id === jar)));
  const childPaid = transactions.reduce((sum, row) => isSalaryExpense(row) && row.category === settings.childCategory ? sum + Number(row.amount || 0) : sum, 0);
  const repaid = buildSalaryPicture({ transactions, goals, repaid: repaymentTotal(repayments, { year, month }) }).repaid;
  const actual = jarSpending(transactions, goals, assignments, settings.childCategory);
  const unassigned = actual.get('') || 0;
  const flow = cashFlow(transactions, wallets, goals);
  const ready = flow.salary > 0;
  const available = walletTotal - locked;
  flow.opening = available - flow.net + flow.locked;
  flow.receipts.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const spent = SIX_JARS.reduce((sum, { id }) => sum + (actual.get(id) || 0), 0);
  flow.outside = flow.paid - spent;
  flow.otherPaid = flow.outside - childPaid - flow.advances;
  const pool = ready ? Math.max(0, available + spent) : 0;
  const limits = splitBalance(pool);
  const previous = jarSpending(previousTransactions, goals, assignments, settings.childCategory);
  const mappedPrevious = SIX_JARS.reduce((sum, { id }) => sum + (previous.get(id) || 0), 0);
  const jars = SIX_JARS.map(({ id, label, weight }, i) => ({
    id, label, weight, lastSpent: previous.get(id) || 0,
    spent: actual.get(id) || 0, limit: limits[i],
  }));
  const transfers = ready ? balanceJars(jars) : [];
  for (const jar of jars) {
    if (!ready) Object.assign(jar, { allocation: 0, remaining: 0, shortfall: 0 });
    jar.share = jar.remaining;
  }

  return {
    flow, ready, pool, walletTotal, locked, childPaid, repaid, available, spent, mappedPrevious, unassigned, transfers,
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
  const byMonth = new Map(history.map((entry) => [entry.period, entry.transactions]));
  const previous = periodKey(year, month - 1);
  const current = periodKey(year, month);
  const rows = history.filter(entry => entry.period > current).flatMap(entry => entry.transactions);
  const later = cashFlow(rows, options.wallets, options.goals);
  const plan = buildSixJarPlan({
    ...options, walletTotal: options.walletTotal - later.net, locked: (options.locked || 0) - later.locked,
    previousTransactions: byMonth.get(previous),
  });
  const prior = cashFlow(history.filter(entry => entry.period < current).flatMap(entry => entry.transactions), options.wallets, options.goals);
  plan.difference = plan.walletTotal - prior.net - plan.flow.net;
  // Previous spending affects suggestions only.
  const assignments = new Map(options.settings.categoryJars);
  const recent = [1, 2, 3].map((offset) => byMonth.get(periodKey(year, month - offset)))
    .filter(Boolean).map((transactions) => jarSpending(transactions, options.goals,
      assignments, options.settings.childCategory));
  const totals = SIX_JARS.map(({ id }) => recent.reduce((sum, item) => sum + (item.get(id) || 0), 0));
  const total = totals.reduce((sum, amount) => sum + amount, 0);
  const suggestions = recent.length === 3 && total > 0 ? SIX_JARS.map(({ id, label, weight }, i) => ({
    id, label, weight, average: Math.round(totals[i] / 3),
    suggested: (weight + totals[i] * 100 / total) / 2,
  })) : [];
  return { ...plan, suggestions };
}
