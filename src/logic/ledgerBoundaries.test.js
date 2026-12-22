import { refundLedger } from './personalRefunds.js';
import {describe, it, expect} from 'vitest';
import {deriveFinanceLogic} from './deriveFinance.js';
import {closingBalances} from './walletHistory.js';
import {DEFAULT_JAR_SETTINGS,buildJarHistory} from './sixJars.js';
import {buildFinanceContext,buildSalaryPicture} from './salaryPicture.js';
import {sumImportImpact,omitImportedDuplicates, parseFinanceCsv, serializeFinanceCsv} from './financeCsv.js';
import {validateReceiptChange,validateImportedReceipts} from './receiptGuard.js';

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
    expect(result.uncertain).toBe(1);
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

it('round-trips two equal instalments while skipping a renamed copy of the first', () => {
  const first = {...receipt,amount:450000,createdAt:'2026-12-06T08:00:00Z',
    receiptParts:[{id:'a',amount:450000,advance:true}]};
  const second = {...first,id:'r2',createdAt:'2026-12-06T15:00:00Z'};
  const {rows,skipped} = omitImportedDuplicates(csv(advance,first,second,{...first,id:'copy'}));
  expect(skipped).toBe(1);
  expect(rows).toHaveLength(3);
  expect(() => validateImportedReceipts([],rows,[])).not.toThrow();
  expect(buildFinanceContext(rows.map(row=>({...row.data,id:row.id}))).outstandingAt()).toBe(0);
});
it('does not rewrite archived expenses or income in the reporting projection', () => {
  const expense = {...advance,date:'2026-11-01',category:'Mua sắm'};
  const refund = {...receipt,category:'Hoàn chi cá nhân',date:'2026-11-15',
    receiptParts:[{id:'a',advance:false,amount:900000}]};
  const rows = [expense,refund];
  expect(refundLedger(rows).project(rows)).toEqual(rows);
});
it('isolates manual changes only when the wallet has a recorded starting balance', () => {
  const result = closingBalances({period:'2026-11',walletBalances:{Bank:130,Cash:50},goals:[],
    history:[{period:'2026-11',transactions:[{type:'INCOME',wallet:'Bank',category:'Số dư đầu kỳ',amount:100}]},
      {period:'2026-12',transactions:[{type:'INCOME',wallet:'Bank',amount:20}]}]});
  expect(result.walletBalances).toEqual({Bank:100,Cash:50});
  expect(result.differences).toEqual([{wallet:'Bank',difference:10,hasOpening:true},{wallet:'Cash',difference:50,hasOpening:false}]);
});

it.each([true,false])('recalculates the excess after an expense edit, advance=%s', isAdvance=>{
  const expense = {...advance,category:isAdvance?'Chi hộ':'Ăn uống'};
  const paid = {...receipt,amount:920000,refundExtra:20000,category:isAdvance?receipt.category:'Hoàn chi cá nhân',
    receiptParts:[{id:'a',advance:isAdvance,amount:900000}]};
  for (const amount of [850000,920000,950000]) {
    const next = {...expense,amount};
    const change = validateReceiptChange([expense,paid],[],'a',next);
    expect(change.remaining).toBe(Math.max(0,amount-920000));
    const updated = {...paid,...change.patches[0].data};
    expect(updated.refundExtra).toBe(Math.max(0,920000-amount));
    expect(updated.receiptParts[0].amount+updated.refundExtra).toBe(920000);
    expect(()=>validateImportedReceipts([],csv(next,updated),[])).not.toThrow();
  }
});

it('round trips manual receipts, fund metadata, reports, wallet impacts and six jars',()=>{
  const links = [{receiptKey:'r',expenseKey:'a'},{receiptKey:'s',expenseKey:'b'}];
  const manual = {...receipt,receiptParts:undefined,refundExtra:undefined,amount:920000};
  const transactions = [advance,{...advance,id:'b'},manual,{...manual,id:'s'},
    {...advance,id:'food',category:'Ăn uống',amount:100000},
    {...advance,id:'salary',category:'Lương',type:'INCOME',amount:9000000}];
  const goals = [{id:'fund',name:'Quỹ',wallet:'Bank',amount:2000000,target:3000000,isEmergencyFund:true,balanceRevision:'v1'}];
  const repayments = [{id:'pay',goalId:'fund',kind:'borrow',amount:100000,debtYear:2026,debtMonth:11,payDate:'2026-12-10',goalBalanceRevision:'v1'}];
  const file = parseFinanceCsv(serializeFinanceCsv({transactions,goals,repayments,reimbursementLinks:links}));
  expect(file.errors).toEqual([]);
  const {rows} = omitImportedDuplicates(file.rows);
  expect(rows).toHaveLength(6);
  expect(file.ledgerRepayments[0]).toMatchObject(repayments[0]);
  validateImportedReceipts([],rows,file.reimbursementLinks);
  const restored = rows.map(({id,data})=>({id,...data}));
  expect(omitImportedDuplicates(rows,restored,file.reimbursementLinks).rows).toHaveLength(0);
  function picture(list,funds,records,targets) {
    const balances = sumImportImpact(list.map(data=>({data})));
    const context = buildFinanceContext(list,funds,targets);
    const report = buildSalaryPicture({transactions:refundLedger(list).project(list),goals:funds,context});
    const plan = buildJarHistory({history:[{period:'2026-12',transactions:list}],transactions:list,year:2026,month:11,
      settings:DEFAULT_JAR_SETTINGS,goals:funds,repayments:records,wallets:Object.keys(balances),
      walletTotal:balances.Bank+balances.Cash,locked:funds[0].amount});
    expect(plan.jars).toHaveLength(6);
    expect(plan.ready).toBe(true);
    return {balances,report,jars:plan.jars.map(jar=>jar.remaining)};
  }
  const result = picture(restored,file.ledgerGoals,file.ledgerRepayments,file.reimbursementLinks);
  expect(result.balances).toEqual({Bank:7100000,Cash:1840000});
  expect(result.report).toMatchObject({matched:1800000,commission:0,unmatchedReimbursement:40000,outstandingAdvances:0});
  expect(result).toEqual(picture(transactions,goals,repayments,links));
});

it('leaves manual overpayment pending and separates it from confirmed commission',()=>{
  const links = [{receiptKey:'r',expenseKey:'a'}];
  const manual = {...receipt,amount:920000,receiptParts:[],refundPrincipal:0,refundExtra:0};
  const next = {...advance,amount:910000};
  expect(validateReceiptChange([advance,manual],links,'a',next)).toMatchObject({
    oldExtra:20000,extra:10000,patches:[],remaining:0,
  });
  const confirmed = {...manual,commissionFor:'a',confirmedCommission:20000};
  expect(validateReceiptChange([advance,confirmed],links,'a',next).patches[0].data).toEqual({confirmedCommission:10000});
});

it('preserves the unrelated personal part of a mixed payment',()=>{
  const purchase = {...advance,id:'p',amount:50000,category:'Ăn uống'};
  const part = {id:'p',advance:false,amount:50000};
  const mixed = {...receipt,amount:970000,receiptParts:[...receipt.receiptParts,part],refundExtra:20000};
  const change = validateReceiptChange([purchase,advance,mixed],[],'a',{...advance,amount:920000});
  expect(change.patches[0].data).toEqual({receiptParts:[{id:'a',advance:true,amount:920000},part],refundExtra:0});
  expect(()=>validateReceiptChange([{...purchase,amount:100000},advance,{...mixed,amount:950000,refundExtra:0}],[],
    'a',{...advance,amount:890000})).toThrow(/phân bổ/);
});
