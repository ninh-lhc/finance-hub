import { useEffect, useMemo, useState } from 'react';
import { getDoc, getDocs } from 'firebase/firestore';
import { getTransactionMonthCollectionNames } from '../logic/walletCategoryEntities.js';

export async function readTransactionHistory(getCollectionRef, throughMonth) {
  return Promise.all(getTransactionMonthCollectionNames(new Date().getFullYear())
    .map((name) => ({ name, period: name.slice('transactions_'.length).replace('_', '-') }))
    .filter(({ period }) => !throughMonth || period <= throughMonth)
    .map(async ({ name, period }) => {
      const snap = await getDocs(getCollectionRef(name));
      return { period, cached: snap.metadata.fromCache, transactions: snap.docs.map((item) => ({ id: item.id, ...item.data() })) };
    }));
}

export default function useTransactionHistory({
  user, getDocRef, getCollectionRef, annualRefreshTick, selectedYear, selectedMonth, transactionsReady, transactions,
}) {
  const [transactionHistory, setTransactionHistory] = useState(null);
  useEffect(() => {
    if (!user) return;
    let active = true;
    getDoc(getDocRef('settings', 'receiptState')).then(async snapshot => {
      const history = await readTransactionHistory(getCollectionRef);
      const cached = snapshot.metadata.fromCache || history.some(entry => entry.cached);
      const revision = cached ? null : snapshot.data()?.revision || 0;
      if (active) setTransactionHistory({ source: getCollectionRef, history, revision });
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
