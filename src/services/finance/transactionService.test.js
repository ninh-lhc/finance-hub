import { expect, it, vi } from 'vitest';
import { buildPeriodReport } from '../../logic/periodReport.js';
import { calculateWalletBalances } from '../../logic/balanceMaintenance.js';
import { settleAdvanceToPersonal, deleteTransactionFromFirestore, saveTransactionToFirestore } from './transactionService.js';

const { transaction, runTransaction } = vi.hoisted(() => {
  const transaction = { get: vi.fn(), delete: vi.fn(), set: vi.fn(), update: vi.fn() };
  return { transaction, runTransaction: vi.fn((_db, write) => write(transaction)) };
});

vi.mock('../firebase/config.js', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  runTransaction,
  query: () => null, where: () => null,
  getDocs: async () => ({size:2,docs:['out','in'].map(id=>({ref:{collection:'month',id}}))}),
  doc: collection => ({collection,id:"newReceipt"}),
  increment: (amount) => ({ increment: amount }),
}));

it('refuses stale edits before writing any balance or transaction', async () => {
  const original = { id: 'salary', type: 'INCOME', category: 'Lương', wallet: 'Cash', date: '2026-12-01',
    amount: 10000000, salaryPeriod: '2027-01', salaryUsage: { '2026-12': 0 } };
  for (const change of [{ amount: 120 }, { salaryUsage: { '2026-12': 4000000 } }, { note: 'new' }]) {
    vi.clearAllMocks();
    transaction.get.mockResolvedValue({ data: () => ({ ...original, ...change }) });
    await expect(saveTransactionToFirestore({
      getDocRef: (collection, id) => ({ collection, id }),
      payload: { ...original, note: 'edited' }, editingTransactionId: original.id, originalTransaction: original,
    })).rejects.toMatchObject({ code: 'receipt-conflict' });
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  }
});

it('keeps a pre-reset fund link for reporting when correcting the recorded amount', async () => {
  transaction.update.mockClear();
  const original = { type: 'EXPENSE', wallet: 'Cash', date: '2026-12-01', amount: 100, goalId: 'goal', goalDelta: -100 };
  transaction.get.mockImplementation(async ({ collection }) => collection === 'goals'
    ? { exists: () => true, data: () => ({ amount: 20, balanceRevision: 'reset' }) }
    : { data: () => original });
  await saveTransactionToFirestore({
    getDocRef: (collection, id) => ({ collection, id }),
    payload: { ...original, amount: 90, goalDelta: -90 },
    editingTransactionId: 'receipt',
    originalTransaction: original,
  });
  expect(transaction.update).not.toHaveBeenCalled();
  expect(transaction.set).toHaveBeenCalledWith(
    { collection: 'transactions_2026_12', id: 'receipt' },
    expect.objectContaining({ amount: 90, goalId: 'goal', goalDelta: -90, goalBalanceRevision: '' }),
  );
});

it('writes one receipt, its matching link and one wallet increment atomically', async () => {
  transaction.set.mockClear();
  await saveTransactionToFirestore({
    getCollectionRef: name => name, getDocRef: (collection,id) => ({collection,id}),
    payload: {type:'INCOME',category:'Thu nợ/Hoàn ứng',amount:920000,date:'2027-01-02',wallet:'Cash',commissionFor:'bill',confirmedCommission:20000},
    receiptExpenseId:'bill'
  });
  expect(transaction.set).toHaveBeenCalledTimes(4);
  expect(transaction.set).toHaveBeenCalledWith({collection:'settings',id:'receiptState'},
    {revision:{increment:1},periods:['2027-01']},{merge:true});
  expect(transaction.set).toHaveBeenCalledWith({collection:'reimbursementLinks',id:'newReceipt'},{receiptKey:'newReceipt',expenseKey:'bill'});
  expect(transaction.set).toHaveBeenCalledWith({collection:'settings',id:'general'},{walletBalances:{Cash:{increment:920000}}},{merge:true});
});

it.each(['Cash','Bank'])('reverses linked fund deposits once on deleting a receipt into Cash (fund in %s)', async destinationWallet => {
  vi.clearAllMocks();
  const getDocRef = (collection,id) => ({collection,id});
  const repayment = {goalId:'goal',sourceWallet:'Cash',destinationWallet,amount:300,payDate:'2026-12-01'};
  const lock = {id:'helped_r_goal',ref:getDocRef('fundRepayments','helped_r_goal'),data:()=>repayment};
  const transfer = {fundRepaymentId:lock.id,amount:300};
  const data = {
    r:{category:'Thu nợ/Hoàn ứng',wallet:'Cash',amount:320,type:'INCOME'},
    out:{...transfer,type:'EXPENSE',wallet:'Cash'},
    in:{...transfer,type:'INCOME',wallet:'Bank',goalId:'goal',goalDelta:300},
    goal:{amount:500},helped_r_goal:repayment,state:{revision:4},
  };
  transaction.get.mockImplementation(async ref => ({ref,exists:()=>!!data[ref.id],data:()=>data[ref.id]}));
  await deleteTransactionFromFirestore({getDocRef,getCollectionRef:name=>name,collectionName:'month',
    documentId:'r',transaction:data.r,receiptGuard:{ref:getDocRef('settings','state'),revision:4,locks:[lock]}});
  expect(transaction.delete).toHaveBeenCalledWith(lock.ref);
  expect(transaction.update).toHaveBeenCalledTimes(1);
  expect(transaction.update).toHaveBeenCalledWith(getDocRef('goals','goal'),{amount:{increment:-300}});
  const walletBalances = destinationWallet === 'Cash'
    ? {Cash:{increment:-320}} : {Cash:{increment:-20},Bank:{increment:-300}};
  expect(transaction.set).toHaveBeenCalledWith(getDocRef('settings','general'),{walletBalances},{merge:true});
});

it('protects November 2026 against creates, backdating, moving out and deleting', async () => {
  vi.clearAllMocks();
  const archived = {date:'2026-11-30',type:'EXPENSE',amount:100};
  const current = {...archived,date:'2026-12-01'};
  for (const [payload,originalTransaction] of [[archived,null],[archived,current],[current,archived]]) {
    await expect(saveTransactionToFirestore({payload,originalTransaction})).rejects.toMatchObject({code:'archive'});
  }
  await expect(deleteTransactionFromFirestore({getDocRef:vi.fn(),collectionName:'transactions_2026_11',transaction:archived})).rejects.toMatchObject({code:'archive'});
  expect(runTransaction).not.toHaveBeenCalled();
});

it('updates the receipt split across months without depositing its cash twice', async () => {
  transaction.set.mockClear();
  const original = {type:'EXPENSE',wallet:'Bank',date:'2026-12-01',amount:900};
  transaction.get.mockResolvedValue({data:()=>original});
  const data = {refundPrincipal:920,refundExtra:0};
  await saveTransactionToFirestore({
    getDocRef:(collection,id)=>({collection,id}), payload:{...original,amount:920},
    editingTransactionId:'a',originalTransaction:original,
    receiptGuard:{ref:'state',revision:0,patches:[{date:'2027-01-04',id:'r',data}]},
  });
  expect(transaction.update).toHaveBeenCalledWith({collection:'transactions_2027_01',id:'r'},data);
  expect(transaction.set).toHaveBeenCalledWith('state',{revision:1,periods:['2026-12','2027-01']});
  expect(transaction.set.mock.calls.filter(([ref])=>ref.id==='general').map(call=>call[1]))
    .toEqual([{walletBalances:{Bank:{increment:-20}}}]);
});

function settlementFixture(received = 0) {
  vi.clearAllMocks();
  const stored = {
    date: '2026-12-19', type: 'EXPENSE', category: 'Chi hộ', wallet: 'Bank', linkedWallet: 'Cash',
    amount: 1000000, note: 'Thiết bị', goalId: 'g', goalDelta: -1000000, goalBalanceRevision: 'r',
  };
  const original = { ...stored, id: 'advance' };
  const rows = [original];
  if (received) rows.push({
    id: 'receipt', date: '2027-01-02', type: 'INCOME', category: 'Thu nợ/Hoàn ứng', wallet: 'Bank',
    amount: received, receiptParts: [{ id: original.id, advance: true, amount: received }],
  });
  transaction.get.mockImplementation(async ref => ({ data: () => ref.id === original.id ? stored : { revision: 4 } }));
  return {
    getDocRef: (collection, id) => ({ collection, id }), getCollectionRef: name => name,
    transactionHistory: { revision: 4, history: [{ transactions: rows }] }, links: [],
    item: { transaction: original, remaining: original.amount - received }, category: 'Gia dụng',
  };
}

it('reclassifies the original unpaid advance without a second debit', async () => {
  await settleAdvanceToPersonal(settlementFixture());
  expect(transaction.update).toHaveBeenCalledExactlyOnceWith(
    { collection: 'transactions_2026_12', id: 'advance' }, { category: 'Gia dụng' });
  expect(transaction.set).toHaveBeenCalledExactlyOnceWith(
    { collection: 'settings', id: 'receiptState' }, { revision: 5, periods: ['2026-12'] });
});

it('keeps a later receipt attached and splits only the unpaid amount without changing wallets or fund totals', async () => {
  const input = settlementFixture(700000);
  await settleAdvanceToPersonal(input);
  const rows = input.transactionHistory.history[0].transactions;
  const after = [{ ...rows[0], ...transaction.update.mock.calls[0][1] }, rows[1],
    { ...transaction.set.mock.calls[1][1], id: 'personal' }];
  expect(transaction.update).toHaveBeenCalledTimes(1);
  expect(transaction.set).toHaveBeenCalledTimes(2);
  expect(after[2]).toMatchObject({ category: 'Gia dụng', amount: 300000, goalDelta: -300000, goalBalanceRevision: 'r' });
  expect(after[0].goalDelta + after[2].goalDelta).toBe(-1000000);
  expect(calculateWalletBalances({ transactions: after })).toEqual(calculateWalletBalances({ transactions: rows }));
  const report = buildPeriodReport({ transactions: after, from: '2026-12-01', to: '2027-01-31' });
  expect(report.picture).toMatchObject({ income: 0, expense: 300000, matched: 700000, outstandingAdvances: 0, unmatchedReimbursement: 0 });
});

it('rejects outdated, already paid and non-personal conversions', async () => {
  const input = settlementFixture(700000);
  for (const changes of [
    { category: 'Trả tiền thu hộ' }, { category: 'Chi hộ' },
    { item: { ...input.item, remaining: 1000000 } },
    { transactionHistory: { ...input.transactionHistory, revision: 3 } },
  ]) {
    await expect(settleAdvanceToPersonal({ ...input, ...changes })).rejects.toMatchObject({ code: 'receipt-conflict' });
  }
  await expect(settleAdvanceToPersonal(settlementFixture(1000000))).rejects.toMatchObject({ code: 'receipt-conflict' });
  expect(transaction.set).not.toHaveBeenCalled();
  expect(transaction.update).not.toHaveBeenCalled();
});
