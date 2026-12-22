import { useEffect, useMemo, useRef, useState } from 'react';
import { getDoc, getDocs } from 'firebase/firestore';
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

export default function useTransactionHistory({
  user, getDocRef, getCollectionRef, annualRefreshTick, selectedYear, selectedMonth, transactionsReady, transactions,
}) {
  const [transactionHistory, setTransactionHistory] = useState(null);
  const lastComplete = useRef(null);
  useEffect(() => {
    if (!user) return;
    let active = true;
    getDoc(getDocRef('settings', 'receiptState')).then(async snapshot => {
      if (!active) return;
      const history = await readTransactionHistory(getCollectionRef, lastComplete.current,
        snapshot.metadata.fromCache ? null : snapshot.data());
      const cached = snapshot.metadata.fromCache || history.some(entry => entry.cached);
      const revision = cached ? null : snapshot.data()?.revision || 0;
      if (active) {
        lastComplete.current = { source: getCollectionRef, history, revision };
        setTransactionHistory(lastComplete.current);
      }
    }).catch((error) => console.error('Không tải được lịch sử giao dịch', error));
    return () => { active = false; };
  }, [user, getCollectionRef, getDocRef, annualRefreshTick]);

  const history = useMemo(() => {
    if (transactionHistory?.source !== getCollectionRef) return null;
    if (!transactionsReady) return transactionHistory.history;
    const period = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
    return transactionHistory.history.map((entry) => entry.period === period ? { period, transactions } : entry);
  }, [transactionHistory, getCollectionRef, selectedYear, selectedMonth, transactionsReady, transactions]);
  return {transactionHistory, history};
}
