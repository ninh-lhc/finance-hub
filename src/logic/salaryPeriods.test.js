import { describe, expect, it } from 'vitest';
import { salaryForMonth } from './salaryPeriods.js';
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
