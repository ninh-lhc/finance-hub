import utils from '../../utils/format.js';

function MiniStat({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
      <p className="text-sm font-black text-[#1B2559] tabular-nums break-words">{value}</p>
    </div>
  );
}

function FlowRow({ item, title, detail, amount, tone, onOpen }) {
  return (
    <button type="button" onClick={() => onOpen(item.transaction)} className="w-full flex items-center gap-3 py-2.5 text-left bg-transparent border-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[#1B2559] truncate">{title}</p>
        <p className="text-xs text-slate-400 mt-0.5 truncate">{detail}</p>
      </div>
      <span className={`text-sm font-semibold tabular-nums shrink-0 ${tone}`}>{amount}</span>
    </button>
  );
}

function rowDetail(item) {
  return [utils.formatDisplayDate(item.date), item.wallet, item.note].filter(Boolean).join(' · ');
}

function ReceiptLink({ item, onMatchReimbursement }) {
  if (!onMatchReimbursement || !item.id || (!item.linkedExpenseKey && !item.candidates?.some(expense => expense.id))) return null;
  return (
    <select
      aria-label="Chọn giao dịch chi hộ để đối chiếu"
      value={item.linkedExpenseKey || ''}
      className="mb-2 w-full rounded-lg border border-slate-200 p-2 text-sm"
      onChange={({ target }) => {
        const expense = item.candidates.find(({ id }) => id === target.value);
        if (expense || !target.value) onMatchReimbursement(item.transaction, expense || null);
      }}
    >
      <option value="">Chưa chọn khoản chi hộ</option>
      {item.linkedExpenseKey && !item.candidates.some(({ id }) => id === item.linkedExpenseKey) && (
        <option value={item.linkedExpenseKey}>Liên kết đã lưu · khoản chi không còn trong danh sách chờ</option>
      )}
      {item.candidates.filter((expense) => expense.id).map((expense) => (
        <option key={expense.id} value={expense.id}>
          {utils.formatDisplayDate(expense.date)} · {utils.formatVND(expense.amount)} · {expense.note || expense.wallet}
        </option>
      ))}
    </select>
  );
}

function AdvanceRow({ item, onOpen, onMatchReimbursement }) {
  const received = item.amount - item.remaining;
  const status = item.settled ? 'Tháng đã chốt' : !item.remaining ? 'Đã nhận đủ' : received ? 'Đã nhận một phần' : 'Chưa nhận';
  return (
    <div className="py-3 text-sm">
      <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => onOpen(item.transaction)}>
        <span className="min-w-0 break-words">
          <strong>{item.note || 'Chi hộ'}</strong>
          <span className="block text-xs text-slate-500 mt-1">{utils.formatDisplayDate(item.date)} · {item.wallet}{item.fromFund && ' · Từ quỹ'}</span>
        </span>
        <span className="text-right shrink-0 tabular-nums">
          <strong>{utils.formatVND(item.amount)}</strong>
          <span className={item.remaining ? 'block text-xs text-amber-600' : 'block text-xs text-emerald-600'}>{status}</span>
        </span>
      </button>
      {!!item.remaining && <p className="text-xs mt-2">Đã nhận {utils.formatVND(received)} · Còn thiếu <strong>{utils.formatVND(item.remaining)}</strong></p>}
      {item.payments.map(({ receipt, amount }, index) => (
        <details key={receipt.id || index} className="mt-2 border-l-2 border-emerald-400 pl-3 text-xs">
          <summary className="cursor-pointer">Nhận lại {utils.formatVND(amount)} · {utils.formatDisplayDate(receipt.date)} · {receipt.wallet}</summary>
          <button type="button" className="py-2 text-left underline" onClick={() => onOpen(receipt.transaction.sourceReceipt || receipt.transaction)}>
            Xem phiếu nhận {utils.formatVND(receipt.transaction.sourceReceipt?.amount ?? receipt.amount)}
            {!!receipt.commission && ' · Hoa hồng cả phiếu ' + utils.formatVND(receipt.commission)}
          </button>
          {!receipt.pending && <ReceiptLink item={receipt} onMatchReimbursement={onMatchReimbursement} />}
        </details>
      ))}
    </div>
  );
}

export default function FlowDetails({ picture, flow, onOpen, onMatchReimbursement }) {
  if (!picture || !flow) return null;
  const hasHelped = picture.held || picture.collected || picture.returned || picture.outstandingAdvances || picture.helped > 0 || picture.reimbursement > 0;
  const hasFund = picture.outstandingBorrow > 0 || picture.fundBorrow > 0 || picture.repaid > 0
    || flow.transfers.length > 0 || flow.spends.length > 0;
  if (!hasHelped && !hasFund) return null;

  const owed = picture.outstandingBorrow ?? Math.max(0, picture.fundBorrow - picture.repaid);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-stretch">
      <section className="lg:col-span-3 bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 min-w-0">
        <h3 className="text-base font-semibold text-[#1B2559] mb-4">Chi hộ và thu hộ</h3>
        {!!(picture.collected || picture.returned || picture.held) && <p className="mb-3 text-sm">
          Thu hộ {utils.formatVND(picture.collected)} · Đã giao lại {utils.formatVND(picture.returned)} · {picture.held < 0 ? 'Trả vượt tiền thu hộ' : 'Đang giữ hộ'} (tất cả ví) {utils.formatVND(Math.abs(picture.held))}
        </p>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <MiniStat label="Chi hộ trong kỳ" value={utils.formatVND(picture.helped)} />
          <MiniStat label="Đã thu gốc trong kỳ" value={utils.formatVND(picture.matched)} />
          <MiniStat label="Còn phải thu cuối kỳ · tất cả ví" value={utils.formatVND(picture.outstandingAdvances)} />
        </div>
        {!!picture.unmatchedReimbursement && <p className="mb-3 text-sm text-amber-600">
          Đã nhận {utils.formatVND(picture.unmatchedReimbursement)} chưa đối chiếu. Số này chưa trừ vào khoản phải thu.
        </p>}
        {flow.separateReceipts.map((item, i) => (
          <div key={item.id || i} className="border-b border-slate-100">
            <FlowRow item={item} title={item.pending ? 'Chờ đối chiếu' : item.allocations.length ? 'Thu gốc từ kỳ khác hoặc ví khác' : 'Thu hồi gốc theo tổng tháng đã chốt'}
              detail={rowDetail(item)} amount={utils.formatVND(item.pending || item.outside)} tone="text-slate-600"
              onOpen={row => onOpen(row.sourceReceipt || row)} />
            {!!item.pending && !!item.outside && <p className="text-xs">Đã thu gốc ngoài danh sách {utils.formatVND(item.outside)}</p>}
            <ReceiptLink item={item} onMatchReimbursement={onMatchReimbursement} />
          </div>
        ))}
        {!!flow.helped.length && <h4 className="mt-4 text-xs font-bold uppercase tracking-wide">Các khoản ứng trong kỳ</h4>}
        <div className="divide-y divide-slate-100">
          {flow.helped.map((item, i) => (
            <AdvanceRow key={item.id || i} item={item} onOpen={onOpen} onMatchReimbursement={onMatchReimbursement} />
          ))}
        </div>
        {!flow.helped.length && <p className="text-sm text-slate-500">Không phát sinh chi hộ trong kỳ này.</p>}
      </section>

      <section className="lg:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 min-w-0">
        <h3 className="text-base font-semibold text-[#1B2559] mb-4">Quỹ khẩn cấp</h3>
        <div className="grid grid-cols-2 gap-3 mb-4">
          <MiniStat label="Đã mượn" value={utils.formatVND(picture.fundBorrow)} />
          <MiniStat label="Chi trực tiếp từ quỹ" value={utils.formatVND(flow.spent)} />
          <MiniStat label="Đã trả" value={utils.formatVND(picture.repaid)} />
          <MiniStat label={owed ? 'Còn nợ' : 'Đã trả đủ'} value={utils.formatVND(owed)} />
        </div>
        {flow.transfers.length === 0 && flow.spends.length === 0 && flow.repayments.length === 0 ? (
          <p className="text-sm text-slate-400">Không có khoản mượn quỹ trong kỳ này.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {flow.transfers.map((item) => (
              <FlowRow
                key={item.id || `${item.date}-out-${item.amount}`}
                item={item}
                title={item.toWallet ? `Chuyển sang ${item.toWallet}` : 'Chuyển từ quỹ'}
                detail={rowDetail(item)}
                amount={utils.formatVND(item.amount)}
                tone="text-[#1B2559]"
                onOpen={onOpen}
              />
            ))}
            {flow.spends.map((item) => (
              <FlowRow
                key={item.id || `${item.date}-spend-${item.amount}-${item.note}`}
                item={item}
                title={item.category || 'Chi từ quỹ'}
                detail={rowDetail(item)}
                amount={`-${utils.formatVND(item.amount)}`}
                tone="expense-ink"
                onOpen={onOpen}
              />
            ))}
            {flow.repayments.map((item) => (
              <FlowRow
                key={item.id || `${item.date}-repay-${item.amount}`}
                item={item}
                title="Trả về quỹ"
                detail={rowDetail(item)}
                amount={utils.formatVND(item.amount)}
                tone="text-[#157A45]"
                onOpen={onOpen}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
