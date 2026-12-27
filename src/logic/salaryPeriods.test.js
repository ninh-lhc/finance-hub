import { buildPeriodReport } from './periodReport.js';
import { describe, expect, it } from 'vitest';
import { buildJarHistory, DEFAULT_JAR_SETTINGS } from './sixJars.js';
import { deriveFinanceLogic, cashFlowAdvisor } from './deriveFinance.js';
import { salaryFields, salaryForm, salaryBudget, salaryForMonth } from './salaryPeriods.js';
import { buildMonthComparison } from './monthComparison.js';
import { parseFinanceCsv, serializeFinanceCsv } from './financeCsv.js';

describe('salary periods', () => {
  it('keeps January receipts intact while comparing the December and January salary periods', () => {
    const salary = { type: 'INCOME', category: 'Lương', date: '2027-01-20', amount: 10_000_000, wallet: 'Tiền mặt' };
    const rows = [
      { ...salary, salaryPeriod: '2026-12', salaryBudgetMonth: '2027-02' },
      salary,
    ];
    const comparison = buildMonthComparison({
      currentTransactions: rows, salaryHistory: rows, selectedYear: 2027, selectedMonth: 0,
    });
    expect(comparison.income).toBe(20_000_000);
    expect(comparison.previousIncome).toBe(0);
    expect(comparison.salaryByPeriod).toEqual({ current: 10_000_000, previous: 10_000_000 });
    expect(salaryForMonth(rows, '2027-02', 'salaryBudgetMonth')).toBe(10_000_000);
    const csv = parseFinanceCsv(serializeFinanceCsv({ transactions: rows }));
    expect(csv.rows[0].data).toMatchObject({ salaryPeriod: '2026-12', salaryBudgetMonth: '2027-02', date: '2027-01-20' });
  });
});

const early = { id: 'feb', wallet: 'Bank', type: 'INCOME', category: 'Lương', date: '2027-01-25',
  salaryPeriod: '2027-02', amount: 10000000 };

it('holds a future salary by default and validates the allocation choices', () => {
  const save = form => salaryFields({ ...early, ...form });
  expect(save({}).salaryUsage).toEqual({ '2027-01': 0 });
  expect(save({ salaryMode: 'all' }).salaryUsage).toEqual({ '2027-01': 10000000 });
  expect(save({ salaryMode: 'part', salaryEarly: 11000000 })).toBeNull();
  expect(save({ salaryMode: 'part', salaryEarly: 0 })).toBeNull();
  expect(save({ salaryPeriod: '2027-01' }).salaryUsage).toEqual({});
  const row = { ...early, ...save({ salaryMode: 'part', salaryEarly: 3000000 }) };
  expect(salaryForm(row)).toEqual({ salaryMode: 'part', salaryEarly: 3000000 });
  const csv = parseFinanceCsv(serializeFinanceCsv({ transactions: [row] }));
  expect(csv.rows[0].data.salaryUsage).toEqual({ '2027-01': 3000000 });
});

it('uses cash carried forward, holds salary once and unlocks without creating February income', () => {
  const regular = { ...early, id: 'jan', salaryPeriod: '2027-01', date: '2027-01-05' };
  const rows = [regular, { ...early, salaryUsage: { '2027-01': 4000000 } }];
  const transactions = [...rows, { id: 'tet', date: '2027-01-30', category: 'Lễ Tết', type: 'EXPENSE', amount: 13200000, wallet: 'Bank' }];
  const history = [{ period: '2027-01', transactions }];
  const options = { history, wallets: ['Bank'], year: 2027, walletTotal: 6800000, goals: [], settings: DEFAULT_JAR_SETTINGS };
  const january = buildJarHistory({ ...options, month: 0, transactions });
  expect(january).toMatchObject({ pool: 14000000, available: 800000, remainingTotal: 800000,
    salaryPlan: { received: 20000000, allocated: 14000000, reserved: 6000000 } });
  const february = buildJarHistory({ ...options, month: 1, transactions: [] });
  expect(february).toMatchObject({ ready: true, pool: 6800000, remainingTotal: 6800000, flow: { opening: 800000 },
    salaryPlan: { received: 0, released: 6000000, allocated: 6000000, reserved: 0 } });
  const dashboard = month => deriveFinanceLogic({
    ...options, selectedYear: 2027, selectedMonth: month, annualSelectedMonth: 'ALL', annualTransactions: transactions,
    transactions: month ? [] : transactions, walletBalances: { Bank: 6800000 },
  });
  expect(dashboard(0)).toMatchObject({ income: 20000000, spendableBal: 800000, fullWalletList: [{ deferred: 6000000, spendable: 800000 }] });
  expect(dashboard(1)).toMatchObject({ income: 0, spendableBal: 6800000 });
  expect(cashFlowAdvisor([], dashboard(1).spendableBal).budget).toBe(6800000);
});

it('keeps earlier budgets intact when releasing and re-reserving across years', () => {
  const rows = [{ ...early, date: '2026-12-20', salaryPeriod: '2027-03',
    salaryUsage: { '2026-12': 1000000, '2027-01': 3000000, '2027-02': 2000000 } }];
  expect(salaryBudget(rows, '2026-12').reserved).toBe(9000000);
  expect(salaryBudget(rows, '2027-01').released).toBe(2000000);
  expect(salaryBudget(rows, '2027-02').deferred).toBe(1000000);
  expect(salaryBudget(rows, '2027-03').released).toBe(8000000);
  expect(salaryBudget(rows, '2027-04').released).toBe(0);
});

it('reports early pay once and separates the salary period from the usable amount', () => {
  const transactions = [
    { ...early, salaryUsage: { '2027-01': 4000000 } },
    { ...early, id: 'jan', salaryPeriod: '2027-01' },
  ];
  const report = (from, to, wallet) => buildPeriodReport({
    transactions, history: [{ transactions }], from, to, wallet,
  }).salaryBreakdown;
  expect(report('2027-01-01', '2027-01-31')).toEqual({ received: 20000000, byPeriod: 10000000, allocated: 14000000 });
  expect(report('2027-02-01', '2027-02-28')).toEqual({ received: 0, byPeriod: 10000000, allocated: 6000000 });
  expect(report('2027-01-01', '2027-12-31')).toEqual({ received: 20000000, byPeriod: 20000000, allocated: 20000000 });
  expect(report('2027-02-01', '2027-02-28', 'Cash').allocated).toBe(0);
  expect(report('2027-01-10', '2027-02-28')).toBeNull();
});
