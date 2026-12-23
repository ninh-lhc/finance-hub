import { sortedCategories } from '../../logic/walletCategoryEntities.js';
import { isArchive } from '../../logic/ledgerPeriod.js';
import { Fragment, useState } from 'react';
import {
  ArrowRightLeft, Search, FileDown, Upload, Download, Loader2, Link2, Edit2, Trash2
} from 'lucide-react';
import utils from '../../utils/format.js';
import { DeltaLabel } from '../dashboard/MonthComparisonPanel.jsx';
import SalaryNotes from '../dashboard/SalaryNotes.jsx';

function monthBounds(year, month) {
  const start = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const endDay = new Date(year, month + 1, 0).getDate();
  const end = `${year}-${String(month + 1).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
  return { start, end };
}

function groupTransactionsByDate(transactions) {
  const groups = [];
  transactions.forEach((transaction) => {
    const date = transaction.date || '';
    const last = groups[groups.length - 1];
    if (!last || last.date !== date) {
      groups.push({ date, items: [transaction] });
    } else {
      last.items.push(transaction);
    }
  });
  return groups;
}

export default function TransactionsView(props) {
  const {
    logic,
    selectedMonth,
    selectedYear,
    setSelectedMonth,
    setSelectedYear,
    searchQuery,
    setSearchQuery,
    filterType,
    setFilterType,
    filterWallet,
    setFilterWallet,
    filterCategory,
    setFilterCategory,
    wallets,
    categories,
    isProcessing,
    handleDownloadSampleCSV,
    handleImportCSV,
    handleExportCSV,
    handleEditTransaction,
    dbActions,
    monthComparison,
  } = props;

  const bounds = monthBounds(selectedYear, selectedMonth);
  const monthKey = `${selectedYear}-${selectedMonth}`;
  const [customRange, setCustomRange] = useState(null);
  const from = customRange?.key === monthKey ? customRange.from : bounds.start;
  const to = customRange?.key === monthKey ? customRange.to : bounds.end;
  const setFrom = (value) => setCustomRange({ key: monthKey, from: value, to });
  const setTo = (value) => setCustomRange({ key: monthKey, from, to: value });

  const openPreviousMonth = () => {
    if (!monthComparison) return;
    setSelectedMonth(monthComparison.previousMonth);
    setSelectedYear(monthComparison.previousYear);
  };

  const clearFilters = () => {
    setFilterType('ALL');
    setFilterWallet('ALL');
    setFilterCategory('ALL');
    setSearchQuery('');
    setCustomRange(null);
  };

  const jumpThisMonth = () => {
    const now = new Date();
    setSelectedMonth(now.getMonth());
    setSelectedYear(now.getFullYear());
    setFilterType('ALL');
    setFilterWallet('ALL');
    setFilterCategory('ALL');
    setSearchQuery('');
    setCustomRange(null);
  };

  const applyCategoryFilter = (transaction) => {
    setFilterType(transaction.type === 'INCOME' ? 'INCOME' : transaction.type === 'EXPENSE' ? 'EXPENSE' : 'ALL');
    setFilterCategory(transaction.category || 'ALL');
    setFilterWallet('ALL');
  };

  const rangedTransactions = logic.filteredTransactions.filter((transaction) => {
    const date = transaction.date || '';
    return (!from || date >= from) && (!to || date <= to);
  });
  const groupedTransactions = groupTransactionsByDate(rangedTransactions);
  const fieldClass = 'bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 outline-none w-full';
  const categoryOptions = [...new Set(filterType === 'INCOME'
    ? (categories?.INCOME || [])
    : filterType === 'EXPENSE'
      ? (categories?.EXPENSE || [])
      : [...(categories?.INCOME || []), ...(categories?.EXPENSE || [])])];

  return (
            <div className="space-y-6 animate-in fade-in">
               <div className="bg-white p-4 sm:p-8 rounded-[24px] sm:rounded-[32px] shadow-xl border border-gray-100 min-w-0">
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-4">
                     <div>
                        <h3 className="text-xl font-black text-[#1B2559] uppercase tracking-tighter italic flex items-center gap-3">
                           <ArrowRightLeft className="text-[#4318FF]"/> Nhật ký giao dịch
                        </h3>
                     </div>
                     <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-stretch">
                        <div className="flex items-center gap-3 bg-[#F4F7FE] rounded-2xl px-5 py-3 border border-gray-100 shadow-inner">
                           <select className="bg-transparent text-xs font-black outline-none cursor-pointer uppercase tracking-widest" value={selectedMonth} onChange={(e) => setSelectedMonth(parseInt(e.target.value))}>
                              {Array.from({length: 12}, (_, i) => <option key={i} value={i}>Tháng {i + 1}</option>)}
                           </select>
                           <select className="bg-transparent text-xs font-black outline-none cursor-pointer tracking-widest" value={selectedYear} onChange={(e) => setSelectedYear(parseInt(e.target.value))}>
                              {utils.getRelativeYears(selectedYear).map(y => <option key={y} value={y}>{y}</option>)}
                           </select>
                        </div>
                        <div className="flex gap-2">
                           <button onClick={handleDownloadSampleCSV} className="flex items-center justify-center gap-1.5 bg-white border border-gray-200 text-[#1B2559] px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-gray-50 shadow-sm transition-all flex-shrink-0" title="Tải file Mẫu Excel">
                              <FileDown size={16}/> Mẫu
                           </button>
                           <label className="flex items-center justify-center gap-1.5 bg-[#4318FF] text-white px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-600 shadow-lg shadow-indigo-100 transition-all cursor-pointer flex-shrink-0" title="Nhập dữ liệu từ file Excel (CSV)">
                              {isProcessing ? <Loader2 size={16} className="animate-spin" /> : <><Upload size={16}/> Nhập</>}
                              <input type="file" accept=".csv" className="hidden" onChange={handleImportCSV} disabled={isProcessing}/>
                           </label>
                           <button onClick={handleExportCSV} className="flex items-center justify-center gap-1.5 bg-[#1B2559] text-white px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-[#111C44] shadow-lg shadow-indigo-100 transition-all flex-shrink-0" title="Xuất dữ liệu">
                              <Download size={16}/> Xuất
                           </button>
                        </div>
                     </div>
                  </div>

                  {monthComparison?.ready && monthComparison.salaryByPeriod && (
                    <section aria-label="So sánh lương theo kỳ" className="mb-4 rounded-2xl border border-slate-200 p-4">
                      <h3 className="text-sm font-bold text-[#1B2559]">Lương theo kỳ</h3>
                      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-700">
                        <span>Kỳ này <strong>{monthComparison.salaryByPeriod.current > 0 ? utils.formatVND(monthComparison.salaryByPeriod.current) : 'Chưa ghi nhận'}</strong></span>
                        <span>Kỳ trước <strong>{monthComparison.salaryByPeriod.previous > 0 ? utils.formatVND(monthComparison.salaryByPeriod.previous) : 'Chưa ghi nhận'}</strong></span>
                      </div>
                    </section>
                  )}
                  {monthComparison?.ready && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                      <div className={`rounded-2xl px-4 py-4 text-left text-white bg-[#05CD99] shadow-sm ${filterType === 'INCOME' ? 'ring-2 ring-offset-2 ring-[#05CD99]' : ''}`}>
                        <button type="button" onClick={() => setFilterType('INCOME')} className="w-full text-left bg-transparent border-0 p-0 text-white">
                          <p className="text-[11px] font-semibold text-white">Thu theo ngày nhận</p>
                          <p className="text-xl font-black mt-1 tabular-nums">{utils.formatVND(monthComparison.income)}</p>
                        </button>
                        <p className="mt-2"><DeltaLabel light delta={monthComparison.incomeDelta} prefix={`so với T${monthComparison.previousMonth + 1}`} onClick={openPreviousMonth} /></p>
                      </div>
                      <div className={`rounded-2xl px-4 py-4 text-left text-white bg-[#EE5D50] shadow-sm ${filterType === 'EXPENSE' ? 'ring-2 ring-offset-2 ring-[#EE5D50]' : ''}`}>
                        <button type="button" onClick={() => setFilterType('EXPENSE')} className="w-full text-left bg-transparent border-0 p-0 text-white">
                          <p className="text-[11px] font-semibold text-white">Chi tháng này</p>
                          <p className="text-xl font-black mt-1 tabular-nums">{utils.formatVND(monthComparison.expense)}</p>
                        </button>
                        <p className="mt-2"><DeltaLabel light invert delta={monthComparison.expenseDelta} prefix={`so với T${monthComparison.previousMonth + 1}`} onClick={openPreviousMonth} /></p>
                      </div>
                      <div className="rounded-2xl px-4 py-4 text-left text-white bg-[#2563EB] shadow-sm">
                        <button type="button" onClick={clearFilters} className="w-full text-left bg-transparent border-0 p-0 text-white">
                          <p className="text-[11px] font-semibold text-white">Chênh lệch thu chi</p>
                          <p className="text-xl font-black mt-1 tabular-nums">{utils.formatVND(monthComparison.surplus)}</p>
                        </button>
                        <p className="mt-2"><DeltaLabel light delta={monthComparison.surplusDelta} prefix={`so với T${monthComparison.previousMonth + 1}`} onClick={openPreviousMonth} /></p>
                      </div>
                    </div>
                  )}
                  {monthComparison?.ready && <SalaryNotes picture={monthComparison.picture} />}

                  <div className="mb-8 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                      <label className="text-xs text-slate-500 flex flex-col gap-1.5">
                        Từ ngày
                        <input type="date" min={bounds.start} max={bounds.end} value={from} onChange={(event) => setFrom(event.target.value)} className={fieldClass} />
                      </label>
                      <label className="text-xs text-slate-500 flex flex-col gap-1.5">
                        Đến ngày
                        <input type="date" min={bounds.start} max={bounds.end} value={to} onChange={(event) => setTo(event.target.value)} className={fieldClass} />
                      </label>
                      <label className="text-xs text-slate-500 flex flex-col gap-1.5">
                        Loại
                        <select value={filterType} onChange={(event) => setFilterType(event.target.value)} className={fieldClass}>
                          <option value="ALL">Tất cả</option>
                          <option value="INCOME">Thu</option>
                          <option value="EXPENSE">Chi</option>
                        </select>
                      </label>
                      <label className="text-xs text-slate-500 flex flex-col gap-1.5">
                        Danh mục
                        <select value={filterCategory} onChange={(event) => setFilterCategory(event.target.value)} className={fieldClass}>
                          <option value="ALL">Tất cả</option>
                          {sortedCategories(categoryOptions).map((name) => <option key={name} value={name}>{name}</option>)}
                        </select>
                      </label>
                      <label className="text-xs text-slate-500 flex flex-col gap-1.5">
                        Ví
                        <select value={filterWallet} onChange={(event) => setFilterWallet(event.target.value)} className={fieldClass}>
                          <option value="ALL">Tất cả ví</option>
                          {(wallets || []).map((name) => <option key={name} value={name}>{name}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                        <input type="text" placeholder="Ghi chú, danh mục..." value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} className={`${fieldClass} pl-9`} />
                      </div>
                      <button type="button" onClick={jumpThisMonth} className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">Tháng này</button>
                      <button type="button" onClick={clearFilters} className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">Xóa lọc</button>
                    </div>
                  </div>
                  
                  <div className="md:hidden space-y-4">
                     {groupedTransactions.map((group) => (
                      <div key={group.date || 'unknown'} className="space-y-3">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">{group.date ? utils.formatDisplayDate(group.date) : 'Không ngày'}</p>
                        {group.items.map(t => (
                        <div key={t.id} className="rounded-2xl border border-gray-100 bg-[#F8F9FA] p-4">
                           <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                 <p className="text-sm font-black text-[#1B2559] uppercase tracking-tight truncate">{t.note || t.category}</p>
                                 <button type="button" onClick={() => applyCategoryFilter(t)} className="text-[10px] font-black uppercase tracking-widest mt-2 truncate bg-transparent border-0 p-0" style={{ color: logic.getCategoryColor(t.category) }}>{t.category}</button>
                                 <p className="text-[10px] font-black text-[#1B2559] uppercase mt-1 flex items-center gap-1 min-w-0">
                                    {t.linkedWallet ? <Link2 size={10} className="text-[#4318FF] shrink-0"/> : null}
                                    <span className="truncate">{t.linkedWallet || t.wallet}</span>
                                 </p>
                              </div>
                              <span className={`text-sm font-black tabular-nums shrink-0 ${t.type === 'INCOME' ? 'text-[#05CD99]' : 'text-[#EE5D50]'}`}>
                                 {t.type === 'INCOME' ? '+' : '-'}{utils.formatVND(t.amount)}
                              </span>
                           </div>
                           {!isArchive(t.date) && <div className="flex justify-end gap-2 mt-3">
                              <button type="button" onClick={() => handleEditTransaction(t)} className="p-2 text-[#4318FF] bg-white rounded-xl shadow-sm"><Edit2 size={14}/></button>
                              <button type="button" aria-label={`Xóa ${t.note || t.category}`} onClick={() => dbActions.deleteItem('transactions', t.id, t)} className="p-2 text-[#EE5D50] bg-white rounded-xl shadow-sm"><Trash2 size={14}/></button>
                           </div>}
                        </div>
                        ))}
                      </div>
                     ))}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                     <table className="w-full text-xs">
                        <thead className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] border-b border-gray-50 text-left">
                           <tr>
                              <th className="pb-5 pl-4">Nội dung</th>
                              <th className="pb-5 text-center">Danh mục</th>
                              <th className="pb-5 text-center">Nguồn</th>
                              <th className="pb-5 text-right pr-4">Số tiền</th>
                              <th className="pb-5 text-center"></th>
                           </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                           {groupedTransactions.map((group) => (
                            <Fragment key={group.date || 'unknown'}>
                              <tr>
                                 <td colSpan={5} className="pt-5 pb-1 pl-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">{group.date ? utils.formatDisplayDate(group.date) : 'Không ngày'}</td>
                              </tr>
                              {group.items.map(t => (
                              <tr key={t.id} onClick={isArchive(t.date) ? undefined : () => handleEditTransaction(t)} className={isArchive(t.date) ? "" : "hover:bg-gray-50/80 transition-all cursor-pointer"}>
                                 <td className="py-4 pl-4 font-black text-[#1B2559] uppercase tracking-tight text-sm">{t.note}</td>
                                 <td className="py-4 text-center">
                                    <button type="button" onClick={(event) => { event.stopPropagation(); applyCategoryFilter(t); }} className="px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-widest border border-gray-100 bg-white shadow-sm" style={{ color: logic.getCategoryColor(t.category) }}>
                                       {t.category}
                                    </button>
                                 </td>
                                 <td className="py-4 text-center font-black text-[#1B2559] uppercase text-[10px] tracking-tighter">
                                    {t.linkedWallet ? <span className="flex items-center justify-center gap-1"><Link2 size={10} className="text-[#4318FF]"/>{t.linkedWallet}</span> : t.wallet}
                                 </td>
                                 <td className={`py-4 text-right pr-4 font-black text-base tabular-nums ${t.type === 'INCOME' ? 'text-[#05CD99]' : 'text-[#EE5D50]'}`}>
                                    {t.type === 'INCOME' ? '+' : '-'}{utils.formatVND(t.amount)}
                                 </td>
                                 <td className="py-4 text-center" onClick={(event) => event.stopPropagation()}>
                                    {!isArchive(t.date) && <div className="flex gap-1 justify-center">
                                       <button type="button" onClick={() => handleEditTransaction(t)} className="p-2 text-[#4318FF] bg-[#F4F7FE] hover:bg-white rounded-xl"><Edit2 size={14}/></button>
                                       <button type="button" aria-label={`Xóa ${t.note || t.category}`} onClick={() => dbActions.deleteItem('transactions', t.id, t)} className="p-2 text-[#EE5D50] bg-[#F4F7FE] hover:bg-white rounded-xl"><Trash2 size={14}/></button>
                                    </div>}
                                 </td>
                              </tr>
                              ))}
                            </Fragment>
                           ))}
                        </tbody>
                     </table>
                  </div>
                  {rangedTransactions.length === 0 && (
                     <div className="py-10 text-center text-xs font-black text-gray-400 uppercase tracking-widest">Không tìm thấy giao dịch nào phù hợp</div>
                  )}
               </div>
            </div>
  );
}
