import utils from '../../utils/format.js';

export default function SalaryNotes({ picture, showBalance = true, onReport, hideAdvances = false }) {
  if (!picture) return null;
  const rows = [
    ...(!hideAdvances ? [
      ['Chi hộ trong kỳ', picture.helped],
      ['Đã thu gốc trong kỳ', picture.matched],
      ['Tiền nhận chưa đối chiếu', picture.unmatchedReimbursement, onReport],
      [picture.held < 0 ? 'Trả vượt tiền thu hộ' : 'Đang giữ hộ', Math.abs(picture.held || 0)],
    ] : []),
    ['Hoa hồng', picture.commission],
    ['Đã mượn quỹ', picture.fundBorrow],
    ['Đã trả quỹ', picture.repaid],
    ['Còn nợ quỹ khẩn cấp', picture.outstandingBorrow],
  ];
  if (!onReport && !hideAdvances) rows.push(['Còn phải thu cuối kỳ', picture.outstandingAdvances ?? picture.unreimbursed]);
  const visible = rows.filter(([, amount]) => amount > 0);
  if (!visible.length) return null;
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-3 rounded-2xl border border-slate-100 bg-white px-5 py-4 text-sm text-[#1B2559]">
      {visible.map(([label, value, action]) => (
        <div key={label} className="min-w-32 flex-1">
          <p className="mb-1 text-xs text-slate-600">{label}</p>
          <strong className="tabular-nums">{showBalance ? utils.formatVND(value) : '••••'}</strong>
          {action && <button type="button" onClick={action} className="ml-2 text-xs font-semibold text-[#4318FF] underline">Báo cáo</button>}
        </div>
      ))}
      {picture.repaid > 0 && picture.outstandingBorrow === 0 && <span className="self-center text-sm font-semibold text-emerald-600">Đã trả đủ quỹ</span>}
    </div>
  );
}
