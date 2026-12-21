import { describe, expect, it } from 'vitest';
import {
  splitReceipt, personalIncomeEntry, buildSalaryPicture,
  isEmergencyGoal,
  salaryPictureLines,
  listFlowItems,
  unpaidFundOffers,
  monthlyFundRepaymentOffers,
  outstandingFundLoans,
  previewFundMovement,
  buildFinanceContext,
  unpaidTransferDebt,
} from './salaryPicture.js';

const tx = (partial) => ({ amount: 0, goalId: '', goalDelta: 0, ...partial });

describe('buildSalaryPicture', () => {
  const goals = [{ id: 'emergency', name: 'Quỹ khẩn cấp' }];
  it('keeps the original balance across withdrawals, partial payments and a new year', () => {
    const fund = { ...goals[0], amount: 5_000_000, target: 20_000_000 };
    const history = [{ period: '2026-12', transactions: [] }, { period: '2027-01', transactions: [] }];
    const loans = () => outstandingFundLoans({ history, goals: [fund], repayments: [], through: '2027-01-31' });
    const move = (index, delta, expected, baseline = 5_000_000) => {
      const next = previewFundMovement(fund, loans(), delta);
      expect(next).toMatchObject({ baseline, remaining: expected });
      fund.amount = next.balance;
      const period = history[index];
      period.transactions.unshift({
        date: period.period + '-05', createdAt: String(period.transactions.length),
        type: delta < 0 ? 'EXPENSE' : 'INCOME', category: delta < 0 ? 'Chuyển khoản đi' : 'Chuyển khoản đến',
        goalId: fund.id, goalDelta: delta, amount: Math.abs(delta),
      });
      expect(loans().reduce((total, loan) => total + loan.amount, 0)).toBe(expected);
    };
    move(0, -2_000_000, 2_000_000);
    move(0, 500_000, 1_500_000);
    move(1, -300_000, 1_800_000);
    move(1, 800_000, 1_000_000);
    move(1, 1_000_000, 0);
    move(1, 200_000, 0);
    move(1, -100_000, 100_000, 5_200_000);
  });

  it('recognizes an emergency fund by name', () => {
    expect(isEmergencyGoal({ name: 'Quỹ khẩn cấp' })).toBe(true);
    expect(isEmergencyGoal({ name: 'Mua nhà' })).toBe(false);
  });

  it('holds an unconfirmed difference for review', () => {
    const picture = buildSalaryPicture({
      goals,
      transactions: [
        tx({ type: 'INCOME', category: 'Lương', amount: 9_700_000, date: '2027-01-01' }),
        tx({ type: 'INCOME', category: 'Thu nợ/Hoàn ứng', amount: 4_300_000, date: '2027-01-05' }),
        tx({ type: 'EXPENSE', category: 'Chi hộ', amount: 3_342_750, date: '2027-01-03' }),
        tx({ type: 'EXPENSE', category: 'Ăn uống', amount: 1_000_000, date: '2027-01-04' }),
      ],
    });

    expect(picture.income).toBe(9_700_000);
    expect(picture.expense).toBe(1_000_000);
    expect(picture.commission).toBe(0);
    expect(picture.matched).toBe(0);
    expect(picture.unmatchedReimbursement).toBe(4_300_000);
    expect(picture.surplus).toBe(picture.income - picture.expense);
  });

  it('keeps an unpaid chi hộ out of personal spending', () => {
    const picture = buildSalaryPicture({
      transactions: [
        tx({ type: 'INCOME', category: 'Lương', amount: 100 }),
        tx({ type: 'EXPENSE', category: 'Chi hộ', amount: 40 }),
      ],
    });
    expect(picture.income).toBe(100);
    expect(picture.expense).toBe(0);
    expect(picture.unreimbursed).toBe(40);
  });

  it('treats a personal emergency-fund expense as a loan, and chi hộ from that fund as chi hộ', () => {
    const picture = buildSalaryPicture({
      goals,
      transactions: [
        tx({ type: 'EXPENSE', category: 'Hóa đơn', amount: 1_200_000, goalId: 'emergency', goalDelta: -1_200_000 }),
        tx({ type: 'EXPENSE', category: 'Chi hộ', amount: 500_000, goalId: 'emergency', goalDelta: -500_000 }),
        tx({ type: 'EXPENSE', category: 'Ăn uống', amount: 300_000, goalId: 'save', goalDelta: -300_000 }),
      ],
    });
    expect(picture.expense).toBe(1_500_000);
    expect(picture.fundBorrow).toBe(1_200_000);
    expect(picture.helpedFromFund).toBe(500_000);
    expect(picture.fundBorrowByGoal).toEqual({ emergency: 1_200_000 });
  });

  it('keeps internal repayments out of spending and surplus', () => {
    const picture = buildSalaryPicture({
      repaid: 1_200_000,
      transactions: [
        tx({ type: 'INCOME', category: 'Lương', amount: 9_700_000 }),
        tx({ type: 'EXPENSE', category: 'Ăn uống', amount: 1_000_000 }),
      ],
    });
    expect(picture.expense).toBe(1_000_000);
    expect(picture.surplus).toBe(9_700_000 - 1_000_000);
  });

  it('offers only the part of last month that has not been repaid', () => {
    const offers = unpaidFundOffers({
      year: 2026,
      month: 10,
      goals,
      transactions: [
        tx({ type: 'EXPENSE', category: 'Hóa đơn', amount: 2_000_000, goalId: 'emergency', goalDelta: -2_000_000, date: '2026-11-02' }),
      ],
      repayments: [
        { goalId: 'emergency', kind: 'borrow', debtYear: 2026, debtMonth: 10, amount: 500_000 },
      ],
    });
    expect(offers).toEqual([{ goalId: 'emergency', amount: 1_500_000 }]);
  });

  it('carries installments across months and years until the balance is paid', () => {
    const history = [{
      period: '2026-11',
      transactions: [tx({
        type: 'EXPENSE', amount: 2_000_000, goalId: 'emergency', goalDelta: -2_000_000,
      })],
    }];
    const december = {
      goalId: 'emergency', kind: 'borrow', debtYear: 2026, debtMonth: 10,
      amount: 500_000, payDate: '2026-12-01',
    };
    const repayment = { history, goals, repayments: [december] };
    expect(monthlyFundRepaymentOffers({ ...repayment, payDate: '2026-12-15' })).toEqual([]);
    expect(monthlyFundRepaymentOffers({ ...repayment, payDate: '2027-01-01' })).toEqual([
      { goalId: 'emergency', amount: 1_500_000, debtYear: 2026, debtMonth: 10 },
    ]);
    expect(monthlyFundRepaymentOffers({
      ...repayment,
      repayments: [december, { ...december, amount: 1_500_000, payDate: '2027-01-01' }],
      payDate: '2027-02-01',
    })).toEqual([]);
  });

  it('shows new borrowing after a monthly payment and proposes the older balance first next month', () => {
    const borrow = (date, amount) => tx({
      type: 'EXPENSE', category: 'Mua sắm', date, amount, goalId: 'emergency', goalDelta: -amount,
    });
    const history = [
      { period: '2026-11', transactions: [borrow('2026-11-20', 4_000_000)] },
      { period: '2026-12', transactions: [borrow('2026-12-15', 1_000_000)] },
    ];
    const novemberDebt = { goalId: 'emergency', debtYear: 2026, debtMonth: 10 };
    const decemberDebt = { goalId: 'emergency', debtYear: 2026, debtMonth: 11 };
    const repayments = [{ ...novemberDebt, kind: 'borrow', amount: 2_000_000, payDate: '2026-12-05' }];
    const options = { history, goals, repayments };
    const remaining = [
      { ...novemberDebt, amount: 2_000_000 },
      { ...decemberDebt, amount: 1_000_000 },
    ];

    expect(outstandingFundLoans({ ...options, through: '2026-12-14' })).toEqual(remaining.slice(0, 1));
    expect(outstandingFundLoans({ ...options, through: '2026-12-31' })).toEqual(remaining);
    expect(monthlyFundRepaymentOffers({ ...options, payDate: '2026-12-20' })).toEqual([]);
    expect(monthlyFundRepaymentOffers({ ...options, payDate: '2027-01-05' })).toEqual(remaining);
    expect(outstandingFundLoans({
      ...options,
      through: '2027-01-05',
      repayments: [
        ...repayments,
        { ...novemberDebt, kind: 'borrow', amount: 2_000_000, payDate: '2027-01-05' },
        { ...decemberDebt, kind: 'borrow', amount: 500_000, payDate: '2027-01-05' },
      ],
    })).toEqual([{ ...decemberDebt, amount: 500_000 }]);
  });

  it('owes the full fund transfer and leaves the unspent remainder out of income', () => {
    const picture = buildSalaryPicture({
      goals,
      transactions: [
        tx({ type: 'EXPENSE', category: 'Chuyển khoản đi', amount: 1_500_000, wallet: 'Viettel Pay', goalId: 'emergency', goalDelta: -1_500_000, date: '2026-11-10', transferId: 'move-1' }),
        tx({ type: 'INCOME', category: 'Chuyển khoản đến', amount: 1_500_000, wallet: 'Agribank', date: '2026-11-10', transferId: 'move-1' }),
        tx({ type: 'EXPENSE', category: 'Ăn uống', amount: 100_000, wallet: 'Agribank', date: '2026-11-09' }),
        tx({ type: 'EXPENSE', category: 'Mua sắm', amount: 1_352_254, wallet: 'Agribank', date: '2026-11-12' }),
      ],
    });
    expect(picture.fundBorrow).toBe(1_500_000);
    expect(picture.expense).toBe(1_452_254);
    expect(picture.commission).toBe(0);
    expect(picture.income).toBe(0);
    expect(picture.fundBorrowByGoal).toEqual({});
  });

  it('reconciles old transfers, manual returns and installment records without counting a paired return twice', () => {
    const history = [
      { period: '2026-09', transactions: Object.freeze([Object.freeze(tx({
        type: 'EXPENSE', category: 'Chuyển khoản đi', date: '2026-09-01',
        goalId: 'emergency', goalDelta: -1000, amount: 1000,
      }))]) },
      { period: '2026-10', transactions: [
        tx({ type: 'INCOME', category: 'Chuyển khoản đến', date: '2026-10-01', goalId: 'emergency', goalDelta: 200, amount: 200 }),
        tx({ type: 'INCOME', category: 'Chuyển khoản đến', date: '2026-10-05', goalId: 'emergency', goalDelta: 300, amount: 300, fundRepaymentId: 'installment' }),
      ] },
    ];
    const repayments = [
      { kind: 'borrow', goalId: 'emergency', debtYear: 2026, debtMonth: 8, amount: 300, payDate: '2026-10-05' },
    ];
    const options = { history, goals, repayments };
    expect(outstandingFundLoans({ ...options, through: '2026-10-02' })[0].amount).toBe(800);
    expect(monthlyFundRepaymentOffers({ ...options, payDate: '2026-11-01' })[0].amount).toBe(500);
    expect(monthlyFundRepaymentOffers({
      ...options,
      payDate: '2026-10-02',
      repayments: [{ ...repayments[0], amount: 800 }],
    })).toEqual([]);
    expect(buildSalaryPicture({ transactions: history[1].transactions, goals, repaid: 300 }).repaid).toBe(500);
  });

  it('does not assume that unrelated receipts settle advances', () => {
    const advances = [70, 45].map((amount, i) => tx({ id: String(i), type: 'EXPENSE',
      category: 'Chi hộ', amount, date: '2027-01-01', wallet: 'A' }));
    const receipt = (id, date, amount, wallet) => tx({ id, date, amount, wallet,
      type: 'INCOME', category: 'Thu nợ/Hoàn ứng' });
    const receipts = [receipt('a', '2027-01-02', 50, 'B'), receipt('b', '2027-01-03', 80, 'A'),
      receipt('c', '2027-01-04', 20, 'B')];
    const transactions = [...receipts, ...advances];
    const context = buildFinanceContext(transactions, []);
    expect(context.reconcile(transactions)).toMatchObject({ matched: 0, commission: 0, unreimbursed: 115, unmatchedReimbursement: 150 });
    expect(context.reconcile(advances, '2027-01-02').unreimbursed).toBe(115);
    expect(receipts.map((item) => context.receipt(item))).toEqual([undefined, undefined, undefined]);
    expect(context.reconcile(transactions.filter((item) => item.wallet === 'B')).commission).toBe(0);
  });

  it('leaves equal advances pending unless a receipt is explicitly linked', () => {
    const first = tx({ id: 'first', type: 'EXPENSE', category: 'Chi hộ', date: '2026-12-01', amount: 100 });
    const second = tx({ id: 'second', type: 'EXPENSE', category: 'Chi hộ', date: '2026-12-02', amount: 100 });
    const receipt = tx({ id: 'receipt', type: 'INCOME', category: 'Thu nợ/Hoàn ứng', date: '2027-01-01', amount: 100 });
    const context = buildFinanceContext([first, second, receipt], goals);
    expect(buildSalaryPicture({ transactions: [receipt], context })).toMatchObject({
      commission: 0, matched: 0, unmatchedReimbursement: 100,
    });
    expect(context.receipt(receipt)).toBeUndefined();
    const linked = buildFinanceContext([first, second, receipt], goals, [{ receiptKey: 'receipt', expenseKey: 'second' }]);
    expect(buildSalaryPicture({ transactions: [receipt], context: linked })).toMatchObject({
      commission: 0, matched: 100, unmatchedReimbursement: 0,
    });
    expect(buildSalaryPicture({ transactions: [second], context: linked }).unreimbursed).toBe(100);
  });

  it('requires an explicit link even for a unique amount and identical note', () => {
    const first = tx({ id: 'old', date: '2027-01-30', type: 'EXPENSE', category: 'Chi hộ', amount: 60 });
    const second = tx({ id: 'new', date: '2027-02-01', type: 'EXPENSE', category: 'Chi hộ', amount: 100, note: 'Đi chợ' });
    const payment = tx({ id: 'receipt', date: '2027-02-02', type: 'INCOME', category: 'Thu nợ/Hoàn ứng', amount: 100, note: 'Đi chợ' });
    const last = { ...payment, id: 'last', date: '2027-02-03', amount: 80 };
    expect(buildFinanceContext([last, second, payment, first], goals).receipt(payment)).toBeUndefined();
    const context = buildFinanceContext([last, second, payment, first], goals, [{receiptKey:'receipt',expenseKey:'new'}]);
    expect(context.receipt(payment)).toMatchObject({ commission: 0, allocations: [
      { expense: second, amount: 100 },
    ] });
    expect(context.receipt(last)).toBeUndefined();
  });

  it('allows correcting automatic allocations after later same-day payments', () => {
    const expense = (id) => tx({ id, date: '2027-01-30', type: 'EXPENSE', category: 'Chi hộ', amount: 100 });
    const first = expense('x');
    const second = expense('y');
    const receipt = (id, amount) => tx({ id, date: '2027-02-01', type: 'INCOME', category: 'Thu nợ/Hoàn ứng', amount });
    const early = receipt('a', 100);
    const late = receipt('b', 200);
    const rows = [late, first, early, second];
    const auto = buildFinanceContext(rows, goals);
    expect(auto.candidates(early)).toEqual([first, second]);
    expect(auto.candidates(late)).toEqual([first, second]);
    const linked = buildFinanceContext(rows, goals, [{ receiptKey: 'a', expenseKey: 'y' }]);
    expect(linked.candidates(late)).toEqual([first]);
    const flow = listFlowItems([early, late], goals, linked);
    expect(flow.reimbursements.find(({ id }) => id === 'a')).toMatchObject({
      linkedExpenseKey: 'y', allocations: [{ expense: second, amount: 100 }],
    });
    expect(linked.reconcile(rows)).toMatchObject({ matched: 100, commission: 0, unreimbursed: 100, unmatchedReimbursement: 200 });
    expect(linked.reconcile([first, second], '2027-01-30').unreimbursed).toBe(200);
  });

  it('applies the remainder of a targeted repayment to later open borrowing from the same fund', () => {
    const borrow = (date) => tx({ type: 'EXPENSE', category: 'Mua sắm', date, goalId: 'emergency', goalDelta: -100, amount: 100 });
    const history = [
      { period: '2026-10', transactions: [borrow('2026-10-01')] },
      { period: '2026-11', transactions: [
        borrow('2026-11-01'),
        tx({ type: 'INCOME', category: 'Chuyển khoản đến', date: '2026-11-05', goalId: 'emergency', goalDelta: 100, amount: 100 }),
      ] },
    ];
    const repayments = [{ kind: 'borrow', goalId: 'emergency', debtYear: 2026, debtMonth: 9, amount: 100, payDate: '2026-11-10' }];
    expect(outstandingFundLoans({ history, goals, repayments, through: '2026-11-30' })).toEqual([]);
  });

  it('keeps an earlier explicit partial match when a later receipt is explicitly linked', () => {
    const spent = tx({ id: 'help', type: 'EXPENSE', category: 'Chi hộ', date: '2026-10-01', amount: 100, note: 'Order 1' });
    const first = tx({ id: 'first', type: 'INCOME', category: 'Thu nợ/Hoàn ứng', date: '2026-10-02', amount: 40, note: 'Order 1' });
    const second = tx({ id: 'second', type: 'INCOME', category: 'Thu nợ/Hoàn ứng', date: '2026-10-03', amount: 60 });
    const transactions = [spent, first, second];
    const context = buildFinanceContext(transactions, goals, [{ receiptKey: 'first', expenseKey: 'help' }, { receiptKey: 'second', expenseKey: 'help' }]);
    expect(context.reconcile(transactions)).toMatchObject({ matched: 100, unreimbursed: 0, unmatchedReimbursement: 0 });
  });

  it('counts a transfer back into the fund as the repayment', () => {
    const picture = buildSalaryPicture({
      goals,
      transactions: [
        tx({ type: 'INCOME', category: 'Lương', amount: 9_700_000, date: '2026-12-01' }),
        tx({ type: 'EXPENSE', category: 'Chuyển khoản đi', amount: 1_500_000, wallet: 'Agribank', date: '2026-12-02', transferId: 'back-1' }),
        tx({ type: 'INCOME', category: 'Chuyển khoản đến', amount: 1_500_000, wallet: 'Viettel Pay', goalId: 'emergency', goalDelta: 1_500_000, date: '2026-12-02', transferId: 'back-1' }),
      ],
    });
    expect(picture.income).toBe(9_700_000);
    expect(picture.expense).toBe(0);
    expect(picture.repaid).toBe(1_500_000);
    expect(picture.surplus).toBe(9_700_000);
  });

  it('clears the carried fund transfer once the money returns', () => {
    const past = [
      tx({ id: 'out', type: 'EXPENSE', category: 'Chuyển khoản đi', amount: 1_500_000, wallet: 'Viettel Pay', goalId: 'emergency', goalDelta: -1_500_000, date: '2026-11-10', transferId: 'move-1' }),
    ];
    const returned = [
      tx({ id: 'back', type: 'INCOME', category: 'Chuyển khoản đến', amount: 1_500_000, wallet: 'Viettel Pay', goalId: 'emergency', goalDelta: 1_500_000, date: '2026-12-02', transferId: 'back-1' }),
    ];
    expect(unpaidTransferDebt({ pastTransactions: past, laterTransactions: [], goals, year: 2026, month: 11 })).toBe(1_500_000);
    expect(unpaidTransferDebt({ pastTransactions: past, laterTransactions: returned, goals, year: 2026, month: 11 })).toBe(0);
  });

  it('lists the fund transfer but does not trace later purchases', () => {
    const goals = [{ id: 'emergency', name: 'Quỹ khẩn cấp' }];
    const shopee = tx({ id: 'shop', type: 'EXPENSE', category: 'Mua sắm', amount: 1_352_254, wallet: 'Agribank', date: '2026-11-12', note: 'Shopee' });
    const flow = listFlowItems([
      tx({ id: 'out', type: 'EXPENSE', category: 'Chuyển khoản đi', amount: 1_500_000, wallet: 'Viettel Pay', goalId: 'emergency', goalDelta: -1_500_000, date: '2026-11-10', transferId: 'move-1' }),
      tx({ id: 'in', type: 'INCOME', category: 'Chuyển khoản đến', amount: 1_500_000, wallet: 'Agribank', date: '2026-11-10', transferId: 'move-1' }),
      tx({ id: 'help', type: 'EXPENSE', category: 'Chi hộ', amount: 3_342_750, wallet: 'Viettel Pay', date: '2026-11-03' }),
      tx({ id: 'back', type: 'INCOME', category: 'Thu nợ/Hoàn ứng', amount: 4_300_000, wallet: 'Viettel Pay', date: '2026-11-05' }),
      shopee,
    ], goals);
    expect(flow.helped.map((item) => item.amount)).toEqual([3_342_750]);
    expect(flow.reimbursements.map((item) => item.amount)).toEqual([4_300_000]);
    expect(flow.transfers[0].toWallet).toBe('Agribank');
    expect(flow.spends).toEqual([]);
    expect(flow.spent).toBe(0);
  });

  it('writes the glance lines', () => {
    const lines = salaryPictureLines({
      matched: 100,
      commission: 20,
      unreimbursed: 0,
      fundBorrow: 50,
      outstandingBorrow: 80,
      repaid: 0,
    });
    expect(lines[0]).toMatch(/Chi hộ/);
    expect(lines[1]).toMatch(/Hoa hồng/);
    expect(lines[2]).toMatch(/Mượn quỹ/);
    expect(lines[3]).toMatch(/Còn nợ quỹ/);
  });
});

it('keeps collections separate from personal money and counts only explicit commission', () => {
  const rows = [
    {id:'a',date:'2026-12-01',category:'Thu hộ',type:'INCOME',amount:900000},
    {id:'b',date:'2027-01-02',category:'Trả tiền thu hộ',type:'EXPENSE',amount:600000},
    {id:'c',date:'2027-01-03',category:'Hoa hồng',type:'INCOME',amount:25000},
  ];
  const context = buildFinanceContext(rows, []);
  expect(context.heldAt('2026-12-31')).toBe(900000);
  expect(buildSalaryPicture({transactions:rows.slice(1),context})).toMatchObject({held:300000,commission:25000,income:25000,expense:0});
});
it('carries partial repayment across years and wallets without inventing commission', () => {
  const advance = {id:'x',date:'2026-12-01',wallet:'Bank',type:'EXPENSE',category:'Chi hộ',amount:500000};
  const first = {id:'y',date:'2027-01-01',wallet:'Cash',type:'INCOME',category:'Thu nợ/Hoàn ứng',amount:200000};
  const last = {...first,id:'z',date:'2027-01-02',amount:300000};
  const extra = {...last,id:'extra',date:'2027-01-03',amount:15000};
  const context = buildFinanceContext([advance,first,last,extra],[],[{receiptKey:'y',expenseKey:'x'},{receiptKey:'z',expenseKey:'x'}]);
  expect(context.outstandingAt('2026-12-31')).toBe(500000);
  expect(context.outstandingAt('2027-01-01')).toBe(300000);
  expect(buildSalaryPicture({transactions:[first,last,extra],context})).toMatchObject({matched:500000,outstandingAdvances:0,unmatchedReimbursement:15000,commission:0,income:0});
});

it('matches electricity once and keeps a separate purchase refund out of income', () => {
  const transactions = [
    {id:'old', date:'2026-12-02', type:'EXPENSE', category:'Chi hộ', amount:40000},
    {id:'bill', date:'2026-12-05', type:'EXPENSE', category:'Chi hộ', amount:900000},
    {id:'cash', date:'2026-12-05', type:'INCOME', category:'Thu nợ/Hoàn ứng', amount:900000},
    {id:'refund', date:'2026-12-19', type:'INCOME', category:'Hoàn tiền mua hàng', amount:65000},
  ];
  const context = buildFinanceContext(transactions,[],[{receiptKey:'cash',expenseKey:'bill'}]);
  expect(buildSalaryPicture({transactions,context})).toMatchObject({income:0,expense:0,commission:0,matched:900000,outstandingAdvances:40000,unmatchedReimbursement:0});
});

it('splits a single selected receipt without increasing the wallet twice', () => {
  const expense = { id:'e', type:'EXPENSE', category:'Chi hộ', amount:900000, wallet:'Bank', date:'2026-12-05' };
  const receipt = { id:'r', type:'INCOME', category:'Thu nợ/Hoàn ứng', amount:920000, wallet:'Cash', date:'2027-01-02',
    commissionFor:'e', confirmedCommission:20000 };
  const links = [{receiptKey:'r',expenseKey:'e'}];
  const context = buildFinanceContext([expense, receipt],[],links);
  expect(splitReceipt(920000,900000)).toEqual({principal:900000,commission:20000,outstanding:0});
  expect(splitReceipt(500000,900000)).toEqual({principal:500000,commission:0,outstanding:400000});
  expect(context.advances('2026-12-31')[0].remaining).toBe(900000);
  expect(context.advances()[0]).toMatchObject({received:900000,remaining:0});
  expect(buildSalaryPicture({transactions:[receipt],context})).toMatchObject({income:20000,commission:20000,matched:900000,unmatchedReimbursement:0});
  expect(personalIncomeEntry(receipt,context)).toMatchObject({category:'Hoa hồng',amount:20000,sourceReceipt:receipt});
  expect(buildFinanceContext([{...expense,amount:800000},receipt],[],links).receipt(receipt)).toMatchObject({commission:0,unmatched:120000});
  expect(buildFinanceContext([expense,receipt],[]).receipt(receipt)).toBeUndefined();
});

it('closes November 2026 without changing recorded receipts or matching December against November', () => {
  const old = {id:'old',type:'EXPENSE',category:'Chi hộ',date:'2026-11-04',amount:900000};
  const paid = {id:'paid',type:'INCOME',category:'Thu nợ/Hoàn ứng',date:'2026-11-08',amount:920000};
  const current = {...old,id:'current',date:'2026-12-01'};
  const receipt = {...paid,id:'receipt',amount:900000,date:'2026-12-02'};
  const context = buildFinanceContext([old,paid,current,receipt],[]);
  expect(context.advances('2026-11-30')).toEqual([]);
  expect(context.candidates(receipt)).toEqual([current]);
  expect(context.receipt(paid)).toMatchObject({matched:900000,commission:20000,unmatched:0});
  expect(buildFinanceContext([old],[]).outstandingAt()).toBe(0);
  expect(buildFinanceContext([old,receipt],[]).receipt(receipt)).toBeUndefined();
  expect(buildFinanceContext([{...old,date:'2027-11-04'}],[]).outstandingAt()).toBe(900000);
});

it('does not silently rematch an old receipt after one of two equal advances is settled', () => {
  const a = {id:'a',date:'2026-12-03',type:'EXPENSE',category:'Chi hộ',amount:40000};
  const b = {...a,id:'b'};
  const old = {...a,id:'old',date:'2026-12-05',type:'INCOME',category:'Thu nợ/Hoàn ứng'};
  const paid = {...old,id:'paid',date:'2026-12-04',receiptParts:[{id:'a',amount:40000,advance:true}]};
  const ledger = buildFinanceContext([a,b,old,paid]);
  expect(ledger.receipt(old)).toBeUndefined();
  expect(ledger.candidates(old)).toEqual([b]);
  expect(ledger.outstandingAt()).toBe(40000);
});
