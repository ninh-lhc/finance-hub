import { useEffect, useMemo, useRef, useState } from 'react';
import { onSnapshot, getDocs } from 'firebase/firestore';
import { getTransactionMonthCollectionNames } from '../logic/walletCategoryEntities.js';

export async function readTransactionHistory(getCollectionRef, previous, state, currentYear = new Date().getFullYear()) {
  // A missing revision, skipped write, offline result, bulk change or account switch
  // invalidates the cache. Never combine snapshots from different owners.
  const reuse = previous?.source === getCollectionRef && previous.revision != null &&
    state?.revision === previous.revision + 1 && Array.isArray(state.periods) && state.periods.length > 0;
  const prior = new Map(reuse ? previous.history.map(entry => [entry.period, entry]) : []);
  return Promise.all(getTransactionMonthCollectionNames(currentYear)
    .map((name) => ({ name, period: name.slice('transactions_'.length).replace('_', '-') }))
    .map(async ({ name, period }) => {
      if (prior.has(period) && !state.periods.includes(period)) return prior.get(period);
      const snap = await getDocs(getCollectionRef(name));
      return { period, cached: snap.metadata.fromCache, transactions: snap.docs.map((item) => ({ id: item.id, ...item.data() })) };
    }));
}

export function watchHistory(ref, source, lastComplete, publish) {
  let generation = 0;
  const fail = error => console.error('Không tải được lịch sử giao dịch', error);
  const stop = onSnapshot(ref, {includeMetadataChanges:true}, async snapshot => {
    if (snapshot.metadata.hasPendingWrites) return;
    const ticket = ++generation;
    const state = snapshot.metadata.fromCache ? null : snapshot.data();
    const previous = lastComplete.current;
    if (state?.revision != null && previous?.source === source && previous.revision === state.revision) return;
    try {
      const history = await readTransactionHistory(source, previous, state);
      if (ticket !== generation) return;
      const cached = snapshot.metadata.fromCache || history.some(entry => entry.cached);
      lastComplete.current = {source, history, revision: cached ? null : state?.revision || 0};
      publish(lastComplete.current);
    } catch (error) {
      if (ticket === generation) fail(error);
    }
  }, fail);
  return () => { generation++; stop(); };
}

export default function useTransactionHistory({
  user, getDocRef, getCollectionRef, annualRefreshTick, selectedYear, selectedMonth, transactionsReady, transactions,
}) {
  const [transactionHistory, setTransactionHistory] = useState(null);
  const lastComplete = useRef(null);
  useEffect(() => {
    if (!user) return;
    return watchHistory(getDocRef('settings', 'receiptState'), getCollectionRef, lastComplete, setTransactionHistory);
  }, [user, getCollectionRef, getDocRef, annualRefreshTick]);

  const history = useMemo(() => {
    if (transactionHistory?.source !== getCollectionRef) return null;
    if (!transactionsReady) return transactionHistory.history;
    const period = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
    return transactionHistory.history.map((entry) => entry.period === period ? { period, transactions } : entry);
  }, [transactionHistory, getCollectionRef, selectedYear, selectedMonth, transactionsReady, transactions]);
  return {transactionHistory, history};
}
