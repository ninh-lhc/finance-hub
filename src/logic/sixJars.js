import { buildSalaryPicture, isSalaryExpense, repaymentTotal } from './salaryPicture.js';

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

export function buildSixJarPlan({ settings, transactions, previousTransactions, goals, context, repayments, year, month, budgets = [], salaryForBudget, previousSalary = 0 }) {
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
  const ready = budgetSalary > 0;
  const childReserve = estimated ? Math.max(0, childTarget - childPaid) : 0;
  const childDeduction = childPaid - childFunded + childReserve;
  const available = Math.max(0, Math.floor(budgetSalary - childDeduction - repaid));
  const actual = jarSpending(transactions, goals, context, assignments, settings.childCategory);
  const previous = jarSpending(previousTransactions, goals, context, assignments, settings.childCategory);
  const mappedPrevious = SIX_JARS.reduce((sum, { id }) => sum + (previous.get(id) || 0), 0);
  const jars = SIX_JARS.map(({ id, label, weight }) => {
    const lastSpent = previous.get(id) || 0;
    const share = mappedPrevious ? (weight / 100 + lastSpent / mappedPrevious) / 2 : weight / 100;
    const exact = available * share;
    return { id, label, lastSpent, spent: actual.get(id) || 0, limit: Math.floor(exact), fraction: exact % 1 };
  });
  const remainder = available - jars.reduce((sum, jar) => sum + jar.limit, 0);
  const roundingOrder = [...jars].sort((left, right) => right.fraction - left.fraction);
  for (const jar of roundingOrder.slice(0, remainder)) jar.limit += 1;

  return {
    salary, estimated, budgetSalary, childPaid, childFunded, childTarget, childReserve, childDeduction,
    repaid, ready, available, mappedPrevious,
    unassigned: actual.get('') || 0,
    previousUnassigned: previous.get('') || 0,
    jars: jars.map(({ id, label, lastSpent, spent, limit }) => ({
      id, label, lastSpent, spent, limit, remaining: limit - spent,
    })),
  };
}
