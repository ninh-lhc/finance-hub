import { ArrowUpRight, ArrowDownLeft, Landmark, Eye, EyeOff } from 'lucide-react';
import utils from '../../utils/format.js';
import { compactVnd, shownMoney } from './summaryMoney.js';
import SalaryNotes from './SalaryNotes.jsx';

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

export function ColorStat({ tone, label, shortLabel, amount, compact, detail, shortDetail, icon, onClick }) {
  const Card = onClick ? 'button' : 'div';
  return (
    <Card type={onClick ? "button" : undefined} onClick={onClick} className={`relative overflow-hidden rounded-2xl p-3 sm:p-4 min-h-[112px] tabular-nums text-left text-white min-w-0 shadow-sm ${tone}`}>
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
    </Card>
  );
}

export default function MonthlySummary({ logic, monthComparison, showBalance = true, onToggle, onReport }) {
  const surplus = logic.salaryPicture?.surplus ?? (logic.income - logic.expense);
  const incomeDetail = monthComparison?.ready ? deltaPhrase(monthComparison.incomeDelta) : 'Đang đối chiếu';
  const expenseDetail = monthComparison?.ready ? deltaPhrase(monthComparison.expenseDelta) : 'Đang đối chiếu';
  const toggleLabel = showBalance ? 'Ẩn số liệu' : 'Hiện số liệu';
  return (
    <>
      <div className="grid grid-cols-3 lg:grid-cols-4 gap-3">
        <div className="col-span-3 lg:col-span-1 relative overflow-hidden rounded-2xl bg-[#2563EB] p-4 min-h-[112px] text-white shadow-sm">
          <span className="absolute -right-4 -top-6 h-24 w-24 rounded-full bg-white/15" />
          <div className="relative flex items-center justify-between flex-wrap gap-2">
            <p className="text-[13px] font-semibold text-white">{logic.historical ? 'Khả dụng cuối tháng (ước tính)' : 'Khả dụng chi tiêu'}</p>
            {onToggle && (
              <button type="button" onClick={onToggle}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 min-h-11 text-xs font-bold text-white hover:bg-white/25">
                {showBalance ? <EyeOff size={16} /> : <Eye size={16} />}
                {toggleLabel}
              </button>
            )}
          </div>
          <p className="relative text-2xl sm:text-[28px] font-black tracking-tight break-all leading-tight">{logic.closingReady === false ? 'Đang đối chiếu…' : utils.formatVND(logic.spendableBal)}</p>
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
          amount={shownMoney(showBalance, logic.income)}
          compact={shownMoney(showBalance, logic.income, true)}
          detail={showBalance ? incomeDetail : '•••• so với tháng trước'}
          shortDetail={!showBalance ? '••••' : monthComparison?.ready ? deltaPhrase(monthComparison.incomeDelta, true) : '…'}
          icon={<ArrowUpRight size={18} className="text-white/90 shrink-0" />}
          onClick={onToggle}
        />
        <ColorStat
          tone="bg-[#EE5D50]"
          label="Chi tháng này"
          shortLabel="Chi"
          amount={shownMoney(showBalance, logic.expense)}
          compact={shownMoney(showBalance, logic.expense, true)}
          detail={showBalance ? expenseDetail : '•••• so với tháng trước'}
          shortDetail={!showBalance ? '••••' : monthComparison?.ready ? deltaPhrase(monthComparison.expenseDelta, true) : '…'}
          icon={<ArrowDownLeft size={18} className="text-white/90 shrink-0" />}
          onClick={onToggle}
        />
        <ColorStat
          tone="bg-[#E3940A]"
          label="Chênh lệch thu chi"
          shortLabel="Thu − chi"
          amount={shownMoney(showBalance, surplus)}
          compact={shownMoney(showBalance, surplus, true)}
          detail="Thu nhập trừ chi cá nhân trong tháng"
          shortDetail="Trong tháng"
          icon={<Landmark size={18} className="text-white/90 shrink-0" />}
          onClick={onToggle}
        />
      </div>
      <SalaryNotes picture={logic.salaryPicture} showBalance={showBalance} onReport={onReport} />
    </>
  );
}
