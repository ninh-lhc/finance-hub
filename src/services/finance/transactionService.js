import { buildFinanceContext, isSalaryExpense, PASS_THROUGH_EXPENSE } from '../../logic/salaryPicture.js';
import { requireWritable, usesCurrentRules } from '../../logic/ledgerPeriod.js';
import { checkReceiptRevision, conflict } from '../../logic/receiptGuard.js';
import { doc, runTransaction, increment, query, where, getDocs } from 'firebase/firestore';
import { db } from '../firebase/config.js';
import {
  combineBalanceImpacts,
  getTransactionBalanceImpact,
  getTransactionDeleteBalanceImpact,
  getTransactionUpdateBalanceImpact,
  getTransferBalanceImpact,
} from '../../logic/transactionBalance.js';
import { netGoalDeltas, readGoalBalanceLink } from '../../logic/goalMovement.js';

// Compare the persisted fields, including nested receipt parts and salary allocations.
// Id and display-only properties are added by the UI, not by Firestore.
function sameValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
}

function requireCurrentTransaction(original, stored) {
  const keys = new Set([...Object.keys(stored), ...Object.keys(original || {})]);
  for (const key of keys) {
    if (key === 'id' || key === 'sourceReceipt') continue;
    if (!sameValue(original?.[key], stored[key])) {
      throw conflict('Giao dịch đã thay đổi. Hãy mở lại giao dịch để xem dữ liệu mới nhất.');
    }
  }
}

// Publish the affected months in the same atomic write as the wallet changes.
async function markHistoryChange(tx, getDocRef, guard, rows) {
  const periods = [...new Set(rows.map(row => row.date?.slice(0,7)).filter(Boolean))];
  if (guard) return checkReceiptRevision(tx, guard, periods);
  tx.set(getDocRef('settings', 'receiptState'), {revision:increment(1), periods}, {merge:true});
}

function applyWalletBalanceIncrements(batch, settingsRef, impacts) {
  const wbUpdates = {};
  for (const [w, delta] of impacts) {
    if (delta !== 0) wbUpdates[w] = increment(delta);
  }
  if (Object.keys(wbUpdates).length > 0) {
    batch.set(settingsRef, { walletBalances: wbUpdates }, { merge: true });
  }
}

function withoutGoalFormFields(payload) {
  const stored = { ...payload };
  delete stored.fromGoalId;
  delete stored.toGoalId;
  return stored;
}

async function readLinkedGoals(transaction, getDocRef, rows) {
  const ids = [...new Set(rows.map((row) => row.goalId).filter(Boolean))];
  const snapshots = await Promise.all(ids.map((id) => transaction.get(getDocRef('goals', id))));
  return new Map(ids.flatMap((id, index) => snapshots[index].exists() ? [[id, snapshots[index].data()]] : []));
}

function stampGoalRevision(row, goals) {
  return { ...row, goalBalanceRevision: goals.get(row.goalId)?.balanceRevision || '' };
}

function applyGoalDeltas(batch, getDocRef, previousRows, nextRows, goals) {
  const previous = previousRows.map((row) => readGoalBalanceLink(row, goals.get(row.goalId)));
  for (const row of nextRows) {
    if (row.goalId && !goals.has(row.goalId)) throw new Error('Linked goal no longer exists');
  }
  const next = nextRows.map((row) => readGoalBalanceLink(row, goals.get(row.goalId)));
  for (const { goalId, delta } of netGoalDeltas(previous, next)) {
    if (!goals.has(goalId)) continue;
    if (nextRows.some((row) => row.goalId === goalId && row.goalDelta < 0)
      && Number(goals.get(goalId).amount || 0) + delta < 0) {
      throw new Error('Insufficient goal balance');
    }
    batch.update(getDocRef('goals', goalId), { amount: increment(delta) });
  }
}

export async function saveTransactionToFirestore({
  getCollectionRef,
  getDocRef,
  payload,
  receiptExpenseId,
  receiptGuard,
  editingTransactionId,
  originalTransaction,
  isTransferCreate,
  transferFromWallet,
  transferToWallet,
  transferNote,
  transferGoalOut,
  transferGoalIn,
}) {
  requireWritable(payload.date, originalTransaction?.date);
  const [y, m] = payload.date.split('-');
  const actualCol = `transactions_${y}_${m}`;
  const settingsRef = getDocRef('settings', 'general');
  if (isTransferCreate) {
    const outLink = transferGoalOut || { goalId: '', goalDelta: 0 };
    const inLink = transferGoalIn || { goalId: '', goalDelta: 0 };
    const stored = withoutGoalFormFields(payload);

    const txOutRef = doc(getCollectionRef(actualCol));
    const txInRef = doc(getCollectionRef(actualCol));
    const transferId = txOutRef.id;
    const createdAt = new Date().toISOString();
    const outgoing = {
      ...stored,
      type: 'EXPENSE',
      category: 'Chuyển khoản đi',
      note: `Chuyển tới ${transferToWallet}: ${transferNote || ''}`,
      createdAt,
      transferId,
      goalId: outLink.goalId,
      goalDelta: outLink.goalDelta,
    };

    const incoming = {
      ...stored,
      type: 'INCOME',
      wallet: transferToWallet,
      category: 'Chuyển khoản đến',
      note: `Nhận từ ${transferFromWallet}: ${transferNote || ''}`,
      createdAt,
      transferId,
      goalId: inLink.goalId,
      goalDelta: inLink.goalDelta,
    };

    const impacts = getTransferBalanceImpact({
      fromWallet: transferFromWallet,
      toWallet: transferToWallet,
      amount: payload.amount,
    });
    await runTransaction(db, async (transaction) => {
      const goals = await readLinkedGoals(transaction, getDocRef, [outgoing, incoming]);
      await markHistoryChange(transaction, getDocRef, null, [outgoing]);
      transaction.set(txOutRef, stampGoalRevision(outgoing, goals));
      transaction.set(txInRef, stampGoalRevision(incoming, goals));
      applyWalletBalanceIncrements(transaction, settingsRef, impacts);
      applyGoalDeltas(transaction, getDocRef, [], [stampGoalRevision(outgoing, goals), stampGoalRevision(incoming, goals)], goals);
    });
    return;
  }

  const destinationRef = editingTransactionId
    ? getDocRef(actualCol, editingTransactionId)
    : doc(getCollectionRef(actualCol));
  const previousCollection = originalTransaction?.date
    ? `transactions_${originalTransaction.date.slice(0, 7).replace('-', '_')}`
    : actualCol;
  const originalRef = editingTransactionId ? getDocRef(previousCollection, editingTransactionId) : null;
  const createdAt = new Date().toISOString();
  await runTransaction(db, async (transaction) => {
    const previous = originalRef ? (await transaction.get(originalRef)).data() : null;
    if (originalRef && !previous) throw conflict('Giao dịch đã được chuyển hoặc xóa. Hãy mở lại danh sách.');
    if (originalRef) requireCurrentTransaction(originalTransaction, previous);
    const goals = await readLinkedGoals(transaction, getDocRef, previous ? [previous, payload] : [payload]);
    const next = stampGoalRevision({ ...previous, ...payload, createdAt: previous?.createdAt || createdAt }, goals);
    if (next.goalId && previous?.goalId === next.goalId) {
      next.goalBalanceRevision = previous.goalBalanceRevision || '';
    }
    const patches = receiptGuard?.patches || [];
    await markHistoryChange(transaction, getDocRef, receiptGuard, [previous || next, next, ...patches]);
    for (const patch of patches) {
      transaction.update(getDocRef('transactions_' + patch.date.slice(0,7).replace('-', '_'), patch.id), patch.data);
    }
    if (originalRef && previousCollection !== actualCol) transaction.delete(originalRef);
    transaction.set(destinationRef, next);
    if (receiptExpenseId) {
      transaction.set(getDocRef('reimbursementLinks', destinationRef.id), {
        receiptKey: destinationRef.id, expenseKey: receiptExpenseId,
      });
    } else if (previous?.category === 'Thu nợ/Hoàn ứng') {
      transaction.delete(getDocRef('reimbursementLinks', destinationRef.id));
    }
    const impacts = previous
      ? getTransactionUpdateBalanceImpact({ previousTransaction: previous, nextTransaction: next })
      : getTransactionBalanceImpact(next);
    applyWalletBalanceIncrements(transaction, settingsRef, impacts);
    applyGoalDeltas(transaction, getDocRef, previous ? [previous] : [], [next], goals);
  });
  return destinationRef.id;
}

export async function deleteTransactionFromFirestore({
  getCollectionRef,
  getDocRef,
  collectionName,
  documentId,
  receiptGuard,
  transaction,
}) {
  const settingsRef = getDocRef('settings', 'general');
  requireWritable(transaction.date, collectionName.replace('transactions_', '').replace('_', '-'));
  const refs = transaction.transferId
    ? (await getDocs(query(getCollectionRef(collectionName), where('transferId', '==', transaction.transferId)))).docs.map((item) => item.ref)
    : [getDocRef(collectionName, documentId)];
  const locks = receiptGuard?.locks || [];
  for (const lock of locks) {
    const { sourceWallet, destinationWallet, payDate } = lock.data();
    requireWritable(payDate);
    if (sourceWallet === destinationWallet) continue;
    const collection = getCollectionRef('transactions_' + payDate.slice(0,7).replace('-', '_'));
    const pair = await getDocs(query(collection, where('transferId', '==', lock.id)));
    if (pair.size !== 2) throw conflict('Không tìm đủ hai giao dịch chuyển quỹ. Vui lòng kiểm tra sổ.');
    refs.push(...pair.docs.map(row => row.ref));
  }
  await runTransaction(db, async (batch) => {
    const snapshots = (await Promise.all(refs.map((ref) => batch.get(ref)))).filter((snapshot) => snapshot.exists());
    const rows = snapshots.map((snapshot) => snapshot.data());
    requireWritable(...rows.map(row => row.date));
    if (snapshots.length !== refs.length) throw conflict();
    const goalRows = [...rows];
    for (const lock of locks) {
      const saved = (await batch.get(lock.ref)).data();
      if (!saved || saved.amount !== lock.data().amount || saved.goalId !== lock.data().goalId) throw conflict();
      if (saved.sourceWallet === saved.destinationWallet) {
        goalRows.push({goalId:saved.goalId, goalDelta:saved.amount, goalBalanceRevision:saved.goalBalanceRevision || ''});
      } else {
        const pair = rows.filter(row => row.fundRepaymentId === lock.id && row.amount === saved.amount);
        if (!pair.some(row => row.type === 'INCOME' && row.goalId === saved.goalId && row.goalDelta === saved.amount) ||
            !pair.some(row => row.type === 'EXPENSE')) throw conflict();
      }
    }
    const goals = await readLinkedGoals(batch, getDocRef, goalRows);
    for (const [goalId, goal] of goals) {
      const reversal = goalRows.reduce((sum,row) => row.goalId === goalId
        ? sum + (readGoalBalanceLink(row,goal).goalDelta || 0) : sum, 0);
      if (reversal > goal.amount) throw conflict('Quỹ không còn đủ tiền để hoàn tác.');
    }
    await markHistoryChange(batch, getDocRef, receiptGuard, rows);
    for (const lock of locks) batch.delete(lock.ref);
    for (const snapshot of snapshots) batch.delete(snapshot.ref);
    if (rows.some(row => row.category === 'Thu nợ/Hoàn ứng')) batch.delete(getDocRef('reimbursementLinks', documentId));
    const repaymentId = rows.find((row) => row.fundRepaymentId)?.fundRepaymentId;
    if (repaymentId && !locks.length) {
      batch.delete(getDocRef('fundRepayments', repaymentId));
      batch.set(getDocRef('fundRepayments', 'borrow_state'), {
        latestPayment: doc(getCollectionRef('fundRepayments')).id,
      });
    }

    applyWalletBalanceIncrements(batch, settingsRef, combineBalanceImpacts(...rows.map(getTransactionDeleteBalanceImpact)));
    applyGoalDeltas(batch, getDocRef, goalRows, [], goals);
  });
  return { kind: transaction.transferId ? 'transfer_pair' : 'single' };
}

// Reclassify the original debit. Receipts keep pointing to the original ID.
// Both parts together retain exactly the original wallet and goal movements.
export async function settleAdvanceToPersonal({
  getCollectionRef, getDocRef, transactionHistory, links, item, category,
}) {
  const original = item.transaction;
  requireWritable(original.date);
  if (!category || !isSalaryExpense({ type: 'EXPENSE', category }) ||
      !original.id || !usesCurrentRules(original.date) || transactionHistory?.revision == null) throw conflict();
  const rows = transactionHistory.history.flatMap(entry => entry.transactions);
  const advance = buildFinanceContext(rows, [], links).advances().find(a => a.transaction.id === original.id);
  if (!advance || advance.remaining !== item.remaining || !Number.isSafeInteger(item.remaining) ||
      item.remaining <= 0 || advance.transaction.amount !== original.amount) {
    throw conflict('Khoản chi hộ đã thay đổi hoặc có lần nhận sau kỳ này. Vui lòng kiểm tra lại.');
  }
  const period = original.date.slice(0, 7);
  const collection = 'transactions_' + period.replace('-', '_');
  const ref = getDocRef(collection, original.id);
  const personalRef = advance.received ? doc(getCollectionRef(collection)) : null;
  const guard = { ref: getDocRef('settings', 'receiptState'), revision: transactionHistory.revision };
  await runTransaction(db, async tx => {
    const stored = (await tx.get(ref)).data();
    if (!stored || stored.type !== 'EXPENSE' || stored.category !== PASS_THROUGH_EXPENSE || stored.transferId ||
        ['date', 'amount', 'wallet', 'linkedWallet', 'note', 'goalId', 'goalDelta'].some(key => stored[key] !== original[key])) throw conflict();
    await checkReceiptRevision(tx, guard, [period]);
    if (!personalRef) {
      tx.update(ref, { category });
      return;
    }
    const delta = Number(stored.goalDelta || 0);
    if (delta && delta !== -Number(stored.amount)) throw conflict('Cần kiểm tra khoản trừ quỹ trước khi tách chi hộ.');
    tx.update(ref, { amount: advance.received, goalDelta: delta ? -advance.received : 0 });
    const personal = {
      ...stored, category, amount: item.remaining, goalDelta: delta ? -item.remaining : 0,
      note: [stored.note, 'Phần tự chi'].filter(Boolean).join(' · '),
    };
    delete personal.id;
    tx.set(personalRef, personal);
  });
}
