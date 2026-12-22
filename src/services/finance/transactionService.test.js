import { expect, it, vi } from 'vitest';
import { deleteTransactionFromFirestore, saveTransactionToFirestore } from './transactionService.js';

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

it('calculates an edit from the current stored row when the editing device has an older amount', async () => {
  const original = { type: 'EXPENSE', wallet: 'Cash', date: '2026-12-01', amount: 100 };
  transaction.get.mockResolvedValue({ data: () => ({ ...original, amount: 120 }) });
  await saveTransactionToFirestore({
    getDocRef: (collection, id) => ({ collection, id }),
    payload: { ...original, amount: 130 },
    editingTransactionId: 'receipt',
    originalTransaction: original,
  });
  expect(transaction.set).toHaveBeenCalledWith(
    { collection: 'settings', id: 'general' },
    { walletBalances: { Cash: { increment: -10 } } },
    { merge: true },
  );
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
