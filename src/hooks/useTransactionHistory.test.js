import {it,expect,vi} from 'vitest';
import {getDocs,onSnapshot} from 'firebase/firestore';
import {readTransactionHistory,watchHistory} from './useTransactionHistory.js';
vi.mock('firebase/firestore',()=>({getDocs:vi.fn(),onSnapshot:vi.fn()}));

it('reads only changed months for consecutive saves and reloads on gaps, account changes and bulk edits',async()=>{
  const source = name => name;
  const state = {revision: 8,periods:['2026-12']};
  getDocs.mockResolvedValue({metadata:{fromCache:false},docs:[]});
  const history = await readTransactionHistory(source,null,state,2026);
  expect(getDocs).toHaveBeenCalledTimes(84);
  const previous = {history,revision:7,source};
  getDocs.mockClear();
  getDocs.mockResolvedValue({metadata:{fromCache:false},docs:[{id:'r',data:()=>({amount:123})}]});
  const current = await readTransactionHistory(source,previous,state,2026);
  expect(getDocs.mock.calls).toEqual([['transactions_2026_12']]);
  expect(current.find(m=>m.period==='2026-12').transactions[0].amount).toBe(123);
  getDocs.mockClear();
  await readTransactionHistory(source,previous,{...state,periods:['2026-12','2027-01']},2026);
  expect(getDocs).toHaveBeenCalledTimes(2);
  for(const next of [null,{revision:9,periods:state.periods},{revision:8,periods:[]},{revision:8}]) {
    getDocs.mockClear();
    await readTransactionHistory(source,previous,next,2026);
    expect(getDocs).toHaveBeenCalledTimes(84);
  }
  getDocs.mockClear();
  await readTransactionHistory(name=>'other_'+name,previous,state,2026);
  expect(getDocs).toHaveBeenCalledTimes(84);
});

it('updates another month remotely and ignores a slow older snapshot', async () => {
  let emit, release;
  const unsubscribe = vi.fn();
  onSnapshot.mockImplementation((_,opts,cb)=>{emit=cb;return unsubscribe;});
  const publish = vi.fn(), cache = {current:null};
  const stop = watchHistory('state',name=>name,cache,publish);
  const snap = revision => ({metadata:{fromCache:false},data:()=>({revision,periods:['2026-12']})});
  getDocs.mockResolvedValue({metadata:{fromCache:false},docs:[]});
  await emit(snap(1));
  getDocs.mockClear();
  getDocs.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  const slow = emit(snap(2));
  expect(getDocs).toHaveBeenCalledTimes(1);
  await emit(snap(3));
  release({metadata:{fromCache:false},docs:[]});
  await slow;
  await emit(snap(3));
  expect(cache.current.revision).toBe(3);
  expect(publish).toHaveBeenCalledTimes(2);
  stop();
  expect(unsubscribe).toHaveBeenCalledOnce();
});
