import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import DashboardView from './DashboardView.jsx';
import { deriveFinanceLogic } from '../../logic/deriveFinance.js';

it('removes sensitive dashboard content from markup while amounts are hidden', () => {
  const transaction = {id:'s',date:'2026-12-02',type:'INCOME',category:'Lương',wallet:'Bank',amount:9731266};
  const props = {selectedMonth:11,selectedYear:2026,annualSelectedMonth:'ALL',transactions:[transaction],
    annualTransactions:[transaction],goals:[],wallets:['Bank'],walletBalances:{Bank:9731266}};
  const logic = deriveFinanceLogic(props);
  const render = show => renderToStaticMarkup(<DashboardView {...props} logic={logic}
    showBalance={show} walletView="chart" generateDashboardAdvice={() => ''}
    sixJarsPanel={<div>1.234.567</div>}/>);
  expect(render(true)).toContain('9.731.266');
  expect(render(true)).toContain('1.234.567');
  const hidden = render(false);
  expect(hidden).not.toContain('9.731.266');
  expect(hidden).not.toContain('1.234.567');
  expect(hidden).toContain('Hiện số dư');
});
