import { it, expect } from 'vitest';
import { PERSONAL_REFUND, refundLedger, refundSplit } from './personalRefunds.js';
import { buildSalaryPicture } from './salaryPicture.js';
import { buildJarHistory, DEFAULT_JAR_SETTINGS as settings } from './sixJars.js';
import { calculateWalletBalances } from './balanceMaintenance.js';

const salary = {id:'salary', type:'INCOME', amount:5000000, wallet:'Bank', category:'Lương', date:'2026-12-02'};
const purchase = {id:'buy', type:'EXPENSE', amount:800000, wallet:'Bank', category:'Mua sắm', date:'2026-12-10'};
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
  expect(jan).toMatchObject({ready:false,available:5400000,flow:{opening:4200000,refunds:800000,receipts:[{amount:400000}]}});
});
it('handles partial payments, excess, edits and deletion without phantom debt', () => {
  const rows=[salary,purchase,receive(300000),receive(550000,500000,'2026-12-25','final')];
  expect(refundLedger(rows).purchases.get('buy').remaining).toBe(0);
  expect(refundLedger(rows,'final').purchases.get('buy').remaining).toBe(500000);
  expect(plan(rows,5050000)).toMatchObject({pool:5050000,spent:0,flow:{otherPaid:0,receipts:[{amount:50000}]}});
  expect(plan(rows.slice(0,2),4200000).spent).toBe(800000);
  expect(refundLedger([{...purchase,category:'Chi hộ'},salary]).purchases.size).toBe(0);
});
