import { describe, expect, it } from 'vitest';
import { buildJarHistory } from './sixJars.js';
import { buildSixJarPlan, decodeJarSettings, DEFAULT_JAR_SETTINGS, encodeJarSettings, missingJarIdeas, SIX_JARS, suggestJarSettings } from './sixJars.js';

const expense = (category, amount) => ({ type: 'EXPENSE', category, amount });
const salary = { type: 'INCOME', category: 'Lương', amount: 9_700_000 };
const childPayment = expense('Chi cho con', 4_000_000);
const input = {
  year: 2026,
  month: 10,
  goals: [],
  repayments: [],
  settings: DEFAULT_JAR_SETTINGS,
  previousTransactions: [],
};

describe('monthly jar transfers', () => {
  const income = { ...salary, amount: 6_000_000 };
  it('uses multiple sources, preserves total and reverses automatically after edits', () => {
    const transactions = [income, expense('Sách', 1_500_000)];
    const plan = buildSixJarPlan({ ...input, transactions });
    expect(plan.transfers).toEqual([
      { from: 'play', to: 'education', amount: 600_000 },
      { from: 'savings', to: 'education', amount: 300_000 },
    ]);
    expect(plan.jars[3]).toMatchObject({ shortfall: 900_000, remaining: 0, limit: 1_500_000 });
    expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(4_500_000);
    expect(buildSixJarPlan({ ...input, transactions: [income] }).transfers).toEqual([]);
  });

  it('resets deficits across years and waits for the new salary', () => {
    const history = [{ period: '2026-12', transactions: [{ ...income, date: '2026-12-10' }, expense('Mua sắm', 7_000_000)] }];
    const plan = buildJarHistory({ ...input, history, year: 2027, month: 0, transactions: [] });
    expect(plan).toMatchObject({ ready: false, available: 0, transfers: [] });
    expect(plan.jars.every((jar) => jar.remaining === 0)).toBe(true);
  });

  it('does not charge November overspending to December jars', () => {
    const transactions = [{ ...salary, amount: 9_731_266, date: '2026-12-19' }, childPayment,
      expense('Mua sắm', 46_530), expense('Đám tiệc', 95_000), expense('Ăn uống', 813_653)];
    const history = [
      { period: '2026-11', transactions: [{ ...income, date: '2026-11-10' }, expense('Mua sắm', 7_000_000)] },
      { period: '2026-12', transactions },
    ];
    const plan = buildJarHistory({ ...input, month: 11, history, transactions,
      repayments: [{ kind: 'borrow', payDate: '2026-12-19', amount: 1_000_000 }] });
    expect(plan.transfers).toEqual([]);
    expect(plan.jars[4]).toMatchObject({ limit: 473_126, spent: 46_530, remaining: 426_596 });
    expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(3_776_083);
  });

  it('uses previous surplus only for statistics', () => {
    const history = ['08','09','10'].map((m) => ({ period: '2026-' + m, transactions: [] }));
    history[0].transactions = [{ ...income, date: '2026-08-15' }, expense('Ăn uống', 300_000)];
    const plan = buildJarHistory({ ...input, history, transactions: [] });
    expect(plan.ready).toBe(false);
    expect(plan.suggestions[0].average).toBe(100_000);
    expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(0);
  });
});

describe('6 jars based on previous spending', () => {
  it('assigns existing expenses across all six short labels without overriding later edits', () => {
    expect(SIX_JARS.map(({ label }) => label)).toEqual(['Sinh hoạt', 'Dự phòng', 'Đầu tư', 'Học tập', 'Hưởng thụ', 'Hiếu hỉ']);
    const categories = ['Khám Bệnh', 'Sửa xe', 'Mua vàng', 'Sách', 'Mua Sắm', 'Đám Tiệc',
      'Con Cái', 'Chi hộ', 'Chuyển khoản đi', 'Chuyển khoản đến', 'Hoàn quỹ khẩn cấp'];
    const old = { childCategory: 'Con Cái', assignmentVersion: 2, categoryJars: [{ category: 'Sửa xe', jar: 'needs' }] };
    const settings = decodeJarSettings(old, categories);
    expect(Object.fromEntries(settings.categoryJars)).toEqual({
      'Khám Bệnh': 'needs', 'Sửa xe': 'savings', 'Mua vàng': 'freedom',
      'Sách': 'education', 'Mua Sắm': 'play', 'Đám Tiệc': 'giving',
    });
    const manual = { ...settings, categoryJars: [['Sửa xe', 'needs']] };
    expect(decodeJarSettings(encodeJarSettings(manual), categories)).toEqual(manual);
  });
  it('moves legacy ceremonies out of living costs and preserves subsequent choices', () => {
    const old = { categoryJars: [['Đám Tiệc', 'needs'], ['Khám Bệnh', 'needs']] };
    expect(decodeJarSettings(old).categoryJars).toEqual([['Đám Tiệc', 'giving'], ['Khám Bệnh', 'needs']]);
    expect(decodeJarSettings(encodeJarSettings(old))).toEqual(old);
  });

  it('avoids duplicate suggestions and keeps new categories in their proposed jars', () => {
    const ideas = missingJarIdeas(['Đám Tiệc', 'KHAM BENH', 'Ăn uống']);
    const pairs = ideas.flatMap(({ id, ideas }) => ideas.map((name) => [name, id]));
    const names = pairs.map(([name]) => name);
    expect(names).not.toContain('Đám tiệc');
    expect(names).not.toContain('Khám bệnh');
    expect(names).not.toContain('Ăn uống');
    expect(suggestJarSettings(names).categoryJars).toEqual(pairs);
  });
  it('suggests the renamed jar for ceremonies and gifts using the saved jar ID', () => {
    const settings = suggestJarSettings(['Đám Tiệc', 'Quà tặng', 'Con Cái', 'Chi hộ']);
    expect(settings.categoryJars).toEqual([['Đám Tiệc', 'giving'], ['Quà tặng', 'giving']]);
  });
  it('stores assignments as Firestore objects and restores the original plan settings', () => {
    const settings = suggestJarSettings(['Con cái', 'Mua sắm']);
    const stored = encodeJarSettings(settings);
    expect(stored.categoryJars).toEqual([{ category: 'Mua sắm', jar: 'play' }]);
    expect(decodeJarSettings(stored)).toEqual(settings);
    expect(decodeJarSettings(settings)).toEqual(settings);
    expect(decodeJarSettings(undefined)).toBeNull();
  });
  it('keeps allocation weights stable after a spending spike', () => {
    const settings = suggestJarSettings([
      'Tiền cho con', 'Ăn uống', 'Mua sắm', 'Học phí', 'Ủng hộ', 'Đầu tư', 'Quỹ dự phòng', 'Chi hộ', 'Chuyển khoản đi',
    ]);
    expect(settings.childCategory).toBe('Tiền cho con');
    expect(Object.fromEntries(settings.categoryJars)).toEqual({
      'Ăn uống': 'needs', 'Mua sắm': 'play', 'Học phí': 'education',
      'Ủng hộ': 'giving', 'Đầu tư': 'freedom', 'Quỹ dự phòng': 'savings',
    });
    const plan = buildSixJarPlan({
      ...input,
      settings,
      transactions: [salary, expense('Tiền cho con', 4_000_000)],
      previousTransactions: [expense('Mua sắm', 500_000), expense('Chi hộ', 10_000_000)],
    });
    expect(plan).toMatchObject({ ready: true, available: 5_700_000, mappedPrevious: 500_000 });
    expect(plan.jars.find(({ id }) => id === 'play').limit).toBe(570_000);
  });
  it('uses actual child payments once salary arrives', () => {
    expect(buildSixJarPlan({ ...input, transactions: [salary, expense('Chi cho con', 2_000_000)] }))
      .toMatchObject({ ready: true, available: 7_700_000 });
    expect(buildSixJarPlan({ ...input, transactions: [childPayment] }).ready).toBe(false);
    const plan = buildSixJarPlan({ ...input, transactions: [salary, expense('Chi cho con', 2_000_000), expense('Chi cho con', 2_000_000)] });
    expect(plan).toMatchObject({ ready: true, available: 5_700_000 });
    expect(plan.jars.map(({ limit }) => limit)).toEqual([3_135_000, 570_000, 570_000, 570_000, 570_000, 285_000]);
  });

  it('waits for this month’s salary and retains early expenses on payday', () => {
    const early = [expense('Ăn uống', 638_653), expense('Chi cho con', 1_000_000)];
    const options = { ...input, transactions: early };
    const estimate = buildSixJarPlan(options);
    expect(estimate).toMatchObject({ ready: false, salary: 0, available: 0 });
    const actual = buildSixJarPlan({ ...options, salaryForBudget: 9_731_266, transactions: [...early, expense('Chi cho con', 3_000_000)] });
    expect(actual).toMatchObject({ available: 5_731_266 });
    expect([estimate, actual].map((plan) => plan.jars[0].spent)).toEqual([638_653, 638_653]);
  });

  it('deducts only the partial repayment, not its linked transfer or the funded expense', () => {
    const goals = [{ id: 'fund', isEmergencyFund: true }];
    const transfer = { type: 'INCOME', category: 'Chuyển khoản đến', amount: 1_000_000, goalId: 'fund', goalDelta: 1_000_000, fundRepaymentId: 'linked' };
    const transactions = [
      { ...salary, amount: 9_731_266 }, childPayment, transfer, expense('Chuyển khoản đi', 1_000_000),
      { ...expense('Ăn uống', 2_000_000), goalId: 'fund', goalDelta: -2_000_000 },
      expense('Ăn uống', 955_183),
    ];
    const repayments = [
      { kind: 'borrow', payDate: '2026-11-20', amount: 1_000_000 },
      { kind: 'borrow', payDate: '2026-12-01', amount: 500_000 },
      { kind: 'helped', payDate: '2026-11-21', amount: 50_000 },
    ];
    const plan = buildSixJarPlan({ ...input, goals, transactions, repayments });
    expect(plan).toMatchObject({ repaid: 1_000_000, available: 4_731_266 });
    expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(3_776_083);
  });

  it('excludes direct and transferred emergency funds from the salary portion of child costs', () => {
    const direct = { ...expense('Chi cho con', 1_000_000), goalId: 'fund', goalDelta: -1_000_000 };
    const partial = expense('Chi cho con', 3_000_000);
    const plan = buildSixJarPlan({ ...input, transactions: [salary, direct, partial],
      goals: [{ id: 'fund', isEmergencyFund: true }], context: { funded: (row) => row === partial ? 500_000 : 0 } });
    expect(plan).toMatchObject({ childPaid: 4_000_000, childDeduction: 2_500_000, available: 7_200_000 });
  });

  it('deducts actual child costs and never allocates without salary', () => {
    const options = { ...input, transactions: [salary, childPayment] };
    const budgets = [{ category: 'Chi cho con', amount: 4_500_000 }, { category: 'Ăn uống', amount: 1_000_000 }];
    expect(buildSixJarPlan({ ...options, budgets })).toMatchObject({
      ready: true, childTarget: 4_500_000, available: 5_700_000,
    });
    expect(buildSixJarPlan({ ...options, budgets, salaryForBudget: 0 }))
      .toMatchObject({ ready: false, available: 0 });
    expect(buildSixJarPlan({ ...options, budgets: budgets.slice(1) })).toMatchObject({
      ready: true, childTarget: 4_000_000, available: 5_700_000,
    });
  });

  it('adjusts by mapped spending, reserves money for unspent jars, and deducts repayments once', () => {
    const food = expense('Ăn uống', 150_000);
    const plan = buildSixJarPlan({
      ...input,
      transactions: [salary, childPayment, food],
      previousTransactions: [expense('Ăn uống', 1_000_000), expense('Giải trí', 1_000_000), expense('Chưa gán', 200_000), childPayment],
      context: { funded: (row) => row === food ? 50_000 : 0 },
      repayments: [{ kind: 'borrow', payDate: '2026-11-01', amount: 970_000 }],
    });
    expect(plan).toMatchObject({ ready: true, available: 4_730_000, previousUnassigned: 200_000 });
    expect(plan.jars[0]).toMatchObject({ limit: 2_601_500, spent: 100_000, remaining: 2_501_500 });
    expect(plan.jars[1].limit).toBe(473_000);
    expect(plan.jars.reduce((sum, jar) => sum + jar.limit, 0)).toBe(plan.available);
  });

  it('rounds allocations to the đồng without exceeding the remaining salary', () => {
    const plan = buildSixJarPlan({ ...input, transactions: [{ ...salary, amount: 4_000_007 }, childPayment] });
    expect(plan.jars.reduce((sum, jar) => sum + jar.limit, 0)).toBe(7);
  });
});
