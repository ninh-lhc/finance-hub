import PeriodOverview from '../report/PeriodOverview.jsx';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import DashboardView from './DashboardView.jsx';
import { cashFlowAdvisor, deriveFinanceLogic } from '../../logic/deriveFinance.js';

it('keeps the dashboard layout and masks only the overview figures except available money', () => {
  const transaction = {id:'s',date:'2026-12-02',type:'INCOME',category:'Lương',wallet:'Bank',amount:9731266};
  const props = {selectedMonth:11,selectedYear:2026,annualSelectedMonth:'ALL',transactions:[transaction],
    annualTransactions:[transaction],goals:[],wallets:['Bank'],walletBalances:{Bank:3793991}};
  const logic = deriveFinanceLogic(props);
  const render = show => renderToStaticMarkup(<DashboardView {...props} logic={logic}
    initialShowBalance={show} walletView="chart"
    advances={[{remaining:951009, received:0, transaction:{id:'test',date:'2026-12-19',amount:951009}}]}
    sixJarsPanel={<div>1.234.567</div>}/>);
  expect(render(true)).toContain('9.731.266');
  expect(render(true)).toContain('1.234.567');
  const hidden = render();
  expect(hidden).toContain('3.793.991');
  const summary = hidden.split('1.234.567')[0];
  for (const label of ['Thu tháng này', 'Chi tháng này', 'Chênh lệch thu chi', 'Khóa quỹ', 'Chờ nhận lại', '••••']) {
    expect(summary).toContain(label);
  }
  expect(summary).not.toContain('951.009');
  expect(render(true)).toContain('951.009');
  expect(render(true)).toContain('Ẩn số liệu');
  const loading = renderToStaticMarkup(<DashboardView {...props} logic={{...logic, closingReady:false}} />);
  expect(loading).toContain('Đang đối chiếu');
  expect(loading).not.toContain('3.793.991');
  expect(summary).not.toContain('9.731.266');
  expect(hidden).toContain('1.234.567');
  expect(hidden).toContain('Hiện số liệu');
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
  const html = renderToStaticMarkup(<DashboardView {...props} logic={logic} initialShowBalance walletView="chart" />);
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
    <DashboardView {...props} logic={logic} walletView={walletView} initialShowBalance={showBalance} />);
  for (const view of ['chart', 'list']) {
    const card = render(view, true).split('Cơ cấu ví tiền')[1];
    expect(card).toContain('3.793.991');
    expect(card).toContain('12.979.891');
    expect(card).toContain('Có thể chi 3.329.891');
    expect(card).toContain('Có thể chi 0');
    const page = render(view, false);
    expect(page.split('Cơ cấu ví tiền')[1]).toContain('Có thể chi 3.329.891');
    const hidden = page.split('Cố vấn dòng tiền')[0];
    expect(hidden).toContain('Đang giữ hộ');
    expect(hidden).toContain('3.793.991');
    for (const amount of ['3.329.891', '12.979.891', '9.650.000', '34.694.505', '21.250.514']) {
      expect(hidden).not.toContain(amount);
    }
  }
});

it('shows consistent personal totals and distinct balance details on the dashboard and monthly all-wallet report', () => {
  const transactions = [
    ['INCOME', 'Lương', 16617244], ['EXPENSE', 'Thiết bị', 11913777],
    ['EXPENSE', 'Chi hộ', 951009], ['INCOME', 'Thu hộ', 9650000],
  ].map(([type, category, amount], id) => ({ type, category, amount, id: String(id), date: '2026-12-10', wallet: 'Bank' }));
  const props = { selectedYear: 2026, selectedMonth: 11, transactions, annualTransactions: transactions,
    goals: [], wallets: ['Bank'], walletBalances: { Bank: 13443991 }, annualSelectedMonth: 'ALL' };
  const logic = deriveFinanceLogic(props);
  const dashboard = renderToStaticMarkup(<DashboardView {...props} logic={logic} initialShowBalance />);
  const report = renderToStaticMarkup(<PeriodOverview {...props} logic={logic} ready />);
  for (const html of [dashboard, report]) {
    let index = -1;
    for (const value of ['Thu tháng này', '16.617.244',
      'Chi tháng này', '11.913.777', 'Chênh lệch thu chi', '4.703.467', 'Chi hộ trong kỳ', '951.009']) {
      const next = html.indexOf(value, index + 1);
      expect(next, value).toBeGreaterThan(index);
      index = next;
    }
  }
  expect(dashboard).toContain('3.793.991');
  expect(report).not.toContain('Khả dụng chi tiêu');
  expect(report).toContain('Đang giữ hộ');
  expect(report).toContain('Thu chi theo từng đợt 7 ngày');
  expect(report).not.toContain('Chi trung bình / tháng');
  expect(report).toContain('Chi trung bình');
  expect(report).not.toContain('Ẩn số liệu');
});

it('reserves deficits from the largest free wallet without changing cash', () => {
  for (const [debt, expected] of [[-300000,700000],[-1200000,0]]) {
    const props = { selectedYear:2027, selectedMonth:0, annualSelectedMonth:'ALL', transactions:[],
      annualTransactions:[], goals:[], wallets:['A','B'], walletBalances:{A:1000000,B:debt} };
    const logic = deriveFinanceLogic(props);
    expect(logic.spendableBal).toBe(1000000 + debt);
    expect(logic.fullWalletList.map(w => w.spendable)).toEqual([expected,0]);
    expect(logic.fullWalletList[0].cover).toBe(1000000 - expected);
  }
});

it('includes August to December in January without adding them to annual totals', () => {
  const income = {type:'INCOME',category:'Lương',amount:2500000,wallet:'Bank'};
  const logic = deriveFinanceLogic({ selectedYear:2027,selectedMonth:0,annualSelectedMonth:'ALL',
    annualTransactions:[],transactions:[],wallets:['Bank'],walletBalances:{Bank:0},goals:[],
    chartBoundaryTransactions:[{...income,date:'2026-12-01'}] });
  expect(logic.recentMonths.map(m=>m.month)).toEqual([7,8,9,10,11,0]);
  expect(logic.recentMonths[4]).toMatchObject({year:2026,income:2500000});
  expect(logic.yearSummary.every(m=>m.year===2027 && m.income===0)).toBe(true);
});

it('hides early salary in the reserve, recent rows and wallet detail until revealed', () => {
  const transactions = [{ id:'future', date:'2027-01-21', category:'Lương', type:'INCOME', wallet:'Bank',
    amount:9876543, salaryPeriod:'2027-02', salaryUsage:{'2027-01':1234567} }];
  const props = { selectedYear:2027, selectedMonth:0, annualSelectedMonth:'ALL', transactions,
    annualTransactions:transactions, wallets:['Bank'], walletBalances:{Bank:12000000}, goals:[] };
  const logic = {...deriveFinanceLogic(props),isCurrentMonthView:true};
  const render = show => renderToStaticMarkup(<DashboardView {...props} logic={logic} initialShowBalance={show}
    selectedWalletDetail="Bank" onAdjustSalary={()=>{}} />);
  const hidden = render(false);
  const visible = render(true);
  for (const value of ['9.876.543','1.234.567','8.641.976','Sử dụng thêm']) {
    expect(hidden.includes(value), value).toBe(false);
    expect(visible).toContain(value);
  }
  expect(hidden).toContain('Lương nhận trước');
});
