import { cashFlowAdvisor } from '../../logic/deriveFinance.js';
import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Calendar, Eye, EyeOff, Wallet, ArrowUpRight, ArrowDownLeft, Landmark, BarChart3, Zap,
  PiggyBank, Target, ChevronLeft, ChevronRight, PieChart, List, ArrowRightLeft,
} from 'lucide-react';
import utils from '../../utils/format.js';
import { THEME } from '../../constants/theme.js';
import DonutChart from '../../components/common/DonutChart.jsx';
import ProgressBar from '../../components/common/ProgressBar.jsx';
import SalaryNotes from './SalaryNotes.jsx';

const INCOME_COLOR = '#16A34A';
const EXPENSE_COLOR = '#DC2626';

function SalaryReserveCard({ item, available, onAdjust }) {
  const [direction, setDirection] = useState(0);
  const [amount, setAmount] = useState(0);
  const [saving, setSaving] = useState(false);
  const { row, held, used, due } = item;
  const canHold = Math.max(0, Math.min(used, available));
  const max = direction === 1 ? held : canHold;
  const action = 'rounded-xl px-3 py-2 text-xs font-bold bg-[#F4F7FE] text-[#4318FF] disabled:opacity-50';
  const money = utils.formatVND;
  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-5 text-sm text-[#1B2559]">
      <h3 className="font-bold">Lương nhận trước · Kỳ {due.split('-').reverse().join('/')}</h3>
      <p className="mt-1 text-xs text-slate-500">{row.wallet} · Nhận {money(row.amount)} ngày {utils.formatDisplayDate(row.date)}</p>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        <span>Đã phân bổ trước <strong>{money(used)}</strong></span>
        <span>Giữ đến 01/{due.split('-').reverse().join('/')} <strong>{money(held)}</strong></span>
      </div>
      {onAdjust && !direction && <div className="mt-3 flex flex-wrap gap-2">
        <button className={action} disabled={!held} onClick={() => setDirection(1)}>Sử dụng thêm</button>
        <button className={action} disabled={!canHold} onClick={() => setDirection(-1)}>Giữ lại thêm</button>
      </div>}
      {!!direction && onAdjust && <div className="mt-3 grid gap-2">
        <label className="grid gap-1 text-xs">{direction > 0 ? 'Sử dụng thêm' : 'Giữ lại thêm'} · Tối đa {money(max)}
          <input inputMode="numeric" className="w-full rounded-xl bg-[#F4F7FE] p-3 text-sm font-bold" placeholder="0"
            value={utils.formatInputNumber(amount)} onChange={e => setAmount(Number(utils.parseInputNumber(e.target.value)))} />
        </label>
        {amount > 0 && amount <= max && <p className="text-xs">Sau điều chỉnh còn giữ {money(held - direction * amount)}. Số dư ví giữ nguyên.</p>}
        <div className="flex gap-2">
          <button className={action} disabled={saving || !amount || amount > max} onClick={async () => {
            setSaving(true);
            if (await onAdjust(item, direction * amount)) setDirection(0);
            setSaving(false);
          }}>Xác nhận</button>
          <button className={action} disabled={saving} onClick={() => { setAmount(0); setDirection(0); }}>Hủy</button>
        </div>
      </div>}
    </section>
  );
}

function WalletAvailability({ wallet }) {
  if (!wallet) return null;
  const percent = wallet.value > 0 ? Math.min(100, wallet.spendable / wallet.value * 100) : 0;
  return (
    <div className="space-y-1.5 text-[11px] tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className={wallet.spendable > 0 ? 'font-bold text-[#157A45]' : 'font-bold text-slate-500'}>
          Có thể chi {utils.formatVND(wallet.spendable)}
        </span>
        {wallet.held > 0 && <span className="text-slate-500">Giữ hộ {utils.formatVND(wallet.held)}</span>}
        {wallet.deferred > 0 && <span className="text-slate-500">Lương kỳ sau {utils.formatVND(wallet.deferred)}</span>}
        {wallet.locked > 0 && <span className="text-slate-500">Khóa quỹ {utils.formatVND(wallet.locked)}</span>}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-600" aria-hidden="true">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: percent + '%' }} />
      </div>
    </div>
  );
}

function advisorTone(income, expense, rate) {
  if (!expense) return { label: 'Chưa chi', color: '#A3AED0', fill: '#4318FF',
    advice: 'Tháng này chưa ghi nhận khoản chi linh hoạt nào.' };
  if (income <= 0) return { label: 'Hết ngân sách', color: '#FFB547', fill: '#E3940A',
    advice: 'Chi linh hoạt đã vượt phần tiền có thể phân bổ.' };
  if (rate < 50) return { label: 'Khỏe', color: '#05CD99', fill: '#05CD99',
    advice: 'Chi linh hoạt đang dưới một nửa ngân sách tháng.' };
  if (rate <= 80) return { label: 'Ổn', color: '#FFB547', fill: '#E3940A',
    advice: 'Chi linh hoạt vẫn trong ngưỡng 80% ngân sách tháng.' };
  return { label: 'Cần chú ý', color: '#FF938A', fill: '#EE5D50',
    advice: 'Chi linh hoạt đã vượt 80% ngân sách tháng. Hãy xem lại danh mục chi nhiều nhất.' };
}

function compactVnd(amount) {
  const value = Number(amount) || 0;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs < 1000) return `${sign}${Math.round(abs)}`;
  if (abs >= 1000000) {
    const millions = abs / 1000000;
    const digits = millions >= 10 ? 0 : 1;
    return `${sign}${millions.toFixed(digits).replace('.0', '').replace('.', ',')}tr`;
  }
  return `${sign}${Math.round(abs / 1000)}k`;
}

function shownMoney(show, amount, compact = false) {
  if (!show) return '••••';
  return compact ? compactVnd(amount) : utils.formatVND(amount);
}

function signedCompact(amount) {
  const text = compactVnd(amount);
  return amount > 0 ? `+${text}` : text;
}

function deltaPhrase(delta, compact = false) {
  if (!delta) return compact ? '…' : 'Đang đối chiếu';
  if (!delta.amount) return compact ? '0%' : 'Bằng tháng trước';
  const amountText = signedCompact(delta.amount);
  if (delta.percent == null) return compact ? amountText : `${amountText} so với tháng trước`;
  const rounded = Math.round(delta.percent);
  const sign = rounded > 0 ? '+' : '';
  return compact ? `${sign}${rounded}%` : `${sign}${rounded}% · ${amountText} so với tháng trước`;
}

function formatAxis(amount) {
  if (amount <= 0) return '0';
  const millions = amount / 1_000_000;
  const rounded = Math.abs(millions - Math.round(millions)) < 0.05
    ? Math.round(millions)
    : Math.round(millions * 10) / 10;
  return `${String(rounded).replace('.', ',')} tr`;
}

function chartScale(peak) {
  const millions = Math.max(peak, 1_000_000) / 1_000_000;
  const raw = millions / 4;
  const power = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const normalized = raw / power;
  const stepTr = Math.max(1, (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * power);
  const steps = Math.max(1, Math.ceil((millions * 1.05) / stepTr));
  return {
    max: steps * stepTr * 1_000_000,
    ticks: Array.from({ length: steps + 1 }, (_, index) => index * stepTr * 1_000_000),
  };
}

function weekCompareText(current, previous) {
  if (previous == null) return '';
  if (previous <= 0) return current > 0 ? 'Mới so với 7 ngày trước' : '';
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) return 'Bằng 7 ngày trước';
  return percent > 0 ? `Cao hơn 7 ngày trước ${percent}%` : `Thấp hơn 7 ngày trước ${Math.abs(percent)}%`;
}

function topExpenseSlices(chart) {
  const rows = chart || [];
  if (rows.length <= 5) return rows;
  const head = rows.slice(0, 4);
  const rest = rows.slice(4).reduce((sum, item) => sum + Number(item.value || 0), 0);
  return [...head, { name: 'Khác', value: rest, color: '#CBD5E1' }];
}

function DashboardChartEmpty({ label = 'Chưa có' }) {
  return (
    <div className="flex flex-col items-center justify-center h-full py-8 text-center">
      <div className="w-14 h-14 rounded-2xl bg-[#F4F7FE] flex items-center justify-center text-[#A3AED0] mb-3">
        <PieChart size={28} strokeWidth={1.5} />
      </div>
      <p className="text-xs font-black text-[#1B2559] uppercase tracking-widest">{label}</p>
      <p className="text-sm font-black text-gray-300 mt-1 tabular-nums">0 ₫</p>
    </div>
  );
}

function DashboardSetupButton({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-4 w-full sm:w-auto max-w-full px-5 py-3 sm:py-2.5 rounded-xl bg-[#4318FF] text-white text-[10px] font-black uppercase tracking-widest shadow-lg shadow-indigo-100 hover:brightness-110 active:scale-[0.98] transition-all"
    >
      {children}
    </button>
  );
}

function ColorStat({ tone, label, shortLabel, amount, compact, detail, shortDetail, icon, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`relative overflow-hidden rounded-2xl p-3 sm:p-4 min-h-[112px] text-left text-white min-w-0 shadow-sm ${tone}`}>
      <span className="absolute -right-4 -top-6 h-20 w-20 rounded-full bg-white/15" />
      <span className="relative flex items-start justify-between gap-2">
        <span className="text-[13px] font-semibold leading-5 text-white">
          <span className="lg:hidden">{shortLabel}</span>
          <span className="hidden lg:inline">{label}</span>
        </span>
        {icon}
      </span>
      <span className="relative mt-2 block font-black tracking-tight text-lg sm:text-2xl break-words">
        <span className="lg:hidden">{compact}</span>
        <span className="hidden lg:inline">{amount}</span>
      </span>
      <span className="relative mt-2 block text-[13px] leading-5 text-white">
        <span className="lg:hidden">{shortDetail}</span>
        <span className="hidden lg:inline">{detail}</span>
      </span>
    </button>
  );
}

function SixMonthChart({ months, ready }) {
  const [active, setActive] = useState(null);
  const frameRef = useRef(null);
  const [frame, setFrame] = useState({ width: 640, plot: 240 });
  const peak = Math.max(...months.map((month) => Math.max(month.income, month.expense)), 0);
  const scale = chartScale(peak);
  const width = 640;
  const pad = { left: 52, right: 18, top: 12, bottom: 28 };
  const legendSpace = 36;
  useEffect(() => {
    const node = frameRef.current;
    if (!node) return undefined;
    const update = () => {
      const widthPx = Math.max(1, Math.round(node.clientWidth));
      const plot = Math.max(160, Math.round(node.clientHeight - legendSpace));
      setFrame((current) => (current.width === widthPx && current.plot === plot ? current : { width: widthPx, plot }));
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(node);
    const timer = window.setInterval(update, 400);
    return () => {
      observer?.disconnect();
      window.clearInterval(timer);
    };
  }, [ready]);
  const height = Math.max(220, Math.round((width * frame.plot) / frame.width));
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const slot = innerWidth / Math.max(months.length, 1);
  const barWidth = slot * 0.3;
  const base = pad.top + innerHeight;
  const activeMonth = active == null ? null : months[active];
  const tipX = active == null ? 0 : ((pad.left + slot * active + slot / 2) / width) * 100;

  return (
    <div className="bg-white rounded-[24px] sm:rounded-[32px] p-5 sm:p-6 shadow-sm border border-gray-100 min-w-0 h-full flex flex-col">
      <h4 className="text-xs font-black text-[#1B2559] uppercase tracking-widest shrink-0">Thu chi 6 tháng gần nhất</h4>
      {!ready ? (
        <p className="text-sm text-gray-400 py-12 text-center">Đang tổng hợp các tháng...</p>
      ) : (
        <div ref={frameRef} className="relative mt-4 flex-1 min-h-[220px]" onPointerLeave={(event) => { if (event.pointerType !== 'touch') setActive(null); }}>
          <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-x-0 top-0 w-full" style={{ height: `calc(100% - ${legendSpace}px)` }} role="img" aria-label="Thu chi 6 tháng gần nhất">
            {scale.ticks.map((tick) => {
              const y = base - (tick / scale.max) * innerHeight;
              return (
                <g key={tick}>
                  <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#E8EDF5" />
                  <text x={pad.left - 6} y={y + 4} textAnchor="end" fill="#94A3B8" fontSize="11">{formatAxis(tick)}</text>
                </g>
              );
            })}
            {months.map((month, index) => {
              const center = pad.left + slot * index + slot / 2;
              const incomeHeight = (month.income / scale.max) * innerHeight;
              const expenseHeight = (month.expense / scale.max) * innerHeight;
              const hovered = active === index;
              return (
                <g key={month.month}>
                  <rect x={center - slot / 2} y={pad.top} width={slot} height={innerHeight} fill={hovered ? 'rgba(67,24,255,0.05)' : 'transparent'} />
                  {incomeHeight > 0 && <rect x={center - barWidth - 3} y={base - incomeHeight} width={barWidth} height={incomeHeight} rx="6" fill={INCOME_COLOR} />}
                  {expenseHeight > 0 && <rect x={center + 3} y={base - expenseHeight} width={barWidth} height={expenseHeight} rx="6" fill={EXPENSE_COLOR} />}
                  <text x={center} y={height - 8} textAnchor="middle" fill={hovered ? '#1B2559' : '#64748B'} fontSize="12" fontWeight={hovered ? 700 : 500}>{month.label}</text>
                  <rect
                    x={center - slot / 2}
                    y={pad.top}
                    width={slot}
                    height={innerHeight + 24}
                    fill="transparent"
                    onPointerEnter={(event) => { if (event.pointerType !== 'touch') setActive(index); }}
                    onPointerDown={(event) => { if (event.pointerType === 'touch') setActive((current) => (current === index ? null : index)); }}
                  />
                </g>
              );
            })}
          </svg>
          {activeMonth && (
            <div
              className="absolute z-20 pointer-events-none rounded-lg bg-white border border-slate-200 shadow-lg px-3 py-2 min-w-[140px]"
              style={{ left: `${tipX}%`, top: '12%', transform: tipX > 62 ? 'translate(calc(-100% - 8px), 0)' : 'translate(8px, 0)' }}
            >
              <p className="text-xs font-semibold text-slate-800">{activeMonth.label}</p>
              <p className="text-[12px] mt-1" style={{ color: INCOME_COLOR }}>Thu: {utils.formatVND(activeMonth.income)}</p>
              <p className="expense-ink text-[12px]" style={{ color: EXPENSE_COLOR }}>Chi: {utils.formatVND(activeMonth.expense)}</p>
            </div>
          )}
          <div data-legend className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-4 text-[13px] text-slate-600">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: INCOME_COLOR }} />Thu</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: EXPENSE_COLOR }} />Chi</span>
          </div>
        </div>
      )}
    </div>
  );
}

function dayCategory(items) {
  const totals = {};
  (items || []).forEach((item) => {
    const name = item.category || 'Khác';
    totals[name] = (totals[name] || 0) + Number(item.amount || 0);
  });
  const top = Object.entries(totals).sort((left, right) => right[1] - left[1])[0];
  return top ? top[0] : '';
}

function sortByAmount(items) {
  return [...(items || [])].sort((left, right) => Number(right.amount || 0) - Number(left.amount || 0));
}

function WeekPanel({ logic, selectedMonth, activeDay, setActiveDay, onEdit }) {
  const [openListKey, setOpenListKey] = useState(null);
  const days = logic.weeklyExpenses || [];
  const insight = logic.weekInsight || { previousTotal: null, topCategories: [], peakLabel: '', peakTotal: 0 };
  const currentTotal = days.reduce((sum, day) => sum + day.total, 0);
  const selectedIndex = Math.min(activeDay ?? Math.max(days.length - 1, 0), Math.max(days.length - 1, 0));
  const selected = days[selectedIndex];
  const selectedItems = sortByAmount(selected?.items);
  const selectedIncomes = sortByAmount(selected?.incomes);
  const dayRows = [...selectedItems, ...selectedIncomes];
  const listKey = `${selectedMonth}:${selected?.dateStr || selected?.label || ''}`;
  const listOpen = openListKey === listKey;
  const visibleRows = listOpen ? dayRows : dayRows.slice(0, 3);
  const compare = weekCompareText(currentTotal, insight.previousTotal);
  const summary = [
    insight.peakTotal > 0 ? `Cao nhất ${insight.peakLabel} · ${compactVnd(insight.peakTotal)}` : '',
    compare,
  ].filter(Boolean).join(' · ');

  return (
    <div className="min-w-0 h-full bg-[#111C44] rounded-[24px] sm:rounded-[32px] p-5 sm:p-6 text-white shadow-[0_20px_50px_-12px_rgba(17,28,68,0.2)]">
      <div className="bg-[#1C244B] p-4 sm:p-5 rounded-[24px] border border-white/5 relative overflow-hidden">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4 relative z-10">
          <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-2 min-w-0">
            <BarChart3 size={14} className="text-[#EE5D50] shrink-0" />
            <span className="leading-snug">{logic.isCurrentMonthView ? 'Chi tiêu 7 ngày qua (Thực tế)' : `Chi tiêu các tuần T${selectedMonth + 1} (Lịch sử)`}</span>
          </h4>
          <div className="flex items-center gap-2 bg-[#EE5D50]/10 px-3 py-1.5 rounded-full border border-[#EE5D50]/20">
            <span className="w-1.5 h-1.5 rounded-full bg-[#EE5D50]" />
            <span className="text-[10px] font-black text-[#EE5D50]">{utils.formatVND(currentTotal)}</span>
          </div>
        </div>
        {summary && <p className="text-[11px] text-gray-300 mb-3 relative z-10">{summary}</p>}
        <div className="relative flex items-end justify-between h-[132px] gap-2 sm:gap-4 z-10 px-1">
          <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-20">
            <div className="w-full border-t border-dashed border-gray-500" />
            <div className="w-full border-t border-dashed border-gray-500" />
            <div className="w-full border-t border-dashed border-gray-500" />
          </div>
          {days.map((item, index) => (
            <button
              key={item.dateStr || item.label}
              type="button"
              onClick={() => setActiveDay(index)}
              className={`flex-1 flex flex-col items-center justify-end h-full relative z-10 bg-transparent border-0 min-w-0 ${index === selectedIndex ? 'opacity-100' : 'opacity-80'}`}
            >
              <span className="text-[8px] font-black text-gray-300 mb-1 tabular-nums">{compactVnd(item.total)}</span>
              <span className={`w-full max-w-[36px] flex-1 bg-[#111C44] rounded-full relative flex justify-end flex-col overflow-hidden shadow-inner border ${index === selectedIndex ? 'border-white/40' : 'border-white/5'}`}>
                <span className="w-full bg-gradient-to-t from-[#EE5D50] to-[#FF938A] rounded-full" style={{ height: `${logic.maxWeeklyExpense > 0 ? (item.total / logic.maxWeeklyExpense) * 100 : 0}%`, minHeight: item.total > 0 ? '8px' : '0' }} />
              </span>
              <span className={`text-[9px] font-bold mt-3 uppercase tracking-tighter ${index === selectedIndex ? 'text-[#05CD99]' : 'text-gray-500'}`}>{item.label}</span>
            </button>
          ))}
        </div>
        {insight.topCategories.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-4 relative z-10">
            {insight.topCategories.map((category) => (
              <span key={category.name} className="text-[11px] text-white/80 bg-white/10 rounded-full px-2.5 py-1">{category.name} · {compactVnd(category.amount)}</span>
            ))}
          </div>
        )}
        {selected && (
          <div className="mt-4 pt-4 border-t border-white/10 relative z-10">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-semibold">{selected.label}{dayCategory(selectedItems) ? ` · ${dayCategory(selectedItems)}` : ''}</p>
              <p className="text-sm font-semibold text-[#FF938A] tabular-nums">{utils.formatVND(selected.total)}</p>
            </div>
            {dayRows.length === 0 ? (
              <p className="text-xs text-gray-400 mt-2">Không có khoản thu chi.</p>
            ) : (
              <div className="mt-2 divide-y divide-white/10">
                {visibleRows.map((item, index) => {
                  const income = item.type === 'INCOME';
                  const previous = visibleRows[index - 1];
                  const showHeading = selectedIncomes.length > 0 && selectedItems.length > 0 && (!previous || previous.type !== item.type);
                  return (
                    <div key={item.id || `${item.type}-${item.date}-${item.amount}-${item.note}`}>
                      {showHeading && <p className="pt-2 text-[10px] font-bold uppercase tracking-widest text-gray-400">{income ? 'Thu' : 'Chi'}</p>}
                      <button type="button" onClick={() => onEdit(item)} className="w-full flex items-center justify-between gap-3 text-left bg-transparent border-0 min-h-11 px-2 -mx-2 rounded-xl hover:bg-white/10">
                        <span className="min-w-0">
                          <span className="block text-sm text-white truncate">{item.note || item.category}</span>
                          <span className="block text-[11px] text-gray-400 truncate">{item.linkedWallet || item.wallet}</span>
                        </span>
                        <span className={`text-sm tabular-nums shrink-0 ${income ? 'text-[#05CD99]' : 'text-[#FF938A]'}`}>{income ? '+' : '-'}{utils.formatVND(item.amount)}</span>
                      </button>
                    </div>
                  );
                })}
                {dayRows.length > 3 && (
                  <button type="button" onClick={() => setOpenListKey(listOpen ? null : listKey)} className="w-full min-h-11 text-left text-[11px] text-gray-300 bg-transparent border-0 hover:text-white">
                    {listOpen ? 'Thu gọn' : `và ${dayRows.length - 3} khoản nữa`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function DashboardView(props) {
  const [showBalance, setShowBalance] = useState(props.initialShowBalance ?? false);
  useEffect(() => {
    if (!showBalance) return;
    const hideDetails = () => {
      if (document.hidden) setShowBalance(false);
    };
    document.addEventListener('visibilitychange', hideDetails);
    return () => document.removeEventListener('visibilitychange', hideDetails);
  }, [showBalance]);

  const {
    logic,
    selectedMonth,
    selectedYear,
    setSelectedMonth,
    setSelectedYear,
    selectedExpenseCategory,
    setSelectedExpenseCategory,
    setExpandedTxId,
    walletView,
    setWalletView,
    selectedWalletDetail,
    setSelectedWalletDetail,
    setActiveTab,
    setActiveSettingTab,
    cancelEdit,
    childCategory, onAdjustSalary,
    monthComparison,
    handleEditTransaction,
    comparisonReady,
    advances = [], onReceive, sixJarsPanel,
  } = props;

  const [activeDay, setActiveDay] = useState(null);
  const openReport = () => setActiveTab('report');
  const openGoalSettings = () => {
    setActiveTab('settings');
    setActiveSettingTab('goal');
    cancelEdit();
  };

  const monthBars = (logic.yearSummary || [])
    .slice(Math.max(0, selectedMonth - 5), selectedMonth + 1)
    .map((month) => ({ ...month, label: `T${month.month + 1}` }));
  const surplus = logic.salaryPicture?.surplus ?? (logic.income - logic.expense);
  const expenseSlices = topExpenseSlices(logic.expenseChart);
  const { budget, expense: flexibleExpense, topExpense, spendRate, safeCap, overCap } =
    cashFlowAdvisor(logic.monthData, logic.spendableBal, childCategory);
  const advisor = advisorTone(budget, flexibleExpense, spendRate);
  const openTopExpense = () => {
    if (!topExpense) return;
    setSelectedExpenseCategory(topExpense.name);
    window.requestAnimationFrame(() => {
      document.getElementById('phan-bo-chi-tieu')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };
  const incomeDetail = monthComparison?.ready ? deltaPhrase(monthComparison.incomeDelta) : 'Đang đối chiếu';
  const expenseDetail = monthComparison?.ready ? deltaPhrase(monthComparison.expenseDelta) : 'Đang đối chiếu';
  const period = selectedYear + '-' + String(selectedMonth + 1).padStart(2, '0');
  const pending = advances.filter(item => item.remaining > 0).reverse();
  const settled = advances.filter(item => item.remaining === 0 &&
    (item.transaction.date?.startsWith(period) || item.settledDate?.startsWith(period))).reverse();
  const goalProgress = logic.priorityGoal ? utils.calculateProgress(logic.priorityGoal.amount, logic.priorityGoal.target) : 0;
  const goalDone = Boolean(logic.priorityGoal) && goalProgress >= 100;
  const fieldClass = 'bg-transparent text-xs font-black text-[#1B2559] outline-none cursor-pointer uppercase tracking-widest';

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
      <div className="bg-white p-4 sm:p-6 rounded-[24px] sm:rounded-[32px] shadow-sm border border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F4F7FE] flex items-center justify-center flex-shrink-0 text-[#4318FF]">
            <LayoutDashboard size={24} />
          </div>
          <div>
            <h3 className="text-lg font-black text-[#1B2559] uppercase tracking-tighter italic">Báo cáo tổng quan</h3>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">Theo dõi nhịp đập tài chính</p>
          </div>
        </div>
        <div className="flex items-center justify-between w-full sm:w-auto gap-4 bg-[#F4F7FE] px-5 py-3 rounded-2xl border border-gray-100 shadow-inner">
          <Calendar size={16} className="text-[#4318FF]" />
          <select className={fieldClass} value={selectedMonth} onChange={(event) => setSelectedMonth(parseInt(event.target.value, 10))} aria-label="Tháng">
            {Array.from({ length: 12 }, (_, index) => <option key={index} value={index}>Tháng {index + 1}</option>)}
          </select>
          <div className="w-px h-5 bg-gray-300" />
          <select className="bg-transparent text-sm font-black text-[#4318FF] outline-none cursor-pointer tracking-widest" value={selectedYear} onChange={(event) => setSelectedYear(parseInt(event.target.value, 10))} aria-label="Năm">
            {utils.getRelativeYears(selectedYear).map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </div>
      </div>

      {!showBalance ? (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#2563EB] p-6 text-white">
          <div>
            <h3 className="text-sm font-semibold">{logic.historical ? 'Khả dụng cuối tháng (ước tính)' : 'Khả dụng chi tiêu'}</h3>
            <p className="mt-2 text-3xl font-black tracking-tight tabular-nums">
              {logic.closingReady === false ? 'Đang đối chiếu…' : utils.formatVND(logic.spendableBal)}
            </p>
          </div>
          <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/15 px-4 text-sm font-bold hover:bg-white/25"
            onClick={() => setShowBalance(true)}><Eye size={18}/> Hiện chi tiết</button>
        </section>
      ) : <>
      {logic.historical && !!logic.historyDifferences?.length && (
        <p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          Số dư hiện tại lệch lịch sử giao dịch. Vui lòng đối chiếu các ví sau.
          {logic.historyDifferences.map(({wallet,difference,hasOpening}) =>
            <span key={wallet} className="block">{wallet} · Lệch {utils.formatVND(Math.abs(difference))} · {hasOpening ? 'Tính theo sổ từ số dư đầu kỳ' : 'Thiếu số dư đầu kỳ, ước tính từ số dư hiện tại'}</span>
          )}
        </p>
      )}
      <div className="grid grid-cols-3 lg:grid-cols-4 gap-3">
        <div className="col-span-3 lg:col-span-1 relative overflow-hidden rounded-2xl bg-[#2563EB] p-4 min-h-[112px] text-white shadow-sm">
          <span className="absolute -right-4 -top-6 h-24 w-24 rounded-full bg-white/15" />
          <div className="relative flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-white">{logic.historical ? 'Khả dụng cuối tháng (ước tính)' : 'Khả dụng chi tiêu'}</p>
            <button type="button" onClick={() => setShowBalance(false)} className="min-w-11 min-h-11 -mr-2 inline-flex items-center justify-center text-white" aria-label="Ẩn chi tiết" title="Ẩn chi tiết">
              <EyeOff size={16} />
            </button>
          </div>
          <p className="relative text-2xl sm:text-[28px] font-black tracking-tight break-all leading-tight">{logic.closingReady === false ? 'Đang đối chiếu…' : shownMoney(showBalance, logic.spendableBal)}</p>
          {logic.closingReady !== false && <p className="relative text-[13px] text-white mt-2 leading-5">
            {logic.historical ? "Tổng ví" : "Thực tế"} {shownMoney(showBalance, logic.globalBal)} · Khóa quỹ {shownMoney(showBalance, logic.totalGoalsAmount)}
            {logic.salaryPlan?.reserved > 0 && <> · Lương kỳ sau {shownMoney(showBalance, logic.salaryPlan.reserved)}</>}
            {logic.held > 0 && <> · Giữ hộ {shownMoney(showBalance, logic.held)}</>}
          </p>}
        </div>
        <ColorStat
          tone="bg-[#05CD99]"
          label="Thu tháng này"
          shortLabel="Thu"
          amount={utils.formatVND(logic.income)}
          compact={compactVnd(logic.income)}
          detail={incomeDetail}
          shortDetail={monthComparison?.ready ? deltaPhrase(monthComparison.incomeDelta, true) : '…'}
          icon={<ArrowUpRight size={18} className="text-white/90 shrink-0" />}
          onClick={openReport}
        />
        <ColorStat
          tone="bg-[#EE5D50]"
          label="Chi tháng này"
          shortLabel="Chi"
          amount={utils.formatVND(logic.expense)}
          compact={compactVnd(logic.expense)}
          detail={expenseDetail}
          shortDetail={monthComparison?.ready ? deltaPhrase(monthComparison.expenseDelta, true) : '…'}
          icon={<ArrowDownLeft size={18} className="text-white/90 shrink-0" />}
          onClick={openReport}
        />
        <ColorStat
          tone="bg-[#E3940A]"
          label="Chênh lệch thu chi"
          shortLabel="Thu − chi"
          amount={utils.formatVND(surplus)}
          compact={compactVnd(surplus)}
          detail="Thu nhập trừ chi cá nhân trong tháng"
          shortDetail="Trong tháng"
          icon={<Landmark size={18} className="text-white/90 shrink-0" />}
          onClick={openReport}
        />
      </div>
      <SalaryNotes picture={logic.salaryPicture} showBalance={showBalance} onReport={openReport} />
      {(pending.length > 0 || settled.length > 0) && (
        <section className="rounded-2xl border border-slate-100 bg-white px-5 text-sm text-[#1B2559]">
          {pending.length > 0 && logic.salaryPicture?.unmatchedReimbursement > 0 && (
            <button type="button" onClick={openReport} className="my-3 w-full rounded-xl bg-amber-50 p-3 text-left text-xs font-semibold text-amber-800">
              Có tiền đã nhận chưa đối chiếu. Nếu đã ghi thu, mở Báo cáo để ghép khoản chi hộ và tránh cộng tiền hai lần.
            </button>
          )}
          {[
            { label: 'Chờ nhận lại', items: pending, field: 'remaining' },
            { label: 'Đã nhận đủ', items: settled, field: 'received' },
          ].map(({label, items, field}) => items.length > 0 && (
          <details key={period + field} className="border-b border-slate-100 py-4 last:border-0">
            <summary className="cursor-pointer font-semibold">
              <span className="float-right tabular-nums">{shownMoney(showBalance, items.reduce((sum, item) => sum + item[field], 0))}</span>
              Chi hộ · {label} ({items.length})
            </summary>
            {items.map(item => (
            <div key={item.transaction.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <div>
                <strong>{item.transaction.note || 'Chi hộ'}</strong>
                <p className="text-xs text-slate-600">{utils.formatDisplayDate(item.transaction.date)} · {item.transaction.linkedWallet || item.transaction.wallet} · Đã ứng {shownMoney(showBalance, item.transaction.amount)} · Đã nhận {shownMoney(showBalance, item.received)}</p>
              </div>
              <div className="flex items-center gap-3">
                <strong>{item.remaining ? 'Còn ' + shownMoney(showBalance, item.remaining) : 'Đã nhận đủ'}</strong>
                {item.remaining > 0 && logic.isCurrentMonthView && <button type="button" onClick={() => onReceive(item)} className="rounded-xl bg-[#4318FF] px-4 py-3 text-xs font-bold text-white">Nhận lại</button>}
              </div>
            </div>
            ))}
          </details>
          ))}
        </section>
      )}

      {logic.closingReady !== false && logic.salaryPlan?.items.map(item => (
        <SalaryReserveCard key={item.row.id + period + item.held} item={item} available={logic.spendableBal}
          onAdjust={logic.isCurrentMonthView ? onAdjustSalary : null} />
      ))}
      {sixJarsPanel}

      <div className={goalDone ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-6'}>
        <div className={goalDone ? 'min-w-0' : 'min-w-0 h-full'}>
          <div className={`bg-[#111C44] rounded-[24px] sm:rounded-[32px] p-5 sm:p-6 text-white shadow-xl border border-white/5 flex flex-col ${goalDone ? '' : 'h-full'}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-[14px] flex items-center justify-center shadow-lg shrink-0" style={{ background: advisor.fill }}><Zap size={20} fill="white" /></div>
                <h4 className="text-sm font-black uppercase tracking-widest text-white truncate">Cố vấn dòng tiền</h4>
              </div>
              <span className="shrink-0 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest" style={{ background: `${advisor.color}22`, color: advisor.color }}>{advisor.label}</span>
            </div>
            <p className="text-sm text-white leading-relaxed font-medium mt-4">{advisor.advice}</p>
            <div className="mt-auto pt-6">
              <p className="text-[10px] font-bold uppercase tracking-widest text-white/75">Chi linh hoạt trong tháng</p>
              <p className="text-3xl font-black tabular-nums mt-1 tracking-tight" style={{ color: advisor.color }}>{utils.formatVND(flexibleExpense)}</p>
              <p className="text-xs text-white/75 mt-1">Ngân sách {utils.formatVND(budget)} · Đã loại chi cho con, trả quỹ và lương giữ cho kỳ sau.</p>
              {budget > 0 ? (
                <p className="text-[13px] text-white/70 mt-2 leading-5">
                  Ngưỡng 80% là {compactVnd(safeCap)}. {overCap > 0 ? `Đang vượt ${compactVnd(overCap)}.` : overCap < 0 ? `Còn ${compactVnd(-overCap)} trước ngưỡng.` : 'Đúng ngưỡng 80%.'}
                </p>
              ) : flexibleExpense > 0 ? (
                <p className="text-[13px] text-white/70 mt-2 leading-5">Không còn ngân sách để tính ngưỡng.</p>
              ) : null}
              {budget > 0 && (
                <div className="mt-4">
                  <div className="relative h-2.5">
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(spendRate, 100)}%`, background: advisor.fill }} />
                    </div>
                    <span className="absolute -top-1 h-4 w-0.5 rounded-full" style={{ left: '80%', background: '#fff' }} />
                  </div>
                  <div className="flex justify-between mt-2 text-[10px] font-bold uppercase tracking-widest text-white/75">
                    <span>Tỷ lệ chi linh hoạt / ngân sách</span>
                    <span className="tabular-nums" style={{ color: advisor.color }}>{spendRate.toFixed(0)}%</span>
                  </div>
                </div>
              )}
              {topExpense && (
                <button type="button" onClick={openTopExpense} className="mt-4 w-full min-h-11 text-left rounded-2xl bg-white/5 hover:bg-white/10 px-4 py-3 flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-widest text-white/75">Danh mục chi linh hoạt lớn nhất</span>
                    <span className="block text-sm font-black mt-1 truncate">{topExpense.name}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 shrink-0 text-sm font-black text-[#FF938A] tabular-nums">
                    {compactVnd(topExpense.value)}
                    <ChevronRight size={16} className="text-white/50" />
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {logic.priorityGoal && goalDone ? (
            <button type="button" onClick={openGoalSettings} className="w-full bg-white rounded-[24px] px-5 py-4 shadow-sm border border-gray-100 flex items-center gap-4 text-left hover:shadow-md transition-all min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#E6FDF9] flex items-center justify-center shrink-0 border border-[#05CD99]/20">
                <Target size={20} className="text-[#05CD99]" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black text-[#05CD99] uppercase tracking-[0.2em]">Đã đủ mục tiêu</p>
                <p className="text-sm font-black text-[#1B2559] truncate mt-0.5">
                  {logic.priorityGoal.name}{logic.priorityGoal.wallet ? ` · ${logic.priorityGoal.wallet}` : ''}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-black text-[#1B2559] tabular-nums">{shownMoney(showBalance, logic.priorityGoal.amount)}</p>
                <p className="text-[10px] font-black text-[#05CD99] mt-0.5">100%</p>
              </div>
            </button>
          ) : logic.priorityGoal ? (
            <div onClick={openGoalSettings} className="bg-white rounded-[24px] sm:rounded-[32px] p-5 sm:p-7 shadow-sm border border-gray-100 w-full h-full flex flex-col justify-between group cursor-pointer hover:shadow-md transition-all min-w-0">
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <p className="text-[10px] font-black text-[#05CD99] uppercase tracking-[0.2em] mb-1.5 flex items-center gap-1.5">
                      <PiggyBank size={14} /> Quỹ ưu tiên
                    </p>
                    <h4 className="text-lg font-black text-[#1B2559] truncate pr-4">{logic.priorityGoal.name}</h4>
                    {logic.priorityGoal.wallet && (
                      <p className="text-[10px] font-bold text-gray-400 mt-1 uppercase">Trong ví {logic.priorityGoal.wallet}</p>
                    )}
                  </div>
                  <div className="w-10 h-10 rounded-2xl bg-[#E6FDF9] flex items-center justify-center flex-shrink-0 border border-[#05CD99]/20">
                    <Target size={20} className="text-[#05CD99]" />
                  </div>
                </div>
                <div className="mt-4">
                  <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mb-1">Hiện có</p>
                  <span className="text-3xl font-black text-[#1B2559] leading-none tracking-tighter">{shownMoney(showBalance, logic.priorityGoal.amount)}</span>
                </div>
              </div>
              <div className="mt-6">
                <div className="flex justify-between items-end mb-2">
                  <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Đích: {shownMoney(showBalance, logic.priorityGoal.target)}</span>
                  <span className="text-sm font-black text-[#05CD99]">{utils.calculateProgress(logic.priorityGoal.amount, logic.priorityGoal.target).toFixed(0)}%</span>
                </div>
                <ProgressBar value={logic.priorityGoal.amount} max={logic.priorityGoal.target} color={THEME.success} height="h-2.5" />
              </div>
            </div>
          ) : (
            <div className="bg-[#F8F9FA] rounded-[24px] sm:rounded-[32px] p-5 sm:p-6 border border-dashed border-gray-200 w-full h-full">
              <div className="flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center text-[#A3AED0] mb-3 border border-gray-100">
                  <Target size={22} strokeWidth={1.75} />
                </div>
                <p className="text-xs font-black text-[#1B2559] uppercase tracking-widest">Chưa có mục tiêu</p>
                <p className="text-[10px] font-bold text-gray-400 mt-2 max-w-[240px] leading-relaxed">
                  Đặt mục tiêu tích lũy để theo dõi tiến độ ngay trên dashboard.
                </p>
                <DashboardSetupButton onClick={openGoalSettings}>Thiết lập mục tiêu</DashboardSetupButton>
              </div>
            </div>
          )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <WeekPanel
          logic={logic}
          selectedMonth={selectedMonth}
          activeDay={activeDay}
          setActiveDay={setActiveDay}
          onEdit={handleEditTransaction}
        />
        <SixMonthChart months={monthBars} ready={Boolean(comparisonReady)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div id="phan-bo-chi-tieu" className="bg-white rounded-[24px] sm:rounded-[32px] p-5 sm:p-6 shadow-sm border border-gray-100 flex flex-col min-w-0 min-h-[320px] h-full">
          <h4 className="text-xs font-black text-[#1B2559] uppercase tracking-widest mb-4 shrink-0">Phân bổ chi tiêu</h4>
          <div className="flex-1 min-h-[180px] relative">
            {!selectedExpenseCategory ? (
              logic.expense > 0 && expenseSlices.length > 0 ? (
                <DonutChart data={expenseSlices} total={logic.expense} centerLabel="Tổng chi" onItemClick={(name) => { if (name !== 'Khác') setSelectedExpenseCategory(name); }} />
              ) : (
                <DashboardChartEmpty label="Chưa có" />
              )
            ) : (
              <div className="absolute inset-0 flex flex-col">
                <button type="button" onClick={() => { setSelectedExpenseCategory(null); setExpandedTxId(null); }} className="min-h-11 text-[10px] font-black text-[#4318FF] uppercase tracking-widest flex items-center gap-1 mb-4">
                  <ChevronLeft size={14} /> QUAY LẠI ({selectedExpenseCategory})
                </button>
                <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar space-y-2">
                  {logic.monthData.filter((item) => item.category === selectedExpenseCategory).map((item) => (
                    <button key={item.id} type="button" onClick={() => handleEditTransaction(item)} className="w-full text-left border border-gray-50 rounded-xl bg-[#F8F9FA] p-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[10px] font-black text-[#1B2559] uppercase truncate">{item.note || item.category}</p>
                        <span className="text-[11px] font-black text-[#EE5D50] shrink-0">-{utils.formatVND(item.amount)}</span>
                      </div>
                      <p className="text-[8px] font-bold text-gray-400 mt-1 uppercase italic">{utils.formatDisplayDate(item.date)} - {item.linkedWallet || item.wallet}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="bg-white rounded-[24px] sm:rounded-[32px] p-5 sm:p-6 shadow-sm border border-gray-100 flex flex-col min-w-0 h-full">
          <div className="flex justify-between items-center mb-4 sm:mb-6 shrink-0">
            <h4 className="text-xs font-black text-[#1B2559] uppercase tracking-widest">Cơ cấu ví tiền{logic.historical ? ' · Cuối tháng (ước tính)' : ''}</h4>
            <button type="button" onClick={() => setWalletView((view) => (view === 'list' ? 'chart' : 'list'))} className="min-w-11 min-h-11 bg-[#F4F7FE] rounded-xl text-[#4318FF] hover:bg-indigo-50 transition-colors inline-flex items-center justify-center" aria-label={walletView === 'list' ? 'Xem biểu đồ ví' : 'Xem danh sách ví'}>
              {walletView === 'list' ? <PieChart size={16} /> : <List size={16} />}
            </button>
          </div>
          {logic.closingReady !== false && (
            <div className="mb-4 rounded-2xl bg-[#F4F7FE] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1B2559]">Tổng có thể chi</span>
                <strong className="text-lg tabular-nums text-[#157A45]">{shownMoney(showBalance, Math.max(0, logic.spendableBal))}</strong>
              </div>
              {logic.spendableBal < 0 && <p className="text-xs expense-ink">Thiếu {shownMoney(showBalance, -logic.spendableBal)}</p>}
              {(logic.held > 0 || logic.salaryPlan?.reserved > 0) && <p className="mt-1 text-xs leading-5 text-slate-500">
                Ước tính theo ví, ưu tiên trừ tiền giữ hộ và lương kỳ sau tại ví nhận.{logic.redistributed && ' Phần còn thiếu được trừ từ ví còn dư nhiều nhất.'}
              </p>}
              {logic.fullWalletList.some(w => w.value < w.locked) && <p className="mt-1 text-xs text-slate-500">Tổng đã trừ cả số dư âm và phần thiếu để đủ quỹ.</p>}
            </div>
          )}
          <div className="flex-1 min-h-[220px] relative">
            {logic.closingReady === false ? <p>Đang đối chiếu…</p> : selectedWalletDetail ? (
              <div className="absolute inset-0 flex flex-col">
                <button type="button" onClick={() => setSelectedWalletDetail(null)} className="min-h-11 text-[10px] font-black text-[#05CD99] uppercase tracking-widest flex items-center gap-1 mb-4 hover:opacity-70">
                  <ChevronLeft size={14} /> QUAY LẠI ({selectedWalletDetail})
                </button>
                <WalletAvailability wallet={logic.fullWalletList.find(w => w.name === selectedWalletDetail)} />
                <div className="mt-3 flex-1 overflow-y-auto pr-1 custom-scrollbar space-y-2">
                  {(logic.grossRows || logic.monthData).filter((item) => item.wallet === selectedWalletDetail && item.type === 'INCOME').map((item) => (
                    <div key={item.id} className="border border-gray-50 rounded-xl bg-[#F8F9FA] p-3 flex justify-between items-center">
                      <div className="truncate pr-2">
                        <p className="text-[10px] font-black text-[#1B2559] uppercase truncate">{item.note || item.category}</p>
                        <p className="text-[8px] font-bold text-gray-400">{utils.formatDisplayDate(item.date)}</p>
                      </div>
                      <span className="text-[10px] font-black text-[#05CD99]">+{utils.formatVND(item.amount)}</span>
                    </div>
                  ))}
                  {(logic.grossRows || logic.monthData).filter((item) => item.wallet === selectedWalletDetail && item.type === 'INCOME').length === 0 && (
                    <div className="text-center text-[9px] text-gray-400 font-bold mt-10">THÁNG NÀY KHÔNG CÓ TIỀN VÀO VÍ NÀY</div>
                  )}
                </div>
              </div>
            ) : walletView === 'chart' ? (
              <>
              {logic.negativeWallets?.length > 0 && (
                <div className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                  {logic.negativeWallets.map(w => <p key={w.name}>{w.name} · {shownMoney(showBalance,w.value)}</p>)}
                  <strong>Tổng sau khi trừ ví âm · {shownMoney(showBalance, logic.globalBal)}</strong>
                </div>
              )}
              {logic.positiveTotal > 0 ? (
                <DonutChart data={logic.walletChart} total={logic.positiveTotal} centerLabel={logic.negativeWallets.length ? 'Tổng ví dương' : 'Tổng số dư ví'} onItemClick={setSelectedWalletDetail}
                  renderDetail={wallet => <div className="px-1.5"><WalletAvailability wallet={wallet} /></div>} />
              ) : (
                !logic.negativeWallets?.length && <DashboardChartEmpty label="Chưa có" />
              )}</>
            ) : (
              <div className="overflow-y-auto max-h-[320px] pr-1 custom-scrollbar space-y-4">
                {(logic.fullWalletList || []).map((wallet) => (
                  <div key={wallet.name} className="flex flex-col gap-2 cursor-pointer group" onClick={() => setSelectedWalletDetail(wallet.name)}>
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 truncate pr-2">
                        <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: wallet.color }} />
                        <span className="font-bold text-[#1B2559] truncate">{wallet.name}</span>
                      </div>
                      <span className="font-black text-[#1B2559]">{shownMoney(showBalance, wallet.value)}</span>
                    </div>
                    {wallet.locked > 0 && (
                      <p className="text-[9px] font-bold text-[#FFA800] leading-relaxed">
                        Khóa {wallet.locks.map((lock) => `${lock.name} ${shownMoney(showBalance, lock.amount)}`).join(' · ')}
                      </p>
                    )}
                    <WalletAvailability wallet={wallet} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6">
        <div className="bg-white rounded-[24px] sm:rounded-[32px] p-5 sm:p-6 shadow-sm border border-gray-100 flex flex-col min-w-0 h-full">
          <div className="flex justify-between items-center mb-4 sm:mb-6 shrink-0 gap-3">
            <h4 className="text-xs font-black text-[#1B2559] uppercase tracking-widest">Giao dịch mới nhất</h4>
            <button type="button" onClick={() => setActiveTab('transactions')} className="min-h-11 text-[9px] font-black text-[#4318FF] uppercase tracking-widest">Xem tất cả</button>
          </div>
          <div className="space-y-3 flex-1 min-h-[160px] lg:min-h-0 overflow-y-auto pr-1 custom-scrollbar">
            {logic.monthData.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full py-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#F4F7FE] flex items-center justify-center text-[#A3AED0] mb-3">
                  <ArrowRightLeft size={22} />
                </div>
                <p className="text-xs font-black text-[#1B2559] uppercase tracking-widest">Chưa có giao dịch</p>
                <p className="text-sm font-black text-gray-300 mt-1 tabular-nums">0</p>
              </div>
            ) : (
              (logic.grossRows || logic.monthData).slice(0, 4).map((item) => (
                <div key={item.id} onClick={() => handleEditTransaction(item)} className="flex flex-col items-stretch gap-2 min-[420px]:flex-row min-[420px]:items-center justify-between p-3 border border-gray-50 rounded-2xl bg-[#F8F9FA] hover:bg-white hover:shadow-sm transition-all cursor-pointer min-h-11">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-[14px] flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${logic.getCategoryColor(item.category)}15`, color: logic.getCategoryColor(item.category) }}>
                      {item.category.includes('Chuyển khoản') ? <ArrowRightLeft size={16} /> : item.type === 'INCOME' ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}
                    </div>
                    <div className="min-w-0 break-words">
                      <p className="text-[11px] font-black text-[#1B2559] uppercase break-words">{item.note || item.category}</p>
                      <p className="text-[9px] font-bold text-gray-400 uppercase mt-0.5">{utils.formatDisplayDate(item.date)} - {item.category}</p>
                    </div>
                  </div>
                  <span className={`text-right text-xs font-black whitespace-nowrap ${item.type === 'INCOME' ? 'text-[#05CD99]' : 'text-[#EE5D50]'}`}>{item.type === 'INCOME' ? '+' : '-'}{utils.formatVND(item.amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>

      </div>
      </>}
    </div>
  );
}
