import {describe, it, expect} from 'vitest';
import {deriveFinanceLogic} from './deriveFinance.js';
import {closingBalances} from './walletHistory.js';
import {buildFinanceContext} from './salaryPicture.js';
import {omitImportedDuplicates, parseFinanceCsv, serializeFinanceCsv} from './financeCsv.js';
import {validateImportedReceipts} from './receiptGuard.js';

const advance = {id:'a',type:'EXPENSE',category:'Chi hộ',wallet:'Bank',amount:900000,date:'2026-12-03'};
const receipt = {id:'r',type:'INCOME',category:'Thu nợ/Hoàn ứng',wallet:'Cash',amount:900000,date:'2026-12-06',
  receiptParts:[{id:'a',amount:900000,advance:true}],refundExtra:0};
const csv = (...transactions) => parseFinanceCsv(serializeFinanceCsv({transactions})).rows;

describe('wallet and receipt boundaries', () => {
  it('uses only positive balances for proportions, retaining the net balance', () => {
    const walletBalances = {Cash:9819266,Bank:-5130521,Fund:20250514};
    const view = deriveFinanceLogic({walletBalances,wallets:Object.keys(walletBalances),goals:[],transactions:[],annualTransactions:[],
      selectedYear:2026,selectedMonth:11,annualSelectedMonth:'ALL'});
    expect(view.globalBal).toBe(24939259);
    expect(view.negativeWallets[0].value).toBe(-5130521);
    expect(view.walletChart.map(w=>Math.round(w.value/view.positiveTotal*100))).toEqual([33,67]);
  });
  it('reverses later gross payments and linked goal transfers without changing source data', () => {
    const goals = [{id:'f',amount:1300,wallet:'Fund'}];
    const opts = {goals,period:'2026-11',walletBalances:{Cash:900000,Bank:99800,Fund:1200},
      history:[{period:'2026-12',transactions:[advance,receipt,
        {wallet:'Bank',type:'EXPENSE',amount:200},
        {wallet:'Fund',type:'INCOME',amount:200,goalId:'f',goalDelta:200}]}],
      repayments:[{goalId:'f',payDate:'2026-12-04',sourceWallet:'Fund',destinationWallet:'Fund',amount:100}]};
    expect(closingBalances(opts)).toMatchObject({walletBalances:{Cash:0,Bank:1000000,Fund:1000},goals:[{amount:1000}]});
    expect(goals[0].amount).toBe(1300);
    expect(opts.walletBalances.Cash).toBe(900000);
  });
  it('keeps old advances visible in the old period only', () => {
    const old = {...advance,id:'oct',date:'2026-10-30'};
    const ledger = buildFinanceContext([old,advance]);
    expect(ledger.outstandingAt('2026-10-31')).toBe(900000);
    expect(ledger.outstandingAt('2026-12-31')).toBe(900000);
    expect(ledger.advances().map(x=>x.transaction.id)).toEqual(['a']);
  });
  it('skips a second ID for the same payment, but keeps distinct purchases', () => {
    const other = {...receipt,id:'other',receiptParts:[{id:'b',amount:900000,advance:true}]};
    const result = omitImportedDuplicates(csv({...receipt,id:'copy'},other),[advance,receipt]);
    expect(result.rows.map(row=>row.id)).toEqual(['other']);
    expect(result.skipped).toBe(1);
    expect(omitImportedDuplicates(csv(receipt,{...receipt,id:'copy'})).skipped).toBe(1);
  });
  it('checks all receipts before import, even across months and multiple IDs', () => {
    const later = {...receipt,id:'other',date:'2027-01-01'};
    expect(()=>validateImportedReceipts([advance,receipt],csv(later),[])).toThrow();
    expect(()=>validateImportedReceipts([],csv(later,advance,receipt),[])).toThrow();
    expect(()=>validateImportedReceipts([],csv(receipt,advance),[])).not.toThrow();
    expect(()=>validateImportedReceipts([],csv(receipt),[])).toThrow();
  });
});
