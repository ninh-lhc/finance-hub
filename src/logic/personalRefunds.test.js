import { checkReceiptRevision, validateReceiptChange } from './receiptGuard.js';
import { transactionsForCategory } from './monthReport.js';
import { buildPeriodReport } from './periodReport.js';
import { it, expect } from 'vitest';
import { PERSONAL_REFUND, refundLedger, refundOptions, refundSplit, planReceipt } from './personalRefunds.js';
import { buildFinanceContext, buildSalaryPicture } from './salaryPicture.js';
import { buildJarHistory, DEFAULT_JAR_SETTINGS as settings } from './sixJars.js';
import { calculateWalletBalances } from './balanceMaintenance.js';

const salary = {id:'salary', type:'INCOME', amount:5000000, wallet:'Bank', category:'Lương', date:'2026-12-02'};
const purchase = {id:'buy', type:'EXPENSE', amount:800000, wallet:'Bank', category:'Mua sắm', date:'2026-12-10'};
it('offers purchases from December 2026 onward across months and excludes archived purchases even on edit', () => {
  const old = {...purchase,id:'old',date:'2026-11-30'};
  const first = {...purchase,id:'first',date:'2026-12-01'};
  const ledger = refundLedger([old,first,purchase]);
  const ids = (date, original) => refundOptions(ledger,date,original).map(item => item.transaction.id);
  expect(ids('2026-11-30')).toEqual([]);
  expect(ids('2026-12-01')).toEqual(['first']);
  expect(ids('2027-01-01')).toEqual(['first','buy']);
  expect(ids('2026-12-01',{refundFor:'old'})).toEqual(['first']);
});
function receive(amount, remaining = 800000, date = '2026-12-20', id='refund') {
  const {principal, extra} = refundSplit(amount,remaining);
  return {id,type:'INCOME',category:PERSONAL_REFUND,date,wallet:'Cash',amount,refundFor:'buy',refundPrincipal:principal,refundExtra:extra};
}
const plan = (transactions,walletTotal,history=[]) => buildJarHistory({settings,transactions,walletTotal,goals:[],repayments:[],history,year:2026,month:11});
it('reduces only the original jar, once, across wallets', () => {
  const rows = [salary,purchase,receive(300000)];
  const net = refundLedger(rows).project(rows);
  expect(buildSalaryPicture({transactions:net})).toMatchObject({expense:500000,income:5000000,helped:0});
  expect(calculateWalletBalances({wallets:['Bank','Cash'],transactions:rows})).toEqual({Bank:4200000,Cash:300000});
  expect(plan(rows,4500000)).toMatchObject({pool:5000000,spent:500000,remainingTotal:4500000,flow:{otherPaid:0,opening:0}});
  expect(net[1].sourceReceipt).toBe(purchase);
  expect(rows[1].amount).toBe(800000);
});
it('keeps last year closed and recognizes only the additional income', () => {
  const refund=receive(1200000,800000,'2027-01-12');
  const ledger=refundLedger([salary,purchase,refund]);
  expect(buildSalaryPicture({transactions:ledger.project([salary,purchase])}).expense).toBe(800000);
  expect(buildSalaryPicture({transactions:ledger.project([refund])}).income).toBe(400000);
  const history=[{period:'2026-12',transactions:[salary,purchase]},{period:'2027-01',transactions:[refund]}];
  expect(plan([salary,purchase],5400000,history)).toMatchObject({spent:800000,available:4200000});
  const jan=buildJarHistory({settings,transactions:[refund],walletTotal:5400000,goals:[],repayments:[],history,year:2027,month:0});
  expect(jan).toMatchObject({ready:true,remainingTotal:5400000,available:5400000,flow:{opening:4200000,refunds:800000,receipts:[{amount:400000}]}});
});
it('handles partial payments, excess, edits and deletion without phantom debt', () => {
  const rows=[salary,purchase,receive(300000),receive(550000,500000,'2026-12-25','final')];
  expect(refundLedger(rows).purchases.get('buy').remaining).toBe(0);
  expect(refundLedger(rows,'final').purchases.get('buy').remaining).toBe(500000);
  expect(plan(rows,5050000)).toMatchObject({pool:5050000,spent:0,flow:{otherPaid:0,receipts:[{amount:50000}]}});
  expect(plan(rows.slice(0,2),4200000).spent).toBe(800000);
  expect(refundLedger([{...purchase,category:'Chi hộ'},salary]).purchases.size).toBe(0);
});

const advance = {...purchase,id:'advance',category:'Chi hộ',amount:300000};
const options = [advance,purchase].map(transaction => ({transaction,remaining:transaction.amount}));
const picks = options.map(({transaction}) => ({id:transaction.id}));
it('credits one wallet once, clears advances, reduces personal spending and counts only the excess', () => {
  const result = planReceipt({amount:1150000,picks},options);
  expect(result).toMatchObject({valid:true,extra:50000});
  const receipt = {...salary,id:'mixed',date:'2026-12-20',wallet:'Cash',amount:1150000,...result.payload};
  const rows = [salary,advance,purchase,receipt];
  const net = refundLedger(rows).project(rows);
  expect(net.at(-1).sourceReceipt).toBe(receipt);
  expect(buildSalaryPicture({transactions:net,context:buildFinanceContext(rows)})).toMatchObject({
    matched:300000,expense:0,income:5050000,outstandingAdvances:0,unmatchedReimbursement:0
  });
  expect(calculateWalletBalances({wallets:['Bank','Cash'],transactions:rows})).toEqual({Bank:3900000,Cash:1150000});
  expect(plan(rows,5050000)).toMatchObject({spent:0,available:5050000,flow:{recovered:300000,opening:0,otherPaid:0,receipts:[{amount:50000}]}});
});
it('requires explicit partial amounts and carries only the unpaid advance forward', () => {
  expect(planReceipt({amount:500000,picks},options).valid).toBe(false);
  expect(planReceipt({amount:600000,picks:[picks[0],picks[0]]},options).valid).toBe(false);
  const result = planReceipt({amount:500000,picks:[{id:'advance',amount:200000},{id:'buy',amount:300000}]},options);
  expect(result.valid).toBe(true);
  const receipt = {...salary,id:'mixed',date:'2027-01-02',amount:500000,...result.payload};
  const rows = [advance,purchase,receipt];
  const context = buildFinanceContext(rows);
  expect(context.outstandingAt('2026-12-31')).toBe(300000);
  expect(context.outstandingAt()).toBe(100000);
  expect(refundLedger(rows).project(rows)[1].amount).toBe(800000);
  expect(refundLedger(rows).purchases.get('buy').remaining).toBe(500000);
  expect(refundLedger(rows,'mixed').purchases.get('buy').remaining).toBe(800000);
});

it('does not apply later refunds to earlier report cutoffs', () => {
  const transactions = [purchase,receive(800000)];
  const net = refundLedger(transactions).project(transactions);
  const expense = to => buildPeriodReport({transactions:net,from:'2026-12-01',to}).picture.expense;
  expect(expense('2026-12-19')).toBe(800000);
  expect(expense('2026-12-20')).toBe(0);
});
it('keeps the full receipt behind a commission detail and prevents duplicate claims', () => {
  const result = planReceipt({amount:1120000,picks},options);
  const r = {...salary,id:'mixed',date:'2026-12-20',amount:1120000,...result.payload};
  const rows = [advance,purchase,r];
  const net = refundLedger(rows).project(rows);
  expect(transactionsForCategory(net,'INCOME','Hoa hồng',buildFinanceContext(rows))).toMatchObject([{amount:20000,sourceReceipt:r}]);
  expect(() => validateReceiptChange(rows,[],null,r)).toThrow();
  expect(() => validateReceiptChange(rows,[],r.id,r)).not.toThrow();
  expect(() => validateReceiptChange(rows,[],purchase.id,null)).toThrow();
  expect(() => validateReceiptChange(rows,[],advance.id,null)).toThrow();
});
it('rejects a stale receipt after another device commits, even on retry', async () => {
  let revision = 1;
  const tx = {get:async () => ({data:()=>({revision})}),set:(_,data)=>{ revision=data.revision; }};
  const guard = {revision:1,ref:'r'};
  await checkReceiptRevision(tx,guard);
  await expect(checkReceiptRevision(tx,guard)).rejects.toMatchObject({code:'receipt-conflict'});
  expect(revision).toBe(2);
});

it('keeps November for comparison and prevents December receipts from consuming archived expenses', () => {
  const old = {...purchase, date:'2026-11-30'};
  const oldAdvance = {...advance, date:'2026-11-30'};
  const receipt = {...salary, id:'r', date:'2026-12-01', amount:1100000, ...planReceipt({amount:1100000,picks},options).payload};
  expect(() => validateReceiptChange([old,oldAdvance], [], null, receipt)).toThrow();
  expect(buildFinanceContext([oldAdvance]).advances()).toEqual([]);
  expect(buildSalaryPicture({transactions:[old,oldAdvance]}).expense).toBe(800000);
  expect(() => validateReceiptChange([purchase,advance], [], null, {...receipt,date:'2026-12-10'})).not.toThrow();
});
