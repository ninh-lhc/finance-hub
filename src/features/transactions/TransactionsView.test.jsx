import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import TransactionsView from './TransactionsView.jsx';
import { deriveFinanceLogic, deriveTransactionView } from '../../logic/deriveFinance.js';
import { buildAmountDelta, buildMonthComparison } from '../../logic/monthComparison.js';
import { buildPeriodReport } from '../../logic/periodReport.js';
import { refundLedger, PERSONAL_REFUND } from '../../logic/personalRefunds.js';

const transactions = [
  ['EXPENSE','Đồ cá nhân','Mua bao tay',99000],
  ['EXPENSE','Ăn uống','Ăn sáng',60000],
  ['EXPENSE','Ebook','Sách điện tử',400000],
  ['EXPENSE','Thiết bị','Mua máy in',2973000],
  ['INCOME','Lương','Lương tháng 12',9731266],
  ['EXPENSE','Chi hộ','Mua máy hút bụi',951009],
  ['INCOME','Thu hộ','Thu hộ tiền điện',9650000],
].map(([type,category,note,amount],i)=>({id:String(i),date:'2026-12-'+[29,29,27,26,20,19,12][i],type,category,note,amount,wallet:i===1?'Tiền mặt':'Agribank'}));
const filters = {filterType:'ALL',filterWallet:'ALL',filterCategory:'ALL',searchQuery:''};
const props = { ...filters, selectedMonth:11, selectedYear:2026,annualSelectedMonth:'11',
  wallets:['Tiền mặt','Agribank'],walletBalances:{},goals:[] };

it('uses net personal figures across all four tabs and preserves the actual amount on journal lines', () => {
  const rows = [...transactions, {id:'r',type:'INCOME',date:'2026-12-30',category:PERSONAL_REFUND,
    wallet:'Agribank',refundFor:'0',refundPrincipal:49000,amount:49000}];
  const net = refundLedger(rows).project(rows);
  const logic = {...deriveFinanceLogic({...props,transactions:net,annualTransactions:net}),
    ...deriveTransactionView({...filters, transactions:rows}),grossRows:rows};
  const comparison = buildMonthComparison({...props,currentTransactions:net,yearTransactions:net,ready:true});
  const report = buildPeriodReport({transactions:rows,from:'2026-12-01',to:'2026-12-31'});
  for (const summary of [logic.salaryPicture,comparison,report,logic.yearSummary[11]]) {
    expect(summary).toMatchObject({income:9731266,expense:3483000,surplus:6248266});
  }
  expect(logic.annualData.scopeExpense).toBe(report.expense);
  expect(report.intervals.reduce((n,row)=>n+row.expense,0)).toBe(report.expense);
  const html=renderToStaticMarkup(<TransactionsView {...props} ready logic={logic} monthComparison={comparison}/>);
  for(const value of ['3.483.000','6.248.266','−99.000','+49.000','8 giao dịch']) expect(html.includes(value),value).toBe(true);
});

it('filters the actual wallet and matches unaccented Vietnamese notes', () => {
  const rows = [{...transactions[0],linkedWallet:'Tiền mặt'}];
  const view = filterWallet => deriveTransactionView({...filters,transactions:rows,filterWallet,searchQuery:'do ca nhan'}).filteredTransactions;
  expect(view('Agribank')).toHaveLength(0);
  expect(view('Tiền mặt')).toEqual(rows);
});

it('keeps delta signs consistent for a negative prior balance', () => {
  expect(buildAmountDelta(75,-100)).toMatchObject({direction:'up',percent:175});
});

it('matches annual average and count for the current calendar year', () => {
  const selectedYear = new Date().getFullYear();
  const rows = transactions.map(t => ({...t, date: selectedYear + '-01-02'}));
  const annual = deriveFinanceLogic({...props,selectedYear,annualSelectedMonth:'ALL',transactions:[],annualTransactions:rows});
  const report = buildPeriodReport({transactions:rows, from:selectedYear+'-01-01',to:selectedYear+'-12-31'});
  expect(report.averageMonths).toEqual(annual.annualData.activeMonths);
  expect(report.averageMonthlyExpense).toEqual(annual.annualData.avgMonthlyExpense);
});
