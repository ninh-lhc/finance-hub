import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import DashboardView from './DashboardView.jsx';
import { cashFlowAdvisor, deriveFinanceLogic } from '../../logic/deriveFinance.js';

it('removes sensitive dashboard content from markup while amounts are hidden', () => {
  const transaction = {id:'s',date:'2026-12-02',type:'INCOME',category:'Lương',wallet:'Bank',amount:9731266};
  const props = {selectedMonth:11,selectedYear:2026,annualSelectedMonth:'ALL',transactions:[transaction],
    annualTransactions:[transaction],goals:[],wallets:['Bank'],walletBalances:{Bank:9731266}};
  const logic = deriveFinanceLogic(props);
  const render = show => renderToStaticMarkup(<DashboardView {...props} logic={logic}
    showBalance={show} walletView="chart"
    sixJarsPanel={<div>1.234.567</div>}/>);
  expect(render(true)).toContain('9.731.266');
  expect(render(true)).toContain('1.234.567');
  const hidden = render(false);
  expect(hidden).not.toContain('9.731.266');
  expect(hidden).not.toContain('1.234.567');
  expect(hidden).toContain('Hiện số dư');
});

it('uses only flexible spending for advice while keeping monthly expenses intact', () => {
  const transactions = [
    ['Lương', 10000000], ['Con Cái', 4000000], ['Chuyển khoản đi', 1000000],
    ['Thiết bị', 2000000], ['Ăn uống', 1500000], ['Thiết bị', 500000],
  ].map(([category, amount], i) => ({
    id: String(i), date: '2026-12-05', type: i ? 'EXPENSE' : 'INCOME', wallet: 'Bank', category, amount,
  }));
  const props = { selectedMonth: 11, selectedYear: 2026, annualSelectedMonth: 'ALL', transactions,
    annualTransactions: transactions, goals: [], wallets: ['Bank'], walletBalances: { Bank: 1000000 } };
  const logic = deriveFinanceLogic(props);
  expect(logic.expense).toBe(8000000);
  expect(cashFlowAdvisor(logic.monthData, logic.spendableBal)).toEqual({
    budget: 5000000, expense: 4000000, spendRate: 80, safeCap: 4000000, overCap: 0,
    topExpense: { name: 'Thiết bị', value: 2500000 },
  });
  const html = renderToStaticMarkup(<DashboardView {...props} logic={logic} showBalance walletView="chart" />);
  const card = html.split('Cố vấn dòng tiền')[1].split('</button>')[0];
  expect(card).toContain('Ổn');
  expect(card).toContain('80%');
  expect(card).toContain('Thiết bị');
  expect(card).not.toContain('Con Cái');
});

it('excludes custom child categories and repayments without excluding actual purchases paid from funds', () => {
  const rows = ['Chi cho con', 'Học phí bé', 'Trả quỹ', 'Hoàn quỹ khẩn cấp', 'Trả về quỹ', 'Chi hộ', 'Trả tiền thu hộ']
    .map(category => ({ type: 'EXPENSE', category, amount: 500 }));
  rows.push({ type: 'EXPENSE', category: 'Khác', fundRepaymentId: 'r', amount: 300 });
  expect(cashFlowAdvisor(rows, 0, 'Học phí bé')).toMatchObject({ expense: 0, spendRate: 0, topExpense: null });
  rows.push({ type: 'EXPENSE', category: 'Thuốc', goalId: 'fund', goalDelta: -100, amount: 100 });
  expect(cashFlowAdvisor(rows, 0, 'Học phí bé')).toMatchObject({ expense: 100, topExpense: { name: 'Thuốc' } });
});

it('keeps gross balances and shows money available per wallet in both views', () => {
  const transactions = [{ id: 'power', type: 'INCOME', category: 'Thu hộ', date: '2026-12-23', amount: 9650000, wallet: 'Agribank' }];
  const walletBalances = { 'Tiền mặt': 464100, Agribank: 12979891, 'Viettel Money': 21250514 };
  const props = { selectedMonth: 11, selectedYear: 2026, annualSelectedMonth: 'ALL', transactions,
    annualTransactions: transactions, goals: [{ name: 'Tiết kiệm', wallet: 'Viettel Money', amount: 21250514 }],
    wallets: Object.keys(walletBalances), walletBalances };
  const logic = deriveFinanceLogic(props);
  expect(logic.globalBal).toBe(34694505);
  expect(logic.spendableBal).toBe(3793991);
  expect(logic.fullWalletList.map(w => w.spendable)).toEqual([464100, 3329891, 0]);
  const render = (walletView, showBalance) => renderToStaticMarkup(
    <DashboardView {...props} logic={logic} walletView={walletView} showBalance={showBalance} />);
  for (const view of ['chart', 'list']) {
    const card = render(view, true).split('Cơ cấu ví tiền')[1];
    expect(card).toContain('3.793.991');
    expect(card).toContain('12.979.891');
    expect(card).toContain('Có thể chi 3.329.891');
    expect(card).toContain('Có thể chi 0');
    expect(render(view, false)).not.toContain('3.329.891');
  }
});
