import { sortedCategories } from '../../logic/walletCategoryEntities.js';
import { compactVnd } from '../dashboard/summaryMoney.js';
import { isArchive } from '../../logic/ledgerPeriod.js';
import { useState } from 'react';
import {
  ChevronLeft, ChevronRight, ArrowDownLeft, ArrowUpRight, RotateCcw, ArrowRightLeft, Search, FileDown, Upload, Download, Loader2, Link2, Edit2, Trash2
} from 'lucide-react';
import utils from '../../utils/format.js';
import FlowSummary from '../dashboard/FlowSummary.jsx';
import './TransactionsView.css';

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
    logic, ready = true,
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
    setSelectedMonth((selectedMonth + 11) % 12);
    if (!selectedMonth) setSelectedYear(selectedYear - 1);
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
  };

  const rangedTransactions = logic.filteredTransactions.filter((transaction) => {
    const date = transaction.date || '';
    return (!from || date >= from) && (!to || date <= to);
  });
  const groupedTransactions = groupTransactionsByDate(rangedTransactions);
  const categoryOptions = filterType === 'INCOME'
    ? (categories?.INCOME || [])
    : filterType === 'EXPENSE'
      ? (categories?.EXPENSE || [])
      : [...(categories?.INCOME || []), ...(categories?.EXPENSE || [])];

  const invalidRange = from && to && from > to;
  const changeType = type => {
    setFilterType(type);
    setFilterCategory('ALL');
  };
  const selectCard = type => {
    clearFilters();
    setFilterType(type);
  };
  const kinds = ['INCOME', 'EXPENSE'];
  const totals = kinds.map(type => rangedTransactions.reduce((sum, row) =>
    row.type === type ? sum + Number(row.amount) : sum, 0));
  const filtered = searchQuery || [filterType, filterCategory, filterWallet].some(value => value !== 'ALL')
    || from !== bounds.start || to !== bounds.end;
  const options = sortedCategories([...new Set([...categoryOptions, ...(logic.grossRows || [])
    .filter(t => filterType === 'ALL' || filterType === t.type).map(t => t.category).filter(Boolean)])]);
  const delta = d => {
    if (!d?.amount) return 'Bằng tháng trước';
    return (d.amount > 0 ? 'Tăng ' : 'Giảm ') + utils.formatVND(Math.abs(d.amount)) + ' so với T' + (monthComparison.previousMonth + 1);
  };
  return (
    <div className="journal">
      <header className="journal-head">
        <h2><ArrowRightLeft size={21} /> Nhật ký giao dịch</h2>
        <div className="journal-date">
          <button onClick={openPreviousMonth} aria-label="Tháng trước"><ChevronLeft size={17}/></button>
          <select aria-label="Tháng" value={selectedMonth} onChange={e => setSelectedMonth(Number(e.target.value))}>
            {Array.from({length:12}, (_, i) => <option key={i} value={i}>Tháng {i+1}</option>)}
          </select>
          <select aria-label="Năm" value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))}>
            {utils.getRelativeYears(selectedYear).map(y => <option key={y}>{y}</option>)}
          </select>
          <button aria-label="Tháng sau" onClick={() => {
            setSelectedMonth((selectedMonth + 1) % 12);
            if (selectedMonth === 11) setSelectedYear(selectedYear + 1);
          }}><ChevronRight size={17}/></button>
        </div>
        <div className="journal-actions">
          <button onClick={handleDownloadSampleCSV}><FileDown size={16}/> Mẫu</button>
          <label>{isProcessing ? <Loader2 className="animate-spin" size={16}/> : <Upload size={16}/>} Nhập
            <input type="file" accept=".csv" className="sr-only" onChange={handleImportCSV} disabled={isProcessing}/>
          </label>
          <button onClick={handleExportCSV} title="Xuất toàn bộ giao dịch của tháng"><Download size={16}/> Xuất tháng</button>
        </div>
      </header>
      {ready && monthComparison?.ready && (
        <FlowSummary monthly totals={logic.salaryPicture || monthComparison.picture} onFilter={selectCard}
          shortDetails={[monthComparison.incomeDelta, monthComparison.expenseDelta, monthComparison.surplusDelta].map(d =>
            d.percent == null ? (d.amount > 0 ? '+' : '') + compactVnd(d.amount) : (d.percent > 0 ? '+' : '') + Math.round(d.percent) + '%')}
          details={[delta(monthComparison.incomeDelta),delta(monthComparison.expenseDelta),delta(monthComparison.surplusDelta)]}/>
      )}
      {ready && monthComparison?.salaryByPeriod && (
        <details className="journal-salary">
          <summary>So sánh lương theo kỳ</summary>
          <div>Kỳ này <strong>{utils.formatVND(monthComparison.salaryByPeriod.current)}</strong>
            <span>Kỳ trước <strong>{utils.formatVND(monthComparison.salaryByPeriod.previous)}</strong></span>
          </div>
        </details>
      )}
      <section className="journal-book">
        <div className="journal-filters">
          <div className="journal-search">
            <label><Search size={18}/><input type="search" aria-label="Tìm giao dịch" placeholder="Tìm nội dung, danh mục, số tiền…"
              value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}/></label>
            <div className="journal-types" role="group" aria-label="Loại giao dịch">
              {[['ALL','Tất cả'],['INCOME','Thu'],['EXPENSE','Chi']].map(([type,label]) =>
                <button key={type} aria-pressed={filterType===type} onClick={()=>changeType(type)}>{label}</button>)}
            </div>
          </div>
          <div className="journal-fields">
            <label>Từ ngày<input type="date" min={bounds.start} max={bounds.end} value={from} onChange={e=>setFrom(e.target.value)}/></label>
            <label>Đến ngày<input type="date" min={bounds.start} max={bounds.end} value={to} onChange={e=>setTo(e.target.value)}/></label>
            <label>Danh mục<select value={filterCategory} onChange={e=>setFilterCategory(e.target.value)}>
              <option value="ALL">Tất cả danh mục</option>
              {options.map(name=><option key={name}>{name}</option>)}
            </select></label>
            <label>Ví thực tế<select value={filterWallet} onChange={e=>setFilterWallet(e.target.value)}>
              <option value="ALL">Tất cả ví</option>
              {wallets.map(name=><option key={name}>{name}</option>)}
            </select></label>
            <button onClick={jumpThisMonth}>Tháng này</button>
            <button onClick={clearFilters}><RotateCcw size={15}/> Xóa lọc</button>
          </div>
        </div>
        {!ready ? <p role="status">Đang tải giao dịch…</p> : invalidRange ?
          <p role="alert">Ngày bắt đầu phải trước hoặc trùng ngày kết thúc.</p> : <>
          <div className="journal-result" aria-live="polite">
            <strong>{rangedTransactions.length} giao dịch{filtered && ' sau lọc'}</strong>
            <span>Thẻ trên tính thu chi cá nhân cả tháng. Nhật ký gồm cả chuyển ví và thu chi hộ.</span>
          </div>
          {filtered && rangedTransactions.length > 0 && <div className="journal-filter-total">
            <span>Tiền vào theo lọc <b>{utils.formatVND(totals[0])}</b></span>
            <span>Tiền ra theo lọc <b>{utils.formatVND(totals[1])}</b></span>
          </div>}
          {groupedTransactions.length === 0 ? <p role="status">Không tìm thấy giao dịch phù hợp.</p> :
            <table className="journal-table">
              <thead><tr><th>Nội dung</th><th>Danh mục</th><th>Ví thực tế</th><th>Số tiền</th><th>Thao tác</th></tr></thead>
              {groupedTransactions.map(({date,items}) => (
                <tbody key={date}>
                  <tr className="journal-day"><th colSpan={5} scope="rowgroup">
                    {date ? utils.formatDisplayDate(date) : 'Không ngày'} <span>· {items.length} giao dịch</span>
                  </th></tr>
                  {items.map(t => {
                    const locked = isArchive(t.date);
                    const transfer = t.transferId || t.category?.startsWith('Chuyển khoản');
                    const incoming = t.type === 'INCOME';
                    const Icon = transfer ? ArrowRightLeft : incoming ? ArrowDownLeft : ArrowUpRight;
                    const title = t.note || t.category || 'Chưa có nội dung';
                    const editable = !locked && !transfer;
                    return (
                      <tr key={t.id} className="journal-entry" data-kind={transfer ? 'transfer' : incoming ? 'in' : 'out'}
                        data-edit={editable} onClick={editable ? ()=>handleEditTransaction(t) : undefined}>
                        <td><div className="journal-title"><Icon size={16}/><span>{title}</span></div></td>
                        <td><button className="journal-tag" onClick={e=>{e.stopPropagation(); applyCategoryFilter(t);}}
                          title="Lọc theo danh mục">{t.category}</button></td>
                        <td><span className="journal-wallet">{t.linkedWallet && <Link2 size={14}/>}{t.linkedWallet || t.wallet}</span></td>
                        <td>{incoming ? '+' : '−'}{utils.formatVND(t.amount)}</td>
                        <td onClick={e=>e.stopPropagation()}>
                          {!locked && <div className="journal-tools">
                            {editable && <button aria-label={'Sửa '+title} onClick={()=>handleEditTransaction(t)}><Edit2 size={15}/></button>}
                            <button aria-label={'Xóa '+title} onClick={()=>dbActions.deleteItem('transactions', t.id, t)}><Trash2 size={15}/></button>
                          </div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>}
        </>}
      </section>
    </div>
  );
}
