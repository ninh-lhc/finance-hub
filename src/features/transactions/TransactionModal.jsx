import { sortedCategories } from '../../logic/walletCategoryEntities.js';
import { categoryHint, expensePrompt, suggestExpenses } from '../../logic/expenseSuggestions.js';
import { useState } from 'react';
import { PERSONAL_REFUND } from '../../logic/personalRefunds.js';
import { X } from 'lucide-react';
import { isSalary, budgetMonth, salaryFields } from '../../logic/salaryPeriods.js';
import utils from '../../utils/format.js';
import { locksForWallet } from '../../logic/planningEntities.js';
import { goalAmountAfterUndo, goalsOnWallet, readGoalBalanceLink } from '../../logic/goalMovement.js';
import { isClosedAdvanceMonth, PASS_THROUGH_INCOME, PASS_THROUGH_EXPENSE, isEmergencyGoal, previewFundMovement } from '../../logic/salaryPicture.js';

const categoryLabel = name => name === PERSONAL_REFUND ? 'Nhận lại tiền' : name;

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
    editingTxId, childCategory,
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
    currentLoans, receiptOptions = [], receiptPlan,
  } = props;

  const [query, setQuery] = useState('');
  const suggestions = formData.type === 'EXPENSE'
    ? suggestExpenses(formData.note, categories.EXPENSE || [], childCategory) : [];
  const prompt = formData.type === 'EXPENSE' ? expensePrompt(formData.note, suggestions) : '';
  const chooseCategory = category => {
    setQuery('');
    setFormData({ ...formData, category, receiptExpenseId: '', picks: [] });
  };
  const salaryDate = formData.date || utils.getLocalYMD();
  const advanceSalary = isSalary(formData) && budgetMonth(formData) > salaryDate.slice(0, 7);
  const allocation = advanceSalary && salaryFields({ ...formData, date: salaryDate });
  const isRefund = formData.type === 'INCOME' && formData.category === PERSONAL_REFUND;
  const isReceipt = !isClosedAdvanceMonth(formData) && formData.type === 'INCOME' && formData.category === PASS_THROUGH_INCOME;
  const matches = receiptOptions.filter(({transaction: row}) =>
    [row.note, row.category, row.wallet, utils.formatDisplayDate(row.date), row.amount, utils.formatVND(row.amount)]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const linked = isReceipt || isRefund;
  const lines = receiptPlan?.lines || [];
  const selected = new Set(lines.map(line => line.id));
  function updatePicks(picks) {
    setFormData({ ...formData, picks, receiptExpenseId: '' });
  }
  function toggle(id) {
    const picks = (formData.picks ?? lines.map(line => ({id: line.id}))).filter(line => line.id !== id);
    if (!selected.has(id)) picks.push({ id });
    updatePicks(picks);
  }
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
      receiptExpenseId: '', picks: [],
      goalId: '',
      fromGoalId: '',
      toGoalId: '',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111C44]/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
      <div className="transaction-form bg-white w-full max-w-sm rounded-[32px] shadow-2xl p-6 sm:p-8 border border-gray-100 animate-in zoom-in-95 max-h-[92dvh] overflow-y-auto custom-scrollbar overscroll-contain flex flex-col">

        <div className="flex justify-between items-center mb-6 flex-shrink-0">
          <h3 className="text-xs font-black text-[#1B2559] uppercase tracking-widest italic">
            {linked ? 'Nhận lại tiền' : editingTxId ? 'Cập nhật giao dịch' : formData.type === 'INCOME' ? 'Thêm thu nhập' : formData.type === 'EXPENSE' ? 'Ghi khoản chi' : 'Chuyển khoản nội bộ'}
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
            <button type="button" onClick={() => switchType('INCOME', PERSONAL_REFUND)} className="w-full rounded-xl bg-indigo-50 p-3 text-sm font-semibold text-[#4318FF]">
              Nhận lại tiền
              <span className="block text-xs font-normal">Chi hộ · Hoàn chi cá nhân</span>
            </button>
          )}
          {isSalary(formData) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs">Kỳ lương
                <input type="month" className="min-w-0 rounded-xl bg-[#F4F7FE] p-2" value={formData.salaryPeriod || ''}
                  onChange={(event) => setFormData({ ...formData, salaryPeriod: event.target.value, salaryBudgetMonth: '', salaryMode: 'hold', salaryEarly: '' })} />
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

          {advanceSalary && (
            <div className="space-y-2 rounded-2xl bg-[#F4F7FE] p-3 text-xs">
              <label className="grid gap-2 font-bold">Lương nhận trước
                <select className="rounded-xl bg-white p-3" value={formData.salaryMode || 'hold'}
                  onChange={e => setFormData({ ...formData, salaryMode: e.target.value })}>
                  <option value="hold">Giữ toàn bộ cho đúng kỳ</option>
                  <option value="part">Sử dụng trước một phần</option>
                  <option value="all">Dùng hết trong tháng nhận</option>
                </select>
              </label>
              {formData.salaryMode === 'part' && <label className="grid gap-2">Số dùng trước trong tháng nhận
                <input className="w-full rounded-xl bg-white p-3 font-bold" inputMode="numeric"
                  value={utils.formatInputNumber(formData.salaryEarly)} placeholder="0"
                  onChange={e => setFormData({ ...formData, salaryEarly: utils.parseInputNumber(e.target.value) })} />
              </label>}
              {allocation ? <p>Giữ đến 01/{budgetMonth(formData).split('-').reverse().join('/')} · <strong>{utils.formatVND(Number(formData.amount || 0) - allocation.salaryUsage[salaryDate.slice(0, 7)])}</strong></p>
                : <p className="expense-ink">Nhập số dùng trước lớn hơn 0 và nhỏ hơn tiền lương.</p>}
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">Nội dung</label>
            <input type="text" className="w-full p-4 bg-[#F4F7FE] rounded-2xl font-black text-xs text-[#2B3674] outline-none border-2 border-transparent focus:border-[#4318FF]/20" placeholder={formData.type === 'TRANSFER' ? 'Mượn quỹ, trả quỹ, chuyển ví…' : linked ? 'Ghi chú (nếu có)' : 'Mua sắm, ăn sáng...'} value={formData.note || ''} onChange={e => setFormData({...formData, note: e.target.value})} />
            {prompt && <p className="px-1 pt-1 text-xs leading-5 text-slate-500">{prompt}</p>}
            {suggestions.length > 0 && (
              <div role="group" aria-label="Gợi ý danh mục" className="grid gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-slate-500">Gợi ý theo nội dung · Bấm để chọn</span>
                {suggestions.map(name => {
                  const selected = name === formData.category;
                  return (
                    <button key={name} type="button" aria-pressed={selected} disabled={isSavingTransaction}
                      onClick={() => chooseCategory(name)}
                      className={`min-h-9 w-full break-words rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${selected
                        ? 'bg-[#4318FF] border-transparent text-white'
                        : 'bg-[#F4F7FE] text-[#4318FF] border-transparent hover:border-indigo-400'}`}>
                      <span>{selected && <span aria-hidden="true">✓ </span>}{name}</span>
                      <span className="block mt-1 text-[11px] leading-4 font-normal">{categoryHint(name, childCategory)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">{formData.type === 'TRANSFER' ? 'Từ ví' : linked ? 'Ví nhận' : 'Nguồn tiền'}</label>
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
                <select className="w-full p-4 bg-[#F4F7FE] rounded-2xl text-[10px] font-black outline-none cursor-pointer border-2 border-transparent focus:border-[#4318FF]/20" value={linked ? PERSONAL_REFUND : formData.category || ''} onChange={e => chooseCategory(e.target.value)}>
                  {sortedCategories((categories[formData.type === 'INCOME' ? 'INCOME' : 'EXPENSE'] || []).filter(c => !['Hoàn tiền mua hàng', PASS_THROUGH_INCOME].includes(c) || (!linked && formData.category === c)), categoryLabel).map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}
                </select>
              </div>
            )}
          </div>

          {formData.type === 'EXPENSE' && (
            <details className="text-xs text-slate-500">
              <summary className="cursor-pointer font-bold text-[#4318FF]">Phân biệt danh mục</summary>
              <div className="mt-2 max-h-56 overflow-y-auto overscroll-contain custom-scrollbar">
                {sortedCategories(categories.EXPENSE || []).map(name => (
                  <button key={name} type="button" disabled={isSavingTransaction}
                    aria-pressed={name === formData.category}
                    className="block w-full rounded-xl px-3 py-2 text-left hover:bg-[#F4F7FE]"
                    onClick={event => {
                      const guide = event.currentTarget.closest('details');
                      chooseCategory(name);
                      guide.open = false;
                      guide.querySelector('summary').focus();
                    }}>
                    <strong className="block text-[#1B2559]">{name === formData.category && '✓ '}{name}</strong>
                    <span className="block mt-1 leading-4">{categoryHint(name, childCategory)}</span>
                  </button>
                ))}
              </div>
            </details>
          )}

          {linked && (
            <div className="space-y-3 rounded-2xl border border-slate-200 p-4 text-sm text-[#1B2559]">
              <strong>Chọn một hoặc nhiều khoản chi</strong>
              <input type="search" placeholder="Tìm nội dung, ngày, số tiền…" aria-label="Tìm khoản chi"
                className="w-full rounded-xl bg-[#F4F7FE] p-3 text-xs" value={query}
                onChange={event => setQuery(event.target.value)} />
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-200">
                {!matches.length && <p className="text-xs">Không tìm thấy khoản chi phù hợp.</p>}
                {matches.map(({transaction: row, remaining}) => (
                  <label key={row.id} className="flex cursor-pointer items-center gap-2 py-2 text-xs">
                    <input type="checkbox" className="size-4 shrink-0 accent-indigo-600" checked={selected.has(row.id)} onChange={() => toggle(row.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold break-words">{row.note || row.category}</span>
                      <span className="text-slate-500">{utils.formatDisplayDate(row.date)} · {row.linkedWallet || row.wallet}</span>
                    </span>
                    <span className="text-right font-semibold">{utils.formatVND(remaining)}
                      <span className={row.category === PASS_THROUGH_EXPENSE ? 'block text-indigo-600' : 'block text-teal-600'}>
                        {row.category === PASS_THROUGH_EXPENSE ? 'Chi hộ' : 'Cá nhân'}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {!!lines.length && <div className="space-y-2 border-t border-slate-200 pt-3 text-xs">
                <div className="flex justify-between font-bold"><span>Đã chọn · {lines.length} khoản</span>{utils.formatVND(receiptPlan.capacity)}</div>
                {lines.map(({id, amount, item, advance}) => (
                  <div key={id} className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2">
                    <div className="w-full min-w-0 break-words">
                      {item?.transaction.note || item?.transaction.category || 'Không còn hợp lệ'}
                      {item && amount !== item.remaining && <p className="text-slate-500">{amount > item.remaining ? 'Vượt số còn lại' : advance ? 'Còn phải thu' : 'Bạn tự chi'} {utils.formatVND(Math.abs(item.remaining - amount))}</p>}
                    </div>
                    <input inputMode="numeric" aria-label={'Nhận lại cho ' + (item?.transaction.note || id)}
                      className="w-24 min-w-0 flex-1 rounded-lg bg-[#F4F7FE] p-2 text-right font-semibold"
                      value={utils.formatInputNumber(amount || "")} onChange={event => updatePicks(lines.map(line => ({
                        id: line.id, amount: line.id === id ? utils.parseInputNumber(event.target.value) : line.amount
                      })))} />
                    {receiptPlan.difference < 0 && amount + receiptPlan.difference > 0 && (
                      <button type="button" className="text-indigo-600 font-semibold min-h-10" onClick={() => updatePicks(lines.map(line => ({
                        id: line.id, amount: line.amount + (line.id === id ? receiptPlan.difference : 0)
                      })))}>Trừ thiếu</button>
                    )}
                    <button type="button" aria-label="Bỏ chọn" className="min-h-10 min-w-9 text-lg" onClick={() => toggle(id)}>×</button>
                  </div>
                ))}
                {receiptPlan.valid ? <>
                  {[['Nhận lại chi hộ', true], ['Hoàn chi cá nhân', false]].map(([label, advance]) => {
                    const sum = lines.reduce((n,l) => l.advance === advance ? n + l.amount : n, 0);
                    return sum > 0 && <div key={label} className="flex justify-between"><span>{label}</span><strong>{utils.formatVND(sum)}</strong></div>;
                  })}
                  {receiptPlan.extra > 0 && <p className="font-bold text-teal-600">Thu nhập thêm +{utils.formatVND(receiptPlan.extra)}</p>}
                  <p className="font-bold">Vào ví {formData.wallet || wallets[0]} · {utils.formatVND(formData.amount)}</p>
                </> : <p role="alert" className="text-orange-600">{!Number(formData.amount) ? 'Nhập tổng tiền thực nhận.' :
                  receiptPlan.difference ? (receiptPlan.difference < 0 ? 'Chọn “Trừ thiếu” hoặc sửa số tiền từng khoản. Thiếu ' : 'Cần phân bổ thêm ') + utils.formatVND(Math.abs(receiptPlan.difference)) :
                  'Kiểm tra số tiền từng khoản hoặc bỏ chọn khoản không hợp lệ.'}</p>}
              </div>}
            </div>
          )}
          {formData.type !== 'TRANSFER' && <p className="text-xs text-slate-600">{({
            'Chi hộ': 'Bạn ứng tiền trước. Khi được trả, chọn Thu → Nhận lại tiền.',
            'Thu nợ/Hoàn ứng': 'Nhập toàn bộ số tiền thực nhận và chọn ví nhận tiền.',
            'Thu hộ': 'Tiền người khác nhờ giữ. Khi giao lại, chọn Chi → Trả tiền thu hộ.',
            'Trả tiền thu hộ': 'Giao lại tiền đã nhận hộ. Không tính vào chi tiêu cá nhân.',
            'Hoàn tiền mua hàng': 'Khoản hoàn cũ chưa gắn giao dịch. Chọn Nhận lại tiền để liên kết khoản chi gốc.',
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

          <button onClick={onSaveTransaction} disabled={(advanceSalary && !allocation) || goalBlocked || isSavingTransaction || (linked && !receiptPlan?.valid)} className={`w-full py-5 rounded-2xl font-black text-[10px] text-white shadow-xl uppercase tracking-[0.3em] active:scale-95 transition-all mt-4 disabled:opacity-40 disabled:cursor-not-allowed ${editingTxId ? 'bg-[#05CD99]' : formData.type === 'INCOME' ? 'bg-[#05CD99]' : formData.type === 'EXPENSE' ? 'bg-[#EE5D50]' : 'bg-[#4318FF]'}`}>
            {isSavingTransaction ? 'Đang lưu...' : editingTxId ? 'Lưu thay đổi' : 'Xác nhận giao dịch'}
          </button>
        </div>
      </div>
    </div>
  );
}
