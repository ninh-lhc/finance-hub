import { useEffect, useMemo, useState } from 'react';
import { getDocs } from 'firebase/firestore';

const months = year => Array.from({length:12}, (_,i) => year + '-' + String(i+1).padStart(2,'0'));

// Reuse the history already loaded for the jars. Fetch only missing months when
// the user navigates beyond that window.
export default function useAnnualTransactions({
  user, history, activeTab, selectedYear, selectedMonth = 0, annualRefreshTick, getCollectionRef,
}) {
  const [extra,setExtra] = useState(null);
  const year = useMemo(() => months(selectedYear), [selectedYear]);
  const previous = useMemo(() => months(selectedYear-1), [selectedYear]);
  const chartBoundary = useMemo(() => activeTab === 'dashboard'
    ? previous.slice(7 + selectedMonth) : [], [previous, selectedMonth, activeTab]);
  const loaded = useMemo(() => new Map(history?.map(m => [m.period,m.transactions])), [history]);
  const missing = useMemo(() => {
    if (!history) return '';
    const required = new Set([...year, ...chartBoundary]);
    if (selectedMonth === 0) required.add(previous[11]);
    if (activeTab === 'annual') previous.forEach(key => required.add(key));
    if (activeTab === 'report') required.add(previous[selectedMonth]);
    return [...required].filter(key => !loaded.has(key)).join(',');
  }, [history, year, previous, selectedMonth, activeTab, loaded, chartBoundary]);
  useEffect(() => {
    if (!user || !missing) return;
    let active = true;
    Promise.all(missing.split(',').map(async period => {
      const snap = await getDocs(getCollectionRef('transactions_' + period.replace('-', '_')));
      return [period,snap.docs.map(row => ({id:row.id,...row.data()}))];
    })).then(entries => {
      if (active) setExtra({source:getCollectionRef,missing,annualRefreshTick,rows:new Map(entries)});
    }).catch(error => console.error('Không tải được kỳ so sánh',error));
    return () => { active = false; };
  }, [user,missing,annualRefreshTick,getCollectionRef]);
  return useMemo(() => {
    const supplement = extra?.source === getCollectionRef && extra.missing === missing &&
      extra.annualRefreshTick === annualRefreshTick ? extra.rows : null;
    const get = period => loaded.get(period) ?? supplement?.get(period) ?? [];
    const ready = Boolean(history && (!missing || supplement));
    return {
      annualTransactions:year.flatMap(get),
      chartBoundaryTransactions:chartBoundary.flatMap(get),
      previousBoundaryTransactions:selectedMonth === 0 ? get(previous[11]) : [],
      previousYearTransactions:activeTab === 'annual' ? previous.flatMap(get) : [],
      samePeriodTransactions:activeTab === 'report' ? get(previous[selectedMonth]) : [],
      isFetchingAnnual:!ready,
      comparisonReady:ready,
      previousYearReady:ready && activeTab === 'annual',
      samePeriodReady:ready && activeTab === 'report',
    };
  }, [extra,getCollectionRef,missing,annualRefreshTick,loaded,history,year,previous,selectedMonth,activeTab,chartBoundary]);
}
