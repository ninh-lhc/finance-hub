import { useId, useState } from 'react';
import { Settings2, ChevronDown, House, PiggyBank, TrendingUp, GraduationCap, Sparkles, Gift, TriangleAlert } from 'lucide-react';
import utils from '../../utils/format.js';
import { SIX_JARS, missingJarIdeas, suggestJarSettings } from '../../logic/sixJars.js';

const field = 'min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm';

const jarIcons = {
  needs: House, savings: PiggyBank, freedom: TrendingUp,
  education: GraduationCap, play: Sparkles, giving: Gift,
};

function JarGauge({ usage, over }) {
  const id = useId();
  const level = Math.min(100, Math.max(0, usage ?? 0));
  const surface = 126 - level * 0.94;
  const ripple = Math.min(4, level / 2, (100 - level) / 2);
  const percent = usage === null ? '—' : `${usage.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
  const glass = 'M26 24 V31 C26 38 7 38 7 61 V104 Q7 127 28 130 Q56 134 84 130 Q105 127 105 104 V61 C105 38 86 38 86 31 V24 Z';
  const paint = (name) => `url(#${id}-${name})`;

  return (
    <svg viewBox="0 0 112 140" className="six-jar-gauge shrink-0" role="img"
      aria-label={usage === null ? 'Chưa có hạn mức' : `Đã dùng ${percent} hạn mức`}
      style={{ color: over ? '#fa6868' : 'var(--jar-accent)' }}>
      <defs>
        <linearGradient id={id + '-glass'}>
          <stop stopColor="currentColor" stopOpacity=".38" />
          <stop offset=".14" stopColor="white" stopOpacity=".18" />
          <stop offset=".32" stopColor="currentColor" stopOpacity=".05" />
          <stop offset=".7" stopColor="currentColor" stopOpacity=".12" />
          <stop offset=".92" stopColor="currentColor" stopOpacity=".34" />
          <stop offset="1" stopColor="white" stopOpacity=".25" />
        </linearGradient>
        <linearGradient id={id + '-metal'}>
          <stop stopColor="#091933" stopOpacity=".45" />
          <stop offset=".22" stopColor="white" stopOpacity=".52" />
          <stop offset=".52" stopColor="white" stopOpacity=".04" />
          <stop offset=".87" stopColor="#091933" stopOpacity=".35" />
          <stop offset="1" stopColor="white" stopOpacity=".24" />
        </linearGradient>
        <linearGradient id={id + '-liquid'} x2="0" y2="1">
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".55" />
        </linearGradient>
        <clipPath id={id + '-inside'}>
          <path d="M31 32 C31 42 12 42 12 61 V104 Q12 122 29 124 Q56 128 83 124 Q100 122 100 104 V61 C100 42 81 42 81 32 Z" />
        </clipPath>
      </defs>
      <ellipse cx="56" cy="132" rx="43" ry="5" fill="#061029" opacity=".19" />
      <path d={glass} fill={paint('glass')} stroke="currentColor" strokeOpacity=".74" strokeWidth="1.6" />
      {level > 0 && (
        <g clipPath={paint('inside')}>
          <path d={`M11 ${surface} q22 ${-2 * ripple} 45 0 t45 0 V128 H11Z`} fill={paint('liquid')} />
          <path d={`M11 ${surface} q22 ${2 * ripple} 45 0 t45 0 q-22 ${2 * ripple} -45 0 t-45 0`}
            fill="white" opacity=".32" />
        </g>
      )}
      <g fill="none" strokeLinecap="round">
        <path d="M29 42 Q16 48 16 62 V74 M16 81 V85 M24 120 Q32 125 49 125" stroke="white" strokeOpacity=".55" strokeWidth="3.5" />
        <path d="M98 57 V104 Q98 117 88 121" stroke="white" strokeOpacity=".28" strokeWidth="2" />
        <path d="M94 55.5 h-7 M94 67.25 h-3 M94 79 h-7 M94 90.75 h-3 M94 102.5 h-7" stroke="var(--ink)" strokeOpacity=".6" strokeWidth="1.5" />
        <path d="M24 31 Q56 37 88 31" stroke="currentColor" strokeWidth="3" />
        <path d="M25 30 Q56 36 87 30" stroke="white" strokeOpacity=".55" />
      </g>
      <g fill="currentColor">
        <path id={id + '-cap'} d="M19 12 V23 C19 31 93 31 93 23 V12 Z" />
        <use href={'#' + id + '-cap'} fill={paint('metal')} />
      </g>
      <ellipse cx="56" cy="12" rx="37" ry="6.5" fill="currentColor" />
      <ellipse cx="56" cy="12" rx="36" ry="6" fill="white" fillOpacity=".23" stroke="white" strokeOpacity=".55" />
      <rect x="39" y="10.5" width="34" height="3" rx="1.5" fill="#102040" fillOpacity=".85" />
      <text x="54" y="86" textAnchor="middle" fontWeight="800" fontSize={Math.min(22, 105 / percent.length)}
        fill="var(--ink)" stroke="var(--card-muted)" strokeWidth="3" strokeLinejoin="round" paintOrder="stroke">{percent}</text>
    </svg>
  );
}

function JarCard({ jar, assigned, budgets, children }) {
  const Icon = jarIcons[jar.id];
  const over = jar.remaining < 0;
  const usage = jar.limit > 0 ? (jar.spent / jar.limit) * 100 : null;
  const caps = budgets.reduce((sum, budget) => sum + Number(budget.amount), 0);

  return (
    <article data-jar={jar.id} className="six-jar-card min-w-0 rounded-2xl px-4 pt-4 tabular-nums">
      <div className="flex items-center gap-3">
        <JarGauge usage={usage} over={over} />
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#1B2559]">
            <Icon size={17} className="shrink-0 text-[var(--jar-ink)]" aria-hidden="true" />
            {jar.label}
          </h3>
          <p className="mt-3 text-xs text-slate-600">{over ? 'Vượt hạn mức' : 'Còn lại'}</p>
          <p className={`break-words text-lg font-bold tracking-tight ${over ? 'text-red-700 expense-ink' : 'text-[#1B2559]'}`}>
            {utils.formatVND(Math.abs(jar.remaining))}
          </p>
          <dl className="mt-2 space-y-1 text-xs text-slate-600">
            <div className="flex flex-wrap justify-between gap-x-1">
              <dt>Đã chi</dt><dd>{utils.formatVND(jar.spent)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-1">
              <dt>Hạn mức</dt><dd>{jar.limit > 0 ? utils.formatVND(jar.limit) : 'Chưa có'}</dd>
            </div>
          </dl>
        </div>
      </div>
      <details className="mt-4 border-t border-slate-200 text-xs text-slate-600">
        <summary className="six-jar-toggle flex min-h-11 items-center gap-2 font-semibold">
          {assigned.length ? `${assigned.length} danh mục` : 'Chưa gán danh mục'}
          {caps > jar.limit && (
            <span className="ml-auto flex items-center gap-1 text-red-700 expense-ink">
              <TriangleAlert size={14} aria-hidden="true" /> Trần cao
            </span>
          )}
          <ChevronDown className={caps > jar.limit ? 'shrink-0' : 'ml-auto'} size={15} aria-hidden="true" />
        </summary>
        <div className="space-y-2 pb-4 leading-relaxed">
          {caps > jar.limit && (
            <p className="text-red-700 expense-ink">
              Tổng trần danh mục {utils.formatVND(caps)} cao hơn hạn mức hũ {utils.formatVND(caps - jar.limit)}.
            </p>
          )}
          <p>{assigned.join(' · ') || 'Chọn “Gán danh mục” để thêm danh mục vào hũ này.'}</p>
          <p>Tháng trước {utils.formatVND(jar.lastSpent)}</p>
          {children}
        </div>
      </details>
    </article>
  );
}

function CategoryBudgets({ budgets, transactions, onOpenTransaction }) {
  return budgets.map(({ id, category, amount, currentSpent }) => (
    <details key={id} className="mt-2 text-xs text-slate-700">
      <summary className="cursor-pointer">
        {category} · {utils.formatVND(currentSpent)} / {utils.formatVND(amount)}
        {currentSpent > amount && <strong className="ml-1 text-red-700 expense-ink">Vượt {utils.formatVND(currentSpent - amount)}</strong>}
      </summary>
      {currentSpent === 0 && <p className="pl-3">Chưa có khoản chi.</p>}
      {transactions.filter((row) => row.type === 'EXPENSE' && row.category === category).map((row) => (
        <button key={row.id} type="button" className="block py-1 pl-3 text-left text-[#4318FF]" onClick={() => onOpenTransaction(row)}>
          {utils.formatDisplayDate(row.date)} · {row.note || row.category} · {utils.formatVND(row.amount)}
        </button>
      ))}
    </details>
  ));
}

export default function SixJarsPanel({ settings, categories, plan, onSave, budgetProgress, transactions, onOpenTransaction, onOpenBudgets }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [suggestionVersion, setSuggestionVersion] = useState(0);
  const suggested = suggestJarSettings(categories);
  const config = settings || suggested;
  const savedAssignments = new Map(config.categoryJars);
  const assignments = suggestionVersion ? new Map(suggested.categoryJars) : savedAssignments;
  const childBudget = budgetProgress.find(({ category, amount }) => category === config.childCategory && Number(amount) > 0);
  const renderBudgets = (budgets) => <CategoryBudgets budgets={budgets} transactions={transactions} onOpenTransaction={onOpenTransaction} />;

  const persist = async (nextSettings, additions = []) => {
    setSaving(true);
    try {
      await onSave(nextSettings, additions);
      setEditing(false);
    } catch (error) {
      console.error('Không lưu được cấu hình 6 hũ', error);
    } finally {
      setSaving(false);
    }
  };

  const save = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const childCategory = String(form.get('childCategory')).trim();
    const childTarget = Number(form.get('childTarget') ?? config.childTarget);
    if (!childCategory || !Number.isSafeInteger(childTarget) || childTarget < 1) return;
    const categoryJars = categories.flatMap((category, index) => {
      const jar = form.get(`category-${index}`);
      return jar && category !== childCategory ? [[category, jar]] : [];
    });
    const selected = new Set(form.getAll('new-category'));
    const additions = missingJarIdeas([...categories, childCategory]).flatMap(({ id, ideas }) =>
      ideas.filter((name) => selected.has(name)).map((name) => [name, id]));
    return persist({ childCategory, childTarget, categoryJars: [...categoryJars, ...additions] },
      additions.map(([name]) => name));
  };

  return (
    <section className="space-y-4 rounded-[24px] border border-slate-100 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="six-jars-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="six-jars-title" className="text-lg font-bold text-[#1B2559]">Ngân sách &amp; 6 hũ</h2>
        <button type="button" onClick={onOpenBudgets} className="ml-auto min-h-10 px-3 text-sm font-semibold text-[#4318FF]">
          Sửa hạn mức
        </button>
        <button type="button" disabled={saving} onClick={() => {
          if (!settings) return persist(config);
          setSuggestionVersion(0);
          setEditing((open) => !open);
        }} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-50 px-3 text-sm font-semibold text-[#4318FF] disabled:opacity-60">
          <Settings2 size={16} aria-hidden="true" /> {saving ? 'Đang lưu…' : editing ? 'Hủy' : settings ? 'Gán danh mục' : 'Bật 6 hũ'}
        </button>
      </div>

      {editing && (
        <form className="space-y-4 border-t border-slate-100 pt-4" onSubmit={save}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">Danh mục chi cho con
              <input className={field} name="childCategory" list="six-jars-expense-categories" required defaultValue={config.childCategory} />
            </label>
            <datalist id="six-jars-expense-categories">
              {categories.map((category) => <option key={category} value={category} />)}
            </datalist>
            {childBudget ? (
              <p className="self-center text-sm text-slate-600">Mức chi cho con theo ngân sách {utils.formatVND(childBudget.amount)}</p>
            ) : <label className="grid gap-1 text-sm">Mức chi cho con mỗi tháng (đ)
              <input className={field} name="childTarget" type="number" min="1" step="1" required defaultValue={config.childTarget} />
            </label>}
          </div>
          <button type="button" disabled={saving} onClick={() => setSuggestionVersion((version) => version + 1)} className="min-h-10 rounded-xl bg-indigo-50 px-3 text-sm font-semibold text-[#4318FF]">
            Tự gán danh mục
          </button>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((category, index) => (
              <label key={category} className="grid gap-1 text-sm">{category}
                <select key={suggestionVersion} className={field} name={`category-${index}`} defaultValue={assignments.get(category) || ''}>
                  <option value="">Chưa gán hũ</option>
                  {SIX_JARS.map((jar) => <option key={jar.id} value={jar.id}>{jar.label}</option>)}
                </select>
              </label>
            ))}
          </div>
          {missingJarIdeas(categories).length > 0 && (
            <fieldset className="space-y-3">
              <legend className="text-sm font-bold text-[#1B2559]">Gợi ý danh mục mới</legend>
              <p className="text-xs text-slate-600">Chọn mục cần thêm. Khi lưu, mỗi mục sẽ được tạo và gán vào hũ tương ứng.</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {missingJarIdeas(categories).map(({ id, label, ideas }) => (
                  <div key={id} data-jar={id} className="six-jar-card rounded-2xl p-4">
                    <h4 className="mb-2 text-sm font-bold text-[var(--jar-ink)]">{label}</h4>
                    {ideas.map((name) => (
                      <label key={name} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                        <input type="checkbox" name="new-category" value={name} className="h-4 w-4 accent-indigo-600" />
                        {name}
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            </fieldset>
          )}
          <button type="submit" disabled={saving} className="min-h-10 rounded-xl bg-indigo-700 px-4 text-sm font-bold text-white disabled:opacity-60">
            {saving ? 'Đang lưu…' : 'Lưu thiết lập'}
          </button>
        </form>
      )}

      {!editing && settings && !plan && <p role="status" className="text-sm text-slate-600">Đang tải lịch sử chi tiêu…</p>}
      {!editing && settings && plan && (
        <>
          <div className="flex flex-wrap gap-x-8 gap-y-3 rounded-2xl border border-slate-200 px-4 py-3 text-xs text-slate-600 tabular-nums sm:px-5">
            <div>{plan.estimated ? 'Lương tháng trước' : 'Lương tháng này'}
              <strong className="mt-1 block text-base text-[#1B2559]">{utils.formatVND(plan.budgetSalary)}</strong>
            </div>
            <div>{plan.childReserve > 0 ? 'Dự trù cho con' : 'Chi cho con từ lương'}
              <strong className="mt-1 block text-base text-[#1B2559]">
                {utils.formatVND(plan.childDeduction)}
              </strong>
            </div>
            {plan.repaid > 0 && <div>Đã hoàn quỹ khẩn cấp
              <strong className="mt-1 block text-base text-[#1B2559]">{utils.formatVND(plan.repaid)}</strong>
            </div>}
            {plan.ready && (
              <div className="w-full sm:ml-auto sm:w-auto sm:text-right">Tổng tiền chia 6 hũ · {plan.estimated ? 'Tạm tính' : 'Chính thức'}
                <strong className="mt-1 block text-lg text-[#4318FF]">{utils.formatVND(plan.available)}</strong>
              </div>
            )}
            {plan.estimated && (
              <p role="status" className="w-full text-[#4318FF]">
                Tạm tính theo lương tháng trước. Khi có lương, hạn mức sẽ cập nhật và giữ các khoản chi từ đầu tháng.
              </p>
            )}
            {plan.ready && plan.childPaid < plan.childTarget && (
              <p className="w-full">Đã chi cho con {utils.formatVND(plan.childPaid)}.{' '}
                {plan.estimated ? 'Đã dành thêm' : 'Chưa trừ phần còn thiếu'} {utils.formatVND(plan.childTarget - plan.childPaid)}.
              </p>
            )}
            {plan.childFunded > 0 && <p className="w-full">Quỹ đã chi cho con {utils.formatVND(plan.childFunded)}. Phần này chỉ trừ vào lương khi hoàn quỹ.</p>}
            {plan.repaid > 0 && <p className="w-full">Đã trừ tiền hoàn quỹ trước khi chia hũ. Khoản này không tính vào chi tiêu từng hũ.</p>}
            {plan.ready && (
              <details className="w-full border-t border-slate-200">
                <summary className="six-jar-toggle flex items-center gap-2 pt-3 font-semibold">
                  Cách phân bổ{childBudget && ' và chi tiết chi cho con'} <ChevronDown size={15} aria-hidden="true" />
                </summary>
                <p className="mt-2 leading-relaxed">{plan.mappedPrevious ? 'Hạn mức mỗi hũ dựa trên 50% tỷ lệ gốc và 50% tỷ trọng chi đã gán hũ tháng trước.' : 'Hạn mức dùng tỷ lệ gốc vì tháng trước chưa có khoản chi đã gán hũ.'}</p>
                {renderBudgets(budgetProgress.filter(({ category }) => category === config.childCategory))}
              </details>
            )}
          </div>
          {!plan.ready ? (
            <p role="status" className="text-sm text-slate-600">
              Chưa có lương tháng này hoặc tháng trước để tính hạn mức.
              {' '}Đã ghi nhận {utils.formatVND(plan.jars.reduce((sum, jar) => sum + jar.spent, 0))} chi tiêu thuộc 6 hũ từ đầu tháng.
            </p>
          ) : (
            <>
              <p className="text-xs text-slate-600">Mức màu trong mỗi hũ thể hiện tỷ lệ ngân sách đã chi.</p>
              <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {plan.jars.map((jar) => {
                  const inJar = (category) => category !== config.childCategory && savedAssignments.get(category) === jar.id;
                  const budgets = budgetProgress.filter(({ category }) => inJar(category));
                  return (
                    <JarCard key={jar.id} jar={jar} assigned={categories.filter(inJar)} budgets={budgets}>
                      {renderBudgets(budgets)}
                    </JarCard>
                  );
                })}
              </div>
              {renderBudgets(budgetProgress.filter(({ category }) => category !== config.childCategory && !savedAssignments.has(category)))}
              {(plan.unassigned > 0 || plan.previousUnassigned > 0) && (
                <p className="text-sm text-slate-600">
                  Chi chưa gán hũ · Tháng này {utils.formatVND(plan.unassigned)} · Tháng trước {utils.formatVND(plan.previousUnassigned)}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
