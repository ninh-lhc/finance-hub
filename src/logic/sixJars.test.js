import { describe, expect, it } from 'vitest';
import { buildJarHistory } from './sixJars.js';
import { buildSixJarPlan, decodeJarSettings, withJarCategories, DEFAULT_JAR_SETTINGS, encodeJarSettings, missingJarIdeas, SIX_JARS, suggestJarSettings } from './sixJars.js';

const expense = (category, amount) => ({ type: 'EXPENSE', category, amount });
const salary = { type: 'INCOME', category: 'Lương', amount: 9_700_000 };
const childPayment = expense('Chi cho con', 4_000_000);
const input = {
  walletTotal: 0,
  year: 2026,
  month: 10,
  goals: [],
  repayments: [],
  settings: DEFAULT_JAR_SETTINGS,
  previousTransactions: [],
};

describe('monthly jar transfers', () => {
  it('counts early wallet purchases once across payday and partial repayment', () => {
    const goals = [{ id: 'fund', isEmergencyFund: true }];
    const transactions = [
      expense('Ăn uống', 700_000),
      { ...expense('Chuyển khoản đi', 2_000_000), goalId: 'fund', goalDelta: -2_000_000, transferId: 'loan' },
      { type: 'INCOME', category: 'Chuyển khoản đến', amount: 2_000_000, transferId: 'loan', wallet: 'Agribank' },
      { ...expense('Di chuyển', 1_200_000), wallet: 'Agribank' },
      expense('Chi hộ', 200_000),
    ];
    const plan = (walletTotal) => buildSixJarPlan({ ...input, goals, transactions, walletTotal });
    expect(plan(900_000)).toMatchObject({ available: 900_000, spent: 1_900_000 });
    transactions.push({ ...salary, amount: 10_000_000 }, childPayment);
    expect(plan(6_900_000).jars[0].spent).toBe(1_900_000);
    transactions.push(expense('Chuyển khoản đi', 500_000),
      { type: 'INCOME', category: 'Chuyển khoản đến', amount: 500_000, goalId: 'fund', goalDelta: 500_000 });
    expect(plan(6_400_000)).toMatchObject({ available: 6_400_000, repaid: 500_000 });
    expect(plan(6_400_000).jars.reduce((sum, jar) => sum + jar.share, 0)).toBe(6_400_000);
  });
  const income = { ...salary, amount: 6_000_000 };
  it('uses multiple sources, preserves total and reverses automatically after edits', () => {
    const transactions = [income, expense('Khám bệnh', 1_500_000)];
    const plan = buildSixJarPlan({ ...input, walletTotal: 4_500_000, transactions });
    expect(plan.transfers).toEqual([
      { from: 'play', to: 'health', amount: 825_000 },
      { from: 'shopping', to: 'health', amount: 125_000 },
    ]);
    expect(plan.jars[1]).toMatchObject({ shortfall: 950_000, remaining: 0, limit: 1_500_000 });
    expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(4_500_000);
    expect(buildSixJarPlan({ ...input, transactions: [income] }).transfers).toEqual([]);
  });

  it('resets deficits across years', () => {
    const history = [{ period: '2026-12', transactions: [{ ...income, date: '2026-12-10' }, expense('Mua sắm', 7_000_000)] }];
    const plan = buildJarHistory({ ...input, history, year: 2027, month: 0, transactions: [] });
    expect(plan).toMatchObject({ available: 0, transfers: [] });
    expect(plan.jars.every((jar) => jar.remaining === 0)).toBe(true);
  });

  it('does not charge November overspending to December jars', () => {
    const transactions = [{ ...salary, amount: 9_731_266, date: '2026-12-19' }, childPayment,
      expense('Mua sắm', 46_530), expense('Đám tiệc', 95_000), expense('Ăn uống', 813_653)];
    const history = [
      { period: '2026-11', transactions: [{ ...income, date: '2026-11-10' }, expense('Mua sắm', 7_000_000)] },
      { period: '2026-12', transactions },
    ];
    const plan = buildJarHistory({ ...input, month: 11, history, transactions, walletTotal: 4_776_083,
      repayments: [{ kind: 'borrow', payDate: '2026-12-19', amount: 1_000_000 }] });
    expect(plan.transfers).toEqual([]);
    expect(plan.jars[3]).toMatchObject({ limit: 523_126, spent: 46_530, remaining: 476_596 });
    expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(4_776_083);
  });

  it('uses previous surplus only for statistics', () => {
    const history = ['08','09','10'].map((m) => ({ period: '2026-' + m, transactions: [] }));
    history[0].transactions = [{ ...income, date: '2026-08-15' }, expense('Ăn uống', 300_000)];
    const plan = buildJarHistory({ ...input, history, transactions: [] });
    expect(plan.available).toBe(0);
    expect(plan).not.toHaveProperty('suggestions');
    expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(0);
  });
});

describe('6 jars based on previous spending', () => {
  it('assigns existing expenses across all six short labels without overriding later edits', () => {
    expect(SIX_JARS.map(({ label }) => label)).toEqual(['Sinh hoạt', 'Sức khỏe', 'Công nghệ', 'Mua sắm', 'Giải trí', 'Hiếu hỉ']);
    const categories = ['Khám Bệnh', 'Sửa xe', 'Mua vàng', 'Sách', 'Mua Sắm', 'Đám Tiệc',
      'Con Cái', 'Chi hộ', 'Chuyển khoản đi', 'Chuyển khoản đến', 'Hoàn quỹ khẩn cấp'];
    const old = { childCategory: 'Con Cái', assignmentVersion: 2, categoryJars: [{ category: 'Sửa xe', jar: 'needs' }] };
    const settings = decodeJarSettings(old, categories);
    expect(Object.fromEntries(settings.categoryJars)).toEqual({
      'Khám Bệnh': 'health', 'Sửa xe': 'needs', 'Mua vàng': 'shopping',
      'Sách': 'tech', 'Mua Sắm': 'shopping', 'Đám Tiệc': 'giving',
    });
    const manual = { ...settings, categoryJars: [['Sửa xe', 'needs']] };
    expect(decodeJarSettings(encodeJarSettings(manual), categories)).toEqual(manual);
  });
  it('moves legacy ceremonies out of living costs and preserves subsequent choices', () => {
    const old = { categoryJars: [['Đám Tiệc', 'needs'], ['Khám Bệnh', 'needs']] };
    expect(decodeJarSettings(old).categoryJars).toEqual([['Đám Tiệc', 'giving'], ['Khám Bệnh', 'health']]);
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
    expect(stored.categoryJars).toEqual([{ category: 'Mua sắm', jar: 'shopping' }]);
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
      'Ăn uống': 'needs', 'Mua sắm': 'shopping', 'Học phí': 'tech',
      'Ủng hộ': 'giving',
    });
    const plan = buildSixJarPlan({
      ...input,
      settings,
      walletTotal: 5_700_000, transactions: [salary, expense('Tiền cho con', 4_000_000)],
      previousTransactions: [expense('Mua sắm', 500_000), expense('Chi hộ', 10_000_000)],
    });
    expect(plan).toMatchObject({ available: 5_700_000, mappedPrevious: 500_000 });
    expect(plan.jars.find(({ id }) => id === 'shopping').limit).toBe(520_000);
  });
  it('uses all active wallets net of locks, after salary', () => {
    const plan = buildSixJarPlan({ ...input, walletTotal: 25_000_000, locked: 20_000_000, transactions: [salary] });
    expect(plan.jars.map(j => j.share)).toEqual([2_250_000, 450_000, 675_000, 450_000, 675_000, 500_000]);
  });

  it('counts a bonus only once, through wallet balances', () => {
    const transactions = [{ type: 'INCOME', category: 'Thưởng', amount: 1_000_000 }, expense('Ăn uống', 100_000)];
    const plan = buildSixJarPlan({ ...input, transactions, walletTotal: 900_000 });
    expect(plan.jars[0]).toMatchObject({ share: 150000, spent: 100_000, limit: 250000 });
    expect(plan.jars.reduce((sum, jar) => sum + jar.share, 0)).toBe(900000);
    expect(plan.ready).toBe(true);
    transactions.push({ ...salary, amount: 1000000 });
    const paid = buildSixJarPlan({ ...input, transactions, walletTotal: 1900000 });
    expect(paid.jars[0]).toMatchObject({ share: 650000, spent: 100000, limit: 750000 });
  });

  it('counts the purchase once and keeps the linked repayment outside the jars', () => {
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
    const plan = buildSixJarPlan({ ...input, goals, transactions, repayments, walletTotal: 2_776_083 });
    expect(plan).toMatchObject({ repaid: 1_000_000, available: 2_776_083 });
    expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(2_776_083);
  });

  it('counts child costs regardless of wallet funding', () => {
    const direct = { ...expense('Chi cho con', 1_000_000), goalId: 'fund', goalDelta: -1_000_000 };
    const partial = expense('Chi cho con', 3_000_000);
    const plan = buildSixJarPlan({ ...input, transactions: [salary, direct, partial],
      goals: [{ id: 'fund', isEmergencyFund: true }] });
    expect(plan).toMatchObject({ childPaid: 4_000_000, available: 0 });
  });

  it('never allocates negative cash or subtracts child costs twice', () => {
    const plan = buildSixJarPlan({ ...input, walletTotal: 4_000_000, locked: 5_000_000, transactions: [childPayment] });
    expect(plan.jars.every(j => j.share === 0)).toBe(true);
    expect(buildSixJarPlan({ ...input, walletTotal: 100, transactions: [childPayment] }).available).toBe(100);
  });

  it('does not deduct internal repayments or change spending according to funding', () => {
    const food = expense('Ăn uống', 150_000);
    const plan = buildSixJarPlan({
      ...input,
      walletTotal: 5_550_000, transactions: [salary, childPayment, food],
      previousTransactions: [expense('Ăn uống', 1_000_000), expense('Giải trí', 1_000_000), expense('Chưa gán', 200_000), childPayment],
      repayments: [{ kind: 'borrow', payDate: '2026-11-01', amount: 970_000 }],
    });
    expect(plan).toMatchObject({ available: 5_550_000, previousUnassigned: 200_000 });
    expect(plan.jars[0]).toMatchObject({ limit: 2_600_000, spent: 150_000, remaining: 2_450_000 });
    expect(plan.jars[1].limit).toBe(520_000);
    expect(plan.jars.reduce((sum, jar) => sum + jar.share, 0)).toBe(plan.available);
  });

  it('rounds allocations to the đồng without exceeding the wallet balance', () => {
    const plan = buildSixJarPlan({ ...input, walletTotal: 7, transactions: [{ ...salary, amount: 4_000_007 }, childPayment] });
    expect(plan.jars.reduce((sum, jar) => sum + jar.limit, 0)).toBe(7);
  });
});

it('reconciles a late salary, receipts, fund movements and a later month', () => {
  const wallet = 'Agribank';
  const incoming = (date, category, amount) => ({ wallet, date, type: 'INCOME', category, amount });
  const transfer = (date, amount, borrow) => [
    { wallet: borrow ? 'Quỹ' : wallet, type: 'EXPENSE', date, category: 'Chuyển khoản đi', amount,
      transferId: date, ...(borrow && { goalId: 'f', goalDelta: -amount }) },
    { ...incoming(date, 'Chuyển khoản đến', amount), wallet: borrow ? wallet : 'Quỹ',
      transferId: date, ...(!borrow && { goalId: 'f', goalDelta: amount }) },
  ];
  const transactions = [
    incoming('2026-11-02', 'Tiền công', 200000),
    ...transfer('2026-11-03', 1000000, true),
    { ...expense('Ăn uống', 1500000), wallet, date: '2026-11-05' },
    incoming('2026-11-10', 'Lương', 10000000),
    { ...childPayment, wallet, date: '2026-11-11' },
    ...transfer('2026-11-12', 300000, false),
    incoming('2026-11-14', 'Thưởng', 500000),
  ];
  const history = [
    { period: '2026-10', transactions: [incoming('2026-10-01', 'Số dư', 6000000)] },
    { period: '2026-11', transactions },
    { period: '2026-12', transactions: [...transfer('2026-12-02', 700000, false), incoming('2026-12-03', 'Thưởng', 100000)] },
  ];
  const options = { ...input, history, transactions, wallets: [wallet, 'Quỹ'], walletTotal: 11300000,
    locked: 5000000, goals: [{ id: 'f', wallet: 'Quỹ', isEmergencyFund: true }] };
  const plan = buildJarHistory(options);
  expect(plan).toMatchObject({ ready: true, walletTotal: 11200000, locked: 4300000, difference: 0,
    available: 6900000, pool: 8400000, spent: 1500000, flow: { payday: '2026-11-10', opening: 1000000,
      salary: 10000000, released: 1000000, deposited: 300000, outside: 4000000, transfers: 0 } });
  expect(plan.flow.receipts.map(row => row.category)).toEqual(['Tiền công', 'Thưởng']);
  expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(plan.available);
  expect(buildJarHistory({ ...options, walletTotal: 11300010 }).difference).toBe(10);
});

it('separates advances, recoveries and child expenses without changing the wallet total', () => {
  const transactions = [
    { ...salary, date: '2026-11-10' }, childPayment,
    { ...expense('Chi hộ', 500000), wallet: 'Bank', date: '2026-11-03' },
    { type: 'INCOME', category: 'Thu nợ/Hoàn ứng', amount: 300000, wallet: 'Cash', date: '2026-11-05' },
    { type: 'INCOME', category: 'Thưởng', amount: 150000, date: '2026-11-15' },
    expense('Ăn uống', 100000), expense('Chưa gán', 50000),
  ];
  const plan = buildSixJarPlan({ ...input, transactions, walletTotal: 5500000 });
  expect(plan.flow).toMatchObject({ advances: 500000, recovered: 300000, otherPaid: 50000,
    receipts: [transactions[4]], recoveries: [transactions[3]], opening: 0 });
  expect(plan.pool).toBe(5600000);
  expect(plan.pool - plan.spent).toBe(plan.available);
});

it('reserves at most 500k each month and never creates extra money', () => {
  for (const walletTotal of [0, 7, 499999, 500000, 500001, 4747275, 9000000]) {
    const plan = buildSixJarPlan({ ...input, transactions: [salary], walletTotal });
    expect(plan.jars[5].allocation).toBe(Math.min(walletTotal, 500000));
    expect(plan.jars.reduce((n,j) => n + j.allocation, 0)).toBe(walletTotal);
    if (walletTotal === 4747275) expect(plan.jars.map(j => j.limit)).toEqual([2123638,424728,637091,424727,637091,500000]);
  }
});

it('upgrades old categories once, retaining later manual assignments', () => {
  const categories = withJarCategories(['Khám Bệnh', 'Mua sắm', 'Chi hộ', 'Con Cái', 'Hóa đơn']);
  const config = decodeJarSettings({ assignmentVersion: 3, childCategory: 'Con Cái',
    categoryJars: [{ category: 'Khám Bệnh', jar: 'needs' }, { category: 'Mua sắm', jar: 'play' }] }, categories);
  const map = new Map(config.categoryJars);
  expect(map.get('Khám Bệnh')).toBe('health');
  expect(map.get('Mua sắm')).toBe('shopping');
  expect(map.get('Ebook')).toBe('tech');
  expect(map.get('Game')).toBe('play');
  expect(map.get('Đóng góp')).toBe('giving');
  expect(map.get('Hóa đơn')).toBe('needs');
  expect(map.has('Chi hộ') || map.has('Con Cái')).toBe(false);
  map.set('Ebook', 'play');
  expect(new Map(decodeJarSettings(encodeJarSettings({ ...config, categoryJars: [...map] }), categories).categoryJars).get('Ebook')).toBe('play');
});
it('covers a periodic medical bill in the agreed order without withdrawing funds', () => {
  const plan = buildSixJarPlan({ ...input, walletTotal: 500000, transactions: [salary, expense('Khám bệnh', 2000000)] });
  expect(plan.transfers.map(t => t.from)).toEqual(['play', 'shopping', 'tech', 'giving', 'needs']);
  expect(plan.jars[1].remaining).toBe(0);
  expect(plan.jars.reduce((n,j) => n + j.remaining, 0)).toBe(500000);
});

it('matches cash and bank balances after excluding fully locked wallets', () => {
  const transactions = [salary, childPayment, expense('Ăn uống', 917000),
    expense('Khám bệnh', 95000), expense('Mua sắm', 46530)];
  const cash = 100000, bank = 3700000, locked = 20000000;
  const plan = buildSixJarPlan({ ...input, walletTotal: cash + bank + locked, locked, transactions });
  expect(plan).toMatchObject({ remainingTotal: cash + bank, jarDifference: 0, pool: 4858530 });
  expect(plan.jars.reduce((sum, jar) => sum + jar.remaining, 0)).toBe(3800000);
});

it('reserves money held for others across months and separates opening balances', () => {
  const held = {type:'INCOME',category:'Thu hộ',amount:500000,date:'2026-10-01'};
  const opening = {type:'INCOME',category:'Số dư đầu kỳ',amount:200000,date:'2026-11-01'};
  const transactions = [salary,opening,expense('Trả tiền thu hộ',200000)];
  const plan = buildJarHistory({...input,transactions,history:[{period:'2026-10',transactions:[held]}],walletTotal:10200000});
  expect(plan).toMatchObject({held:300000,spent:0,available:9900000,pool:9900000,flow:{opening:200000,receipts:[],otherPaid:0}});
});

it('separates pending receipts, principal and commission and explains total personal spending', () => {
  const transactions = [
    { ...expense('Chi hộ', 200000), id: 'a', date: '2026-12-01' },
    { type: 'INCOME', category: 'Thu nợ/Hoàn ứng', amount: 205485, id: 'r', date: '2026-12-02',
      receiptParts: [{ id: 'a', amount: 200000, advance: true }], refundExtra: 5485 },
    { type: 'INCOME', category: 'Thu nợ/Hoàn ứng', amount: 902595, id: 'u', date: '2026-12-03' },
    { ...childPayment, date: '2026-12-04' },
    { ...expense('Ăn uống', 7913777), date: '2026-12-05' },
  ];
  const plan = buildSixJarPlan({ ...input, month: 11, transactions });
  expect(plan).toMatchObject({
    spent: 7913777, childPaid: 4000000, personalExpense: 11913777,
    flow: { recovered: 200000, pending: 902595, receipts: [{ category: 'Hoa hồng', amount: 5485 }] },
  });
});

it('groups child aliases and a custom school category outside jars even with legacy assignments', () => {
  const settings = { ...DEFAULT_JAR_SETTINGS, childCategory: 'Học phí bé',
    categoryJars: [['Con Cái','needs'],['Học phí bé','tech']] };
  const transactions = ['Con Cái','Chi cho con','Tiền cho con','Học phí bé'].map(name => expense(name,1000000));
  const plan = buildSixJarPlan({ ...input, settings, transactions });
  expect(plan).toMatchObject({childPaid:4000000,spent:0,unassigned:0});
});
