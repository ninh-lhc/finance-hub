import { PERSONAL_REFUND, EXTRA_INCOME, refundLedger } from './personalRefunds.js';
import { isSalary, salaryBudget } from './salaryPeriods.js';
import { readGoalBalanceLink } from './goalMovement.js';
import { getTransactionBalanceImpact } from './transactionBalance.js';
import { buildFinanceContext, heldAt, REFUND, COLLECTION, REMITTANCE, buildSalaryPicture, isSalaryExpense, repaymentTotal, PASS_THROUGH_EXPENSE, PASS_THROUGH_INCOME } from './salaryPicture.js';

export const GIVING_AMOUNT = 500_000;
export const SIX_JARS = [
  { id: 'needs', label: 'Sinh hoạt', weight: 50, ideas: ['Ăn uống', 'Thực phẩm', 'Di chuyển', 'Hóa đơn', 'Gia dụng', 'Sửa chữa'] },
  { id: 'health', label: 'Sức khỏe', weight: 10, ideas: ['Khám bệnh', 'Xét nghiệm', 'Thuốc men', 'Chăm sóc'] },
  { id: 'tech', label: 'Công nghệ', weight: 15, ideas: ['Sách', 'Ebook', 'Trí tuệ nhân tạo', 'Phần mềm', 'Dịch vụ số', 'Học tập'] },
  { id: 'shopping', label: 'Mua sắm', weight: 10, ideas: ['Mua sắm', 'Đồ cá nhân', 'Điện tử', 'Phụ kiện', 'Thiết bị', 'Mua khác'] },
  { id: 'play', label: 'Giải trí', weight: 15, ideas: ['Giải trí', 'Game', 'Đi chơi', 'Ăn ngoài', 'Phim ảnh', 'Du lịch'] },
  { id: 'giving', label: 'Hiếu hỉ', weight: 0, ideas: ['Đám tiệc', 'Thăm hỏi', 'Quà tặng', 'Đóng góp', 'Lễ Tết'] },
];

export const DEFAULT_JAR_SETTINGS = {
  childCategory: 'Chi cho con',

  categoryJars: SIX_JARS.flatMap(({ id, ideas }) => ideas.map((name) => [name, id])),
};

// Firestore supports arrays of objects but rejects arrays of tuples.
export function encodeJarSettings(settings) {
  return { ...settings, assignmentVersion: 4, categoryJars: settings.categoryJars.map(([category, jar]) => ({ category, jar })) };
}

export function decodeJarSettings(settings, categories = []) {
  if (!settings) return null;
  const { assignmentVersion = 1, ...config } = settings;
  const assignments = new Map((config.categoryJars || []).map((entry) =>
    Array.isArray(entry) ? entry : [entry.category, entry.jar]));
  if (assignmentVersion < 4) {
    for (const category of new Set([...categories, ...assignments.keys()])) {
      const jar = matchJar(category, config.childCategory);
      if (!jar) assignments.delete(category);
      else assignments.set(category, jar);
    }
  }
  return { ...config, categoryJars: [...assignments] };
}

export function normalizeCategory(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

const childAlias = /^(tien (cho )?con|chi phi (cho )?con|nuoi con|chu cap (cho )?con|cho con|con cai)$/;

export function isChildCategory(name, configured) {
  const key = normalizeCategory(name || '');
  return key === 'chi cho con' || childAlias.test(key) || (!!configured && key === normalizeCategory(configured));
}

// Offer the new categories without writing to Firestore on login.
export function withJarCategories(categories) {
  return [...categories, ...missingJarIdeas(categories).flatMap(group => group.ideas)];
}

export function missingJarIdeas(categories) {
  const existing = new Set(categories.map(normalizeCategory));
  return SIX_JARS.map(({ id, label, ideas }) => ({
    id, label, ideas: ideas.filter((name) => !existing.has(normalizeCategory(name))),
  })).filter(({ ideas }) => ideas.length);
}

const categoryRules = [
  ['giving', /\b(hieu hi|dam tiec|dam cuoi|dam gio|dam tang|tiec cuoi|mung cuoi|li xi|tu thien|quyen gop|ung ho|cho di|qua tang|bieu tang|bieu gia dinh)\b/],
  ['giving', /\b(quy co quan|cong doan|dong gop|tham hoi|le tet)\b/],
  ['health', /\b(kham|benh|y te|thuoc|xet nghiem|suc khoe)\b/],
  ['tech', /\b(ebook|e book|ai|chatgpt|gemini|grok|claude|patreon|phan mem|hoc tap|hoc phi|khoa hoc|giao duc|sach|ngoai ngu)\b/],
  ['shopping', /\b(mua sam|may moc|dien tu|thiet bi|phu kien|shopee|tiktok|mua vang)\b/],
  ['play', /\b(game|giai tri|du lich|huong thu|ca phe|so thich|xem phim)\b/],
];

const ideaJars = new Map(DEFAULT_JAR_SETTINGS.categoryJars.map(([name, id]) => [normalizeCategory(name), id]));

export function matchJar(category, childCategory) {
  const key = normalizeCategory(category);
  if (!key || isChildCategory(category, childCategory) ||
    /^(chi ho|thu ho|tra tien thu ho|cho vay|tra no|dau tu|tiet kiem|quy du phong|quy khan cap|chuyen khoan di|chuyen khoan den|hoan quy( khan cap)?|tra quy( khan cap)?)$/.test(key)) return null;
  return ideaJars.get(key) || categoryRules.find(([, pattern]) => pattern.test(key))?.[0] || 'needs';
}

export function suggestJarSettings(categories) {
  const childCategory = categories.find((category) => normalizeCategory(category) === 'chi cho con')
    || categories.find(category => isChildCategory(category))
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
    if (isChildCategory(row.category, childCategory) || !isSalaryExpense(row, goals)) continue;
    const amount = Math.max(0, Number(row.amount || 0));
    const jar = assignments.get(row.category) || '';
    totals.set(jar, (totals.get(jar) || 0) + amount);
  }
  return totals;
}

// Allocate in whole đồng. A transfer can only use the donor's unspent balance.
const donorOrder = ['play', 'shopping', 'tech', 'giving', 'needs', 'health'];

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

function splitBalance(pool) {
  const giving = Math.min(pool, GIVING_AMOUNT);
  const amount = pool - giving;
  const parts = SIX_JARS.map(({ weight }) => ({ value: Math.floor(amount * weight / 100), fraction: (amount * weight) % 100 }));
  const extra = amount - parts.reduce((sum, part) => sum + part.value, 0);
  for (const part of [...parts].sort((a, b) => b.fraction - a.fraction).slice(0, extra)) part.value++;
  return parts.map((part, i) => SIX_JARS[i].id === 'giving' ? giving : part.value);
}

// Reverse only recorded movements. A balance edit is not a new income.
function cashFlow(rows, wallets, goals, refunds, context) {
  const active = wallets && new Set(wallets);
  const funds = new Map((goals || []).filter(g => !active || active.has(g.wallet)).map(g => [g.id, g]));
  const flow = { net: 0, locked: 0, released: 0, deposited: 0, salary: 0, receipts: [], paid: 0, transfers: 0,
    refunds: 0, initial: 0, advances: 0, recoveries: [], recovered: 0, pendingReceipts: [], pending: 0 };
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
    else if (row.category === 'Số dư đầu kỳ' && value > 0) flow.initial += value;
    else if (row.category === PASS_THROUGH_INCOME && value > 0) {
      const receipt = context?.receipt(row);
      const part = refunds?.parts.get(row.id);
      const principal = receipt?.matched || 0;
      const commission = receipt?.commission || 0;
      const pending = value - principal - commission - (part?.principal || 0);
      flow.paid -= part?.discount || 0;
      flow.refunds += (part?.principal || 0) - (part?.discount || 0);
      if (principal) {
        flow.recoveries.push({ ...row, amount: principal });
        flow.recovered += principal;
      }
      if (pending) {
        flow.pendingReceipts.push({ ...row, amount: pending });
        flow.pending += pending;
      }
      if (commission) flow.receipts.push({ ...row, category: 'Hoa hồng', amount: commission });
    }
    else if (row.category === PERSONAL_REFUND && value > 0) {
      const part = refunds?.parts.get(row.id);
      const extra = part?.extra || 0;
      flow.paid -= part?.discount || 0;
      flow.refunds += value - extra - (part?.discount || 0);
      if (extra) flow.receipts.push({ ...row, category: EXTRA_INCOME, amount: extra });
    }
    else if (row.category === REFUND && value > 0) flow.refunds += value;
    else if (row.category === COLLECTION && value > 0) continue;
    else if (row.category === REMITTANCE && value < 0) continue;
    else if (isSalary(row) && value > 0) {
      flow.salary += value;
      if (!flow.payday || row.date < flow.payday) flow.payday = row.date;
    } else if (value > 0) flow.receipts.push(row);
    else {
      flow.paid -= value;
      if (row.category === PASS_THROUGH_EXPENSE) flow.advances -= value;
    }
  }
  return flow;
}

export function buildSixJarPlan({ settings, transactions, previousTransactions = [], goals, repayments, year, month, wallets, walletTotal, heldBefore = 0, locked = 0, salaryPlan = salaryBudget(transactions, periodKey(year, month)), context = buildFinanceContext(transactions, goals), refunds = refundLedger(transactions) }) {
  const assignments = new Map(settings.categoryJars.filter(([, jar]) => SIX_JARS.some(({ id }) => id === jar)));
  const netRows = refunds.project(transactions);
  const childPaid = netRows.reduce((sum, row) => isSalaryExpense(row, goals) && isChildCategory(row.category, settings.childCategory) ? sum + Number(row.amount || 0) : sum, 0);
  const repaid = buildSalaryPicture({ transactions, goals, context, repaid: repaymentTotal(repayments, { year, month }) }).repaid;
  const actual = jarSpending(netRows, goals, assignments, settings.childCategory);
  const unassigned = actual.get('') || 0;
  const flow = cashFlow(transactions, wallets, goals, refunds, context);
  const ready = true;
  const movement = heldAt(transactions);
  const held = Math.max(0, heldBefore + movement);
  const available = walletTotal - locked - held - salaryPlan.reserved;
  flow.opening = walletTotal - locked - flow.net + flow.locked - Math.max(0, heldBefore) + flow.initial - salaryPlan.openingReserve;
  flow.collectionGap = movement + Math.max(0, heldBefore) - held;
  flow.receipts.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const spent = SIX_JARS.reduce((sum, { id }) => sum + (actual.get(id) || 0), 0);
  flow.outside = flow.paid - spent;
  flow.otherPaid = flow.outside - childPaid - flow.advances;
  const pool = Math.max(0, available + spent);
  const limits = splitBalance(pool);
  const previous = jarSpending(refunds.project(previousTransactions), goals, assignments, settings.childCategory);
  const mappedPrevious = SIX_JARS.reduce((sum, { id }) => sum + (previous.get(id) || 0), 0);
  const jars = SIX_JARS.map(({ id, label, weight }, i) => ({
    id, label, weight, lastSpent: previous.get(id) || 0,
    spent: actual.get(id) || 0, limit: limits[i],
  }));
  const transfers = balanceJars(jars);
  for (const jar of jars) {
    jar.share = jar.remaining;
  }
  const remainingTotal = jars.reduce((sum, jar) => sum + jar.remaining, 0);
  const jarDifference = remainingTotal - available;

  return {
    remainingTotal, jarDifference, held, personalExpense: spent + childPaid + unassigned,
    flow, ready, salaryPlan, pool, walletTotal, locked, childPaid, repaid, available, spent, mappedPrevious, unassigned, transfers,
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
  const later = options.balancesAtClose ? {net:0,locked:0} : cashFlow(rows, options.wallets, options.goals);
  const earlier = history.filter(entry => entry.period < current).flatMap(entry => entry.transactions);
  const plan = buildSixJarPlan({
    heldBefore: heldAt(earlier),
    refunds: refundLedger([...earlier, ...options.transactions]),
    ...options,
    salaryPlan: options.salaryPlan || salaryBudget([...earlier, ...options.transactions], current),
    context: options.context || buildFinanceContext([...earlier, ...options.transactions], options.goals, options.reimbursementLinks),
    walletTotal: options.walletTotal - later.net, locked: (options.locked || 0) - later.locked,
    previousTransactions: byMonth.get(previous),
  });
  const prior = cashFlow(earlier, options.wallets, options.goals);
  plan.difference = plan.walletTotal - prior.net - plan.flow.net;
  return plan;
}
