import { useState } from 'react';
import { PERSONAL_REFUND, refundSplit } from '../../logic/personalRefunds.js';
import { X } from 'lucide-react';
import { isSalary } from '../../logic/salaryPeriods.js';
import utils from '../../utils/format.js';
import { locksForWallet } from '../../logic/planningEntities.js';
import { goalAmountAfterUndo, goalsOnWallet, readGoalBalanceLink } from '../../logic/goalMovement.js';
import { isClosedAdvanceMonth, PASS_THROUGH_INCOME, splitReceipt, isEmergencyGoal, previewFundMovement } from '../../logic/salaryPicture.js';

function GoalSelect({ label, emptyLabel, goals, value, onChange, hint, hintTone }) {
  if (!goals.length) return null;
  return (
    <div className="space-y-1.5">
      <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">{label}</label>
      <select className="w-full p-4 bg-[#F4F7FE] rounded-2xl text-[10px] font-black outline-none cursor-pointer border-2 border-transparent focus:border-[#4318FF]/20" value={value || ''} onChange={onChange}>
        <option value="">{emptyLabel}</option>
        {goals.map((goal) => (
          <option key={goal.id} value={goal.id}>{goal.name} ({utils.formatVND(goal.amount)})</option>
        ))}
      </select>
      {hint && (
        <p className={`text-[10px] font-bold leading-relaxed ${hintTone === 'block' ? 'text-[#EE5D50]' : 'text-[#FFA800]'}`}>{hint}</p>
      )}
    </div>
  );
}

function goalActionHint(goals, goalId, amount, direction, previousLink) {
  if (!goalId) return null;
  const goal = (goals || []).find((item) => item.id === goalId);
  const value = Number(amount || 0);
  if (!goal || !value) return null;
  if (direction === 'increase') {
    return { tone: 'info', text: `Xác nhận sẽ cộng ${utils.formatVND(value)} vào ${goal.name}.` };
  }
  const room = goalAmountAfterUndo(goal, previousLink);
  if (value > room) {
    return { tone: 'block', text: `${goal.name} chỉ còn ${utils.formatVND(room)} để trừ.` };
  }
  return { tone: 'info', text: `Xác nhận sẽ trừ ${utils.formatVND(value)} khỏi ${goal.name}.` };
}

export default function TransactionModal(props) {
  const {
    editingTxId,
    formData,
    setFormData,
    categories,
    wallets,
    useLinkedWallet,
    setUseLinkedWallet,
    handleCloseModal,
    onSaveTransaction,
    isSavingTransaction,
    goals,
    walletBalances,
    currentLoans, receiptOptions = [], selectedAdvance,
  } = props;

  const [query, setQuery] = useState('');
  const isRefund = formData.type === 'INCOME' && formData.category === PERSONAL_REFUND;
  const isReceipt = !isClosedAdvanceMonth(formData) && formData.type === 'INCOME' && formData.category === PASS_THROUGH_INCOME;
  const matches = receiptOptions.filter(({transaction: row}) =>
    [row.note, row.category, row.wallet, utils.formatDisplayDate(row.date), row.amount, utils.formatVND(row.amount)]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const linked = isReceipt || isRefund;
  const refund = isRefund && selectedAdvance && refundSplit(formData.amount, selectedAdvance.remaining);
  const breakdown = refund ? { principal: refund.principal, commission: refund.extra, outstanding: refund.netCost }
    : selectedAdvance && splitReceipt(formData.amount, selectedAdvance.remaining);
  const chargedWallet = formData.type === 'INCOME'
    ? null
    : (formData.type === 'EXPENSE' && useLinkedWallet && formData.linkedWallet)
      ? formData.linkedWallet
      : formData.wallet;
  const chargedLocks = chargedWallet ? locksForWallet(goals, chargedWallet) : [];
  const chargedLocked = chargedLocks.reduce((sum, lock) => sum + lock.amount, 0);
  const chargedBalance = Number(walletBalances?.[chargedWallet] || 0);
  const expenseGoals = formData.type === 'EXPENSE' ? goalsOnWallet(goals, chargedWallet) : [];
  const sourceGoals = formData.type === 'TRANSFER' ? goalsOnWallet(goals, formData.wallet) : [];
  const destinationGoals = formData.type === 'TRANSFER' ? goalsOnWallet(goals, formData.toWallet) : [];
  const expenseGoalId = expenseGoals.some((goal) => goal.id === formData.goalId) ? formData.goalId : '';
  const fromGoalId = sourceGoals.some((goal) => goal.id === formData.fromGoalId) ? formData.fromGoalId : '';
  const toGoalId = destinationGoals.some((goal) => goal.id === formData.toGoalId) ? formData.toGoalId : '';
  const previousGoal = expenseGoals.find((goal) => goal.id === formData.originalTx?.goalId);
  const previousLink = readGoalBalanceLink(formData.originalTx, previousGoal);
  const historicalLink = expenseGoalId && expenseGoalId === previousGoal?.id && !previousLink.goalId;
  const expenseHint = historicalLink
    ? { tone: 'info', text: 'Giao dịch này thuộc lịch sử trước lần chỉnh số dư quỹ.' }
    : goalActionHint(expenseGoals, expenseGoalId, formData.amount, 'decrease', previousLink);
  const sourceHint = goalActionHint(sourceGoals, fromGoalId, formData.amount, 'decrease', null);
  const destinationHint = goalActionHint(destinationGoals, toGoalId, formData.amount, 'increase', null);
  const fund = goals.find((goal) => isEmergencyGoal(goal) && (goal.id === fromGoalId || goal.id === toGoalId));
  const movement = fund && currentLoans && (!formData.date || formData.date === utils.getLocalYMD()) && Number(formData.amount) > 0
    ? previewFundMovement(fund, currentLoans, Number(formData.amount) * (fund.id === fromGoalId ? -1 : 1))
    : null;
  const goalBlocked = expenseHint?.tone === 'block' || sourceHint?.tone === 'block';

  const switchType = (type, category) => {
    setQuery('');
    setFormData({
      ...formData,
      type,
      category,
      receiptExpenseId: '',
      goalId: '',
      fromGoalId: '',
      toGoalId: '',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111C44]/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
      <div className="bg-white w-full max-w-sm rounded-[32px] shadow-2xl p-6 sm:p-8 border border-gray-100 animate-in zoom-in-95 max-h-[92vh] overflow-y-auto custom-scrollbar overscroll-contain flex flex-col">

        <div className="flex justify-between items-center mb-6 flex-shrink-0">
          <h3 className="text-xs font-black text-[#1B2559] uppercase tracking-widest italic">
            {isRefund ? PERSONAL_REFUND : isReceipt ? 'Nhận lại tiền chi hộ' : editingTxId ? 'Cập nhật giao dịch' : formData.type === 'INCOME' ? 'Thêm thu nhập' : formData.type === 'EXPENSE' ? 'Ghi khoản chi' : 'Chuyển khoản nội bộ'}
          </h3>
          <button onClick={handleCloseModal} className="p-2.5 bg-gray-50 rounded-full text-gray-400 hover:text-gray-600 transition-all"><X size={18}/></button>
        </div>

        {!editingTxId && (
          <div className="flex bg-[#F4F7FE] p-1.5 rounded-[16px] mb-6">
            <button onClick={() => switchType('INCOME', categories?.INCOME?.[0] || '')} className={`flex-1 py-2.5 rounded-[12px] text-[9px] font-black uppercase tracking-widest transition-all ${formData.type === 'INCOME' ? 'bg-white shadow text-[#05CD99]' : 'text-gray-400'}`}>Thu</button>
            <button onClick={() => switchType('EXPENSE', categories?.EXPENSE?.[0] || '')} className={`flex-1 py-2.5 rounded-[12px] text-[9px] font-black uppercase tracking-widest transition-all ${formData.type === 'EXPENSE' ? 'bg-white shadow text-[#EE5D50]' : 'text-gray-400'}`}>Chi</button>
            <button onClick={() => switchType('TRANSFER', '')} className={`flex-1 py-2.5 rounded-[12px] text-[9px] font-black uppercase tracking-widest transition-all ${formData.type === 'TRANSFER' ? 'bg-white shadow text-[#4318FF]' : 'text-gray-400'}`}>Chuyển</button>
          </div>
        )}

        <div className="space-y-5">
          {!editingTxId && formData.type === 'INCOME' && !linked && (
            <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => switchType('INCOME', PERSONAL_REFUND)} className="rounded-xl bg-indigo-50 p-3 text-sm font-semibold text-[#4318FF]">Hoàn chi cá nhân</button>
            <button type="button" onClick={() => switchType('INCOME', PASS_THROUGH_INCOME)} className="w-full rounded-xl bg-[#F4F7FE] p-3 text-sm font-semibold text-[#4318FF]">Nhận lại tiền chi hộ</button>
            </div>
          )}
          {isSalary(formData) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs">Kỳ lương
                <input type="month" className="min-w-0 rounded-xl bg-[#F4F7FE] p-2" value={formData.salaryPeriod || ''}
                  onChange={(event) => setFormData({ ...formData, salaryPeriod: event.target.value })} />
              </label>
              <p className="text-xs text-slate-600 sm:col-span-2">Để trống để dùng tháng tiền về. Nếu nhận gộp, ghi từng phần với cùng ngày nhận.</p>
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">{linked ? 'Số tiền thực nhận (VND)' : 'Số tiền (VND)'}</label>
            <div className="relative">
              <input type="text" inputMode="numeric" className="w-full h-14 bg-[#F4F7FE] rounded-2xl px-6 text-3xl font-black text-[#2B3674] outline-none border-2 border-transparent focus:border-[#4318FF]/20 transition-all" placeholder="0" autoFocus value={utils.formatInputNumber(formData.amount)} onChange={e => setFormData({...formData, amount: utils.parseInputNumber(e.target.value)})} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">Nội dung</label>
            <input type="text" className="w-full p-4 bg-[#F4F7FE] rounded-2xl font-black text-xs text-[#2B3674] outline-none border-2 border-transparent focus:border-[#4318FF]/20" placeholder={formData.type === 'TRANSFER' ? 'Mượn quỹ, trả quỹ, chuyển ví…' : 'Mua sắm, ăn sáng...'} value={formData.note || ''} onChange={e => setFormData({...formData, note: e.target.value})} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">{formData.type === 'TRANSFER' ? 'Từ ví' : 'Nguồn tiền'}</label>
              <select className="w-full p-4 bg-[#F4F7FE] rounded-2xl text-[10px] font-black outline-none cursor-pointer border-2 border-transparent focus:border-[#4318FF]/20" value={formData.wallet || wallets[0]} onChange={e => setFormData({...formData, wallet: e.target.value, fromGoalId: '', goalId: (formData.type === 'EXPENSE' && useLinkedWallet && formData.linkedWallet) ? formData.goalId : ''})}>
                {(wallets || []).map(w => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>
            {formData.type === 'TRANSFER' ? (
              <div className="space-y-1.5">
                <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">Đến ví</label>
                <select className="w-full p-4 bg-[#F4F7FE] rounded-2xl text-[10px] font-black outline-none cursor-pointer border-2 border-transparent focus:border-[#4318FF]/20" value={formData.toWallet || ''} onChange={e => setFormData({...formData, toWallet: e.target.value, toGoalId: ''})}>
                  <option value="">Chọn...</option>
                  {(wallets || []).filter(w => w !== formData.wallet).map(w => <option key={w} value={w}>{w}</option>)}
                </select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">Danh mục</label>
                <select className="w-full p-4 bg-[#F4F7FE] rounded-2xl text-[10px] font-black outline-none cursor-pointer border-2 border-transparent focus:border-[#4318FF]/20" value={formData.category || ''} onChange={e => { setQuery(''); setFormData({...formData, category: e.target.value, receiptExpenseId: ''}); }}>
                  {(categories[formData.type === 'INCOME' ? 'INCOME' : 'EXPENSE'] || []).filter(c => c !== 'Hoàn tiền mua hàng' || formData.category === c).map(c => <option key={c} value={c}>{c === PASS_THROUGH_INCOME ? 'Nhận lại tiền chi hộ' : c}</option>)}
                </select>
              </div>
            )}
          </div>

          {linked && (
            <div className="space-y-3 rounded-2xl border border-slate-200 p-4 text-sm text-[#1B2559]">
              {receiptOptions.length > 0 && <input type="search" placeholder="Tìm theo nội dung, ngày, số tiền" aria-label="Tìm khoản chi"
                className="w-full rounded-xl bg-[#F4F7FE] p-3 text-xs" value={query}
                onChange={event => {
                  setQuery(event.target.value);
                  if (selectedAdvance) setFormData({ ...formData, receiptExpenseId: '' });
                }} />}
              {query && !matches.length && <p>Không tìm thấy khoản chi phù hợp.</p>}
              <label className="grid gap-2 font-semibold">{isRefund ? 'Khoản chi gốc' : 'Khoản đã chi hộ'}
                <select className="min-w-0 w-full rounded-xl bg-[#F4F7FE] p-3 text-xs" value={selectedAdvance?.transaction.id || ''}
                  onChange={event => setFormData({ ...formData, receiptExpenseId: event.target.value })}>
                  <option value="">Chọn khoản cần nhận lại</option>
                  {matches.map(({transaction: row, remaining}) => <option key={row.id} value={row.id}>
                    {utils.formatDisplayDate(row.date)} · {row.note || row.category} · {row.wallet} · {utils.formatVND(remaining)}
                  </option>)}
                </select>
              </label>
              {!receiptOptions.length && <p>{isRefund ? 'Chưa có khoản chi phù hợp đến ngày đã chọn.' : 'Chưa tìm thấy khoản chờ nhận đến ngày đã chọn.'}</p>}
              {breakdown && <>
                <p className="text-xs text-slate-600">{selectedAdvance.transaction.note || selectedAdvance.transaction.category} · {selectedAdvance.transaction.linkedWallet || selectedAdvance.transaction.wallet}</p>
                {[
                  [isRefund ? 'Đã chi' : 'Đã ứng', selectedAdvance.transaction.amount], ['Đã nhận trước đó', selectedAdvance.received],
                  ['Hoàn gốc lần này', breakdown.principal], [isRefund ? 'Thu nhập bổ sung' : 'Hoa hồng', breakdown.commission], [isRefund ? 'Bạn tự chi' : 'Còn phải thu', breakdown.outstanding],
                ].map(([label, amount]) => <div key={label} className="flex justify-between gap-2"><span>{label}</span><strong>{utils.formatVND(amount)}</strong></div>)}
                {isRefund && <p className="text-xs text-slate-600">{selectedAdvance.transaction.date.slice(0,7) === (formData.date || utils.getLocalYMD()).slice(0,7)
                  ? 'Giảm chi trong tháng theo danh mục gốc.' : 'Giữ nguyên chi tháng trước. Tiền hoàn vào ví tháng này.'} Chỉ phần dư tính vào thu nhập.</p>}
                {!isRefund && !!breakdown.commission && <p className="text-xs text-slate-600">Phần dư tính là hoa hồng. Không nhập thêm một giao dịch thu.</p>}
              </>}
            </div>
          )}
          {formData.type !== 'TRANSFER' && <p className="text-xs text-slate-600">{({
            'Chi hộ': 'Bạn ứng tiền trước. Khi được trả, chọn Thu → Thu nợ/Hoàn ứng.',
            'Thu nợ/Hoàn ứng': 'Nhập toàn bộ số tiền thực nhận và chọn ví nhận tiền.',
            'Thu hộ': 'Tiền người khác nhờ giữ. Khi giao lại, chọn Chi → Trả tiền thu hộ.',
            'Trả tiền thu hộ': 'Giao lại tiền đã nhận hộ. Không tính vào chi tiêu cá nhân.',
            'Hoàn tiền mua hàng': 'Khoản hoàn cũ chưa gắn giao dịch. Chọn Hoàn chi cá nhân để liên kết khoản chi gốc.',
            'Hoa hồng': 'Chỉ dùng cho hoa hồng riêng, chưa tính trong khoản nhận lại.',
          })[formData.category]}</p>}
          {chargedLocked > 0 && (
            <p className="text-[10px] font-bold text-[#FFA800] leading-relaxed">
              {chargedWallet} đang khóa {chargedLocks.map((lock) => `${lock.name} ${utils.formatVND(lock.amount)}`).join(', ')}. Còn chi được {utils.formatVND(chargedBalance - chargedLocked)}.
            </p>
          )}

          {formData.type === 'EXPENSE' && (
            <div className="space-y-2 bg-[#F4F7FE] p-3 rounded-2xl border border-gray-100">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="w-4 h-4 rounded text-[#4318FF] focus:ring-0" checked={useLinkedWallet} onChange={(e) => { setUseLinkedWallet(e.target.checked); setFormData({ ...formData, goalId: '' }); }} />
                <span className="text-[10px] font-bold text-[#1B2559] uppercase">Trừ tiền thực tế từ nguồn khác?</span>
              </label>
              {useLinkedWallet && (
                <div className="pl-6 pt-1 animate-in slide-in-from-top-1">
                  <p className="text-[9px] text-gray-400 mb-1 italic">Chọn ví để trừ tiền thực tế:</p>
                  <select className="w-full p-3 bg-white rounded-xl text-[10px] font-black outline-none border-2 border-transparent focus:border-[#4318FF]/20" value={formData.linkedWallet || ''} onChange={e => setFormData({...formData, linkedWallet: e.target.value, goalId: ''})}>
                    <option value="">Chọn...</option>
                    {(wallets || []).filter(w => w !== formData.wallet).map(w => <option key={w} value={w}>{w}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}

          <GoalSelect
            label="Trừ từ mục tiêu"
            emptyLabel="Không trừ mục tiêu"
            goals={expenseGoals}
            value={expenseGoalId}
            onChange={(e) => setFormData({ ...formData, goalId: e.target.value })}
            hint={expenseHint?.text}
            hintTone={expenseHint?.tone}
          />
          <GoalSelect
            label="Trừ từ mục tiêu"
            emptyLabel="Không trừ mục tiêu"
            goals={sourceGoals}
            value={fromGoalId}
            onChange={(e) => setFormData({ ...formData, fromGoalId: e.target.value })}
            hint={movement && fund.id === fromGoalId && movement.balance >= 0 ? null : sourceHint?.text}
            hintTone={sourceHint?.tone}
          />
          <GoalSelect
            label="Cộng vào mục tiêu"
            emptyLabel="Không cộng vào mục tiêu"
            goals={destinationGoals}
            value={toGoalId}
            onChange={(e) => setFormData({ ...formData, toGoalId: e.target.value })}
            hint={movement && fund.id === toGoalId ? null : destinationHint?.text}
            hintTone={destinationHint?.tone}
          />
          {movement && movement.balance >= 0 && (
            <div role="status" className="rounded-xl bg-indigo-50 p-3 text-sm text-slate-700 tabular-nums">
              <p>Quỹ sau khi chuyển <strong>{utils.formatVND(movement.balance)}</strong></p>
              <p className="mt-1 font-bold text-[#4318FF]">
                {movement.remaining > 0 ? `Còn nợ ${utils.formatVND(movement.remaining)}`
                  : movement.owed > 0 ? 'Đã trả đủ quỹ' : 'Không còn nợ quỹ'}
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">Thời gian</label>
            <input type="date" className="w-full p-4 bg-[#F4F7FE] rounded-2xl text-[10px] font-black outline-none border-2 border-transparent focus:border-[#4318FF]/20" value={formData.date || utils.getLocalYMD()} onChange={e => setFormData({...formData, date: e.target.value})} />
          </div>

          <button onClick={onSaveTransaction} disabled={goalBlocked || isSavingTransaction || (linked && !selectedAdvance)} className={`w-full py-5 rounded-2xl font-black text-[10px] text-white shadow-xl uppercase tracking-[0.3em] active:scale-95 transition-all mt-4 disabled:opacity-40 disabled:cursor-not-allowed ${editingTxId ? 'bg-[#05CD99]' : formData.type === 'INCOME' ? 'bg-[#05CD99]' : formData.type === 'EXPENSE' ? 'bg-[#EE5D50]' : 'bg-[#4318FF]'}`}>
            {isSavingTransaction ? 'Đang lưu...' : editingTxId ? 'Lưu thay đổi' : 'Xác nhận giao dịch'}
          </button>
        </div>
      </div>
    </div>
  );
}
