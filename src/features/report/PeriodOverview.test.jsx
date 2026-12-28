import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PeriodOverview from './PeriodOverview.jsx';
import { buildPeriodReport } from '../../logic/periodReport.js';

const advance = (id, date, amount) => ({ id, date, amount, note: id, wallet: 'Agribank', type: 'EXPENSE', category: 'Chi hộ' });
const receipt = (id, date, amount, parts) => ({
  id, date, amount, wallet: 'Tiền mặt', type: 'INCOME', category: 'Thu nợ/Hoàn ứng',
  receiptParts: parts.map(([id, amount]) => ({ id, amount, advance: true })),
});
const transactions = [
  advance('Tháng đã khóa', '2026-11-23', 58000),
  advance('Tiền điện', '2026-12-05', 902595),
  advance('Hạt giống', '2026-12-22', 20000),
  { ...receipt('r', '2026-12-25', 300000, [['Tiền điện', 120000], ['Hạt giống', 20000]]), refundExtra: 160000 },
  receipt('later', '2027-01-02', 782595, [['Tiền điện', 782595]]),
];
const december = { transactions, from: '2026-12-01', to: '2026-12-31' };

describe('advance report', () => {
  it('opens the selected month and displays each advance once with its payment status', () => {
    const html = renderToStaticMarkup(<PeriodOverview ready transactions={transactions} selectedYear={2026} selectedMonth={11} />);
    expect(html).toContain('2026-12-31');
    expect(html).not.toContain('Tháng đã khóa');
    expect(html.match(/Hạt giống/g)).toHaveLength(1);
    expect(html).toContain('Đã nhận đủ');
    expect(html).toContain('Đã nhận một phần');
    expect(html).not.toContain('Thu nợ/Hoàn ứng');
  });

  it('splits a shared receipt once and excludes payments after the cutoff', () => {
    const report = buildPeriodReport(december);
    expect(report.picture).toMatchObject({ helped: 922595, matched: 140000, outstandingAdvances: 782595, income: 160000, expense: 0 });
    expect(report.flow.separateReceipts).toEqual([]);
    expect(report.flow.helped).toMatchObject([
      { remaining: 0, payments: [{ amount: 20000 }] },
      { remaining: 782595, payments: [{ amount: 120000 }] },
    ]);
  });

  it('shows only money received in scope when the original expense is outside the month or wallet', () => {
    const cash = buildPeriodReport({ ...december, wallet: 'Tiền mặt' });
    expect(cash.flow.helped).toEqual([]);
    expect(cash.flow.separateReceipts).toMatchObject([{ outside: 140000 }]);
    const jan = buildPeriodReport({ transactions, from: '2027-01-01', to: '2027-01-31' });
    expect(jan.flow.helped).toEqual([]);
    expect(jan.flow.separateReceipts).toMatchObject([{ outside: 782595 }]);
    expect(jan.picture.outstandingAdvances).toBe(0);
  });

  it('keeps an unlinked receipt separate until confirmed', () => {
    const rows = [transactions[1], { ...receipt('unmatched', '2026-12-06', 902595, []), receiptParts: undefined }];
    const pending = buildPeriodReport({ ...december, transactions: rows });
    expect(pending.flow.separateReceipts).toMatchObject([{ pending: 902595 }]);
    expect(pending.picture.outstandingAdvances).toBe(902595);
    const linked = buildPeriodReport({ ...december, transactions: rows, reimbursementLinks: [{ receiptKey: 'unmatched', expenseKey: 'Tiền điện' }] });
    expect(linked.flow.separateReceipts).toEqual([]);
    expect(linked.picture.outstandingAdvances).toBe(0);
  });
});

it('offers settlement only for open advances at the current outstanding amount', () => {
  const rows = [...transactions.slice(0, 4), advance('Máy hút bụi', '2026-12-19', 951009)];
  const actions = { current: new Map([['Tiền điện', 782595], ['Máy hút bụi', 951009], ['Hạt giống', 0]]) };
  const render = () => renderToStaticMarkup(<PeriodOverview ready transactions={rows} selectedYear={2026} selectedMonth={11} advanceActions={actions} />);
  const html = render();
  expect(html.match(/Nhận lại tiền/g)).toHaveLength(2);
  expect(html).toContain('Chuyển thành chi cá nhân');
  expect(html).toContain('Tất toán phần còn thiếu');
  actions.current.set('Tiền điện', 0);
  expect(render()).not.toContain('Tất toán phần còn thiếu');
});

it('shows no income instead of a zero saving rate when only spending occurs', () => {
  const rows = [{...advance('a','2026-12-02',50000),category:'Ăn uống'}];
  const html = renderToStaticMarkup(<PeriodOverview ready transactions={rows} selectedYear={2026} selectedMonth={11} />);
  expect(html).toContain('Không có thu nhập trong kỳ');
  expect(html).not.toContain('Tỷ lệ tiết kiệm 0');
});
