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
  const percent = usage === null ? '—' : usage > 0 && usage < 0.1 ? '<0,1%'
    : usage > 100 && usage < 100.1 ? '>100%'
    : `${(Math.floor(usage * 10 + 1e-9) / 10).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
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
      <rect x="20" y="64" width="66" height="30" rx="10" fill="var(--card-muted)" />
      <text x="53" y="85" textAnchor="middle" fontWeight="800" fontSize={Math.min(21, 98 / percent.length)}
        style={{ fill: 'var(--status-ink)' }}>{percent}</text>
    </svg>
  );
}

function JarAdjustments({ plan }) {
  const targets = plan.jars.filter((jar) => jar.shortfall > 0);
  if (!targets.length) return null;

  return (
    <section role="status" aria-label="Điều chỉnh hạn mức tham khảo" className="space-y-2">
      {targets.map((target) => {
        const flows = plan.transfers.filter((flow) => flow.to === target.id);
        const missing = Math.max(0, -target.remaining);
        const Icon = jarIcons[target.id];
        const height = flows.length * 36;
        const center = height / 2;
        return (
          <article key={target.id} data-jar={target.id}
            className="six-jar-card grid items-center gap-3 rounded-2xl px-4 py-3 text-xs tabular-nums md:grid-cols-[minmax(0,1fr)_minmax(300px,1fr)] md:px-5">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-[var(--jar-ink)]">
                <Icon size={21} aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#1B2559]">
                  {target.label} vượt {utils.formatVND(target.shortfall)}
                </h3>
                <p className={missing ? 'mt-1 text-red-700 expense-ink' : 'mt-1 text-[#157A45]'}>
                  {missing ? `Còn thiếu ${utils.formatVND(missing)}` : 'Đã bù đủ'}
                </p>
              </div>
            </div>
            {flows.length > 0 && (
              <div className="grid grid-cols-[auto_minmax(30px,1fr)_auto] items-center gap-2 text-slate-700">
                <div>
                  {flows.map(({ from, amount }) => (
                    <div key={from} data-jar={from} className="six-jar-card flex h-9 items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--jar-accent)]" />
                      {plan.jars.find((jar) => jar.id === from).label}
                      <strong className="ml-auto">{utils.formatVND(amount)}</strong>
                    </div>
                  ))}
                </div>
                <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height }}
                  className="w-full" fill="none" strokeWidth="2" aria-hidden="true">
                  {flows.map(({ from }, index) => {
                    const y = index * 36 + 18;
                    return <path key={from} data-jar={from} stroke="var(--jar-accent)"
                      vectorEffect="non-scaling-stroke" d={`M0 ${y} C35 ${y} 40 ${center} 75 ${center}`} />;
                  })}
                  <path d={`M75 ${center} H98 l-8 -5 m8 5 l-8 5`} stroke="var(--jar-ink)" vectorEffect="non-scaling-stroke" />
                </svg>
                <strong className="text-[var(--jar-ink)]"><span className="sr-only">Bù cho </span>{target.label}</strong>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

function BudgetOverview({ plan, children }) {
  const { flow, ready } = plan;
  const money = utils.formatVND;
  const line = (label, value) => (
    <div className="flex justify-between gap-4"><span>{label}</span><strong>{money(value)}</strong></div>
  );
  const groups = ready ? [
    ['Nhận thêm trước lương', row => row.date < flow.payday],
    ['Nhận thêm cùng ngày lương', row => row.date === flow.payday],
    ['Nhận thêm sau lương', row => row.date > flow.payday],
  ] : [['Đã nhận trước lương', () => true]];
  const receiptList = (label, rows, amount) => rows.length > 0 && (
    <details key={label}>
      <summary className="cursor-pointer">{line(label, amount)}</summary>
      {rows.map((row, i) => <div className="pl-3 py-1" key={row.id || i}>
        {line([row.date, row.category, row.note, row.wallet].filter(Boolean).join(' · '), Number(row.amount))}
      </div>)}
    </details>
  );
  return (
    <details className="border-y border-slate-100 text-xs text-slate-600 tabular-nums">
      <summary className="six-jar-toggle flex flex-wrap items-center gap-x-8 gap-y-3 py-4">
        <span className="w-full sm:w-auto">Tổng chia 6 hũ
          <strong className="mt-1 block text-xl text-[#1B2559]">{ready ? money(plan.pool) : 'Chờ nhận lương'}</strong>
        </span>
        <span>Đã chi trong 6 hũ<strong className="mt-1 block text-sm text-[#1B2559]">{money(plan.spent)}</strong></span>
        <span>Khả dụng cuối kỳ<strong className="mt-1 block text-sm text-[#1B2559]">{money(plan.available)}</strong></span>
        <span className="ml-auto">Nguồn tiền & đối chiếu</span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="grid gap-6 pb-4 leading-relaxed md:grid-cols-2">
        <div className="space-y-2">
          {line('Tháng trước còn lại (ước tính)', flow.opening)}
          {line('Lương thực nhận', flow.salary)}
          {groups.map(([label, test]) => {
            const rows = flow.receipts.filter(test);
            return receiptList(label, rows, rows.reduce((sum, row) => sum + Number(row.amount), 0));
          })}
          {receiptList('Thu nợ / hoàn ứng', flow.recoveries, flow.recovered)}
          {!!flow.released && line('Rút hoặc mượn từ quỹ', flow.released)}
          {!!flow.deposited && line('Nạp hoặc trả quỹ', -flow.deposited)}
          {!!flow.transfers && line('Chuyển ví chênh lệch', flow.transfers)}
          {!!plan.childPaid && line('Chi cho con', -plan.childPaid)}
          {!!flow.advances && line('Chi hộ', -flow.advances)}
          {!!flow.otherPaid && line('Khoản khác ngoài 6 hũ', -flow.otherPaid)}
        </div>
        <div className="space-y-2">
          {ready && line('Tổng chia 6 hũ', plan.pool)}
          {line('Chi trong 6 hũ', -plan.spent)}
          {line('Tiền khả dụng', plan.available)}
          {line('Tiền khóa trong quỹ', plan.locked)}
          {line('Tổng số dư ví', plan.walletTotal)}
          <p>Mở từng khoản nhận để xem ngày, nội dung và ví. Mượn và trả quỹ chỉ thay đổi tiền khả dụng.</p>
          <p>Số dư đầu tháng được tính ngược từ số dư ví và các giao dịch đã ghi.</p>
        </div>
        {children}
      </div>
    </details>
  );
}

function JarSuggestions({ suggestions }) {
  if (!suggestions?.length) return null;
  return (
    <details className="rounded-xl border border-slate-200 p-4 text-sm text-slate-700">
      <summary className="cursor-pointer font-bold">Gợi ý tỷ lệ từ 3 tháng trước</summary>
      <p className="my-3 text-xs">Gợi ý kết hợp 50% tỷ lệ gốc và 50% tỷ trọng chi trong 3 tháng. Chưa áp dụng vào hạn mức.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {suggestions.map(({ id, label, weight, average, suggested }) => (
          <div key={id} data-jar={id} className="six-jar-card rounded-xl p-3 text-xs">
            <div className="flex justify-between"><strong>{label}</strong>{weight}% → {suggested.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%</div>
            <div className="my-2 h-1.5 rounded-full bg-gray-200">
              <div className="h-full rounded-full" style={{ width: suggested + '%', background: 'var(--jar-accent)' }} />
            </div>
            Trung bình {utils.formatVND(average)}/tháng
          </div>
        ))}
      </div>
    </details>
  );
}

function jarStatus(jar, usage) {
  if (jar.remaining < 0) return ['over', 'Còn thiếu'];
  if (jar.shortfall > 0) return ['covered', 'Đã bù đủ'];
  if (usage === null) return ['idle', jar.allocation > 0 ? 'Đã bù cho hũ khác' : 'Chưa có hạn mức'];
  if (jar.remaining === 0) return ['low', 'Hết hạn mức'];
  if (usage >= 90) return ['low', 'Sắp hết hạn mức'];
  if (usage >= 70) return ['watch', 'Gần hạn mức'];
  if (usage > 0) return ['safe', 'Trong hạn mức'];
  return ['idle', 'Chưa chi'];
}

function JarCard({ ready, jar, assigned, budgets, children }) {
  const Icon = jarIcons[jar.id];
  const over = jar.remaining < 0;
  const usage = jar.limit > 0 ? (jar.spent / jar.limit) * 100 : null;
  const [status, description] = jarStatus(jar, usage);
  const caps = budgets.reduce((sum, budget) => sum + Number(budget.amount), 0);

  return (
    <article data-jar={jar.id} data-status={status} className="six-jar-card min-w-0 rounded-2xl px-4 pt-4 tabular-nums">
      <div className="flex items-center gap-3">
        <JarGauge usage={usage} over={over} />
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#1B2559]">
            <Icon size={17} className="shrink-0 text-[var(--jar-ink)]" aria-hidden="true" />
            {jar.label}
          </h3>
          <p className="mt-2 text-xs text-slate-600">{ready ? 'Còn lại' : 'Chờ lương'} · {jar.weight}%</p>
          <p className="break-words text-lg font-bold tracking-tight text-[#1B2559]">
            {ready ? utils.formatVND(jar.remaining) : '—'}
          </p>
          <p className="mt-2 text-xs font-semibold text-[color:var(--status-ink)]">Đã chi {utils.formatVND(jar.spent)}</p>
          <p className="text-xs text-slate-600">{ready ? description : 'Đã ghi nhận theo danh mục'}</p>
        </div>
      </div>
      <details className="mt-2 border-t border-slate-200 text-xs text-slate-600">
        <summary className="six-jar-toggle flex min-h-11 items-center gap-2 font-semibold">
          {assigned.length ? `${assigned.length} danh mục` : 'Chưa gán danh mục'}
          {ready && caps > jar.limit && (
            <span className="ml-auto flex items-center gap-1 text-red-700 expense-ink">
              <TriangleAlert size={14} aria-hidden="true" /> Trần cao
            </span>
          )}
          <ChevronDown className={ready && caps > jar.limit ? 'shrink-0' : 'ml-auto'} size={15} aria-hidden="true" />
        </summary>
        <div className="space-y-2 pb-4 leading-relaxed">
          <p>Hạn mức tham khảo {utils.formatVND(Math.max(0, jar.limit))}</p>
          <p>Phân bổ ban đầu {utils.formatVND(jar.allocation)}</p>
          {ready && caps > jar.limit && (
            <p className="text-red-700 expense-ink">
              Tổng trần danh mục {utils.formatVND(caps)} cao hơn hạn mức hũ {utils.formatVND(caps - jar.limit)}.
            </p>
          )}
          {!assigned.length && <p>Chọn “Gán danh mục” để thêm danh mục vào hũ này.</p>}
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
        {category} · {utils.formatVND(currentSpent)}{amount > 0 && ` / ${utils.formatVND(amount)}`}
        {amount > 0 && currentSpent > amount && <strong className="ml-1 text-red-700 expense-ink">Vượt {utils.formatVND(currentSpent - amount)}</strong>}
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
          <BudgetOverview plan={plan}>
            {renderBudgets(budgetProgress.filter(({ category }) => category === config.childCategory))}
          </BudgetOverview>
          <p className="text-xs text-slate-600">{plan.ready ? 'Tính cả chi trước lương · Mức đầy thể hiện tỷ lệ đã chi sau điều chỉnh' : 'Chưa chia hũ. Các khoản chi từ đầu tháng sẽ được tính khi nhận lương.'}</p>
          {!!plan.difference && <p role="alert" className="text-sm expense-ink">Số dư ví lệch lịch sử giao dịch {utils.formatVND(plan.difference)}. Kiểm tra số dư ban đầu hoặc giao dịch còn thiếu.</p>}
          {plan.available < 0 && <p role="alert">Thiếu {utils.formatVND(-plan.available)} so với tiền đã khóa.</p>}
          {plan.ready && <JarAdjustments plan={plan} />}
          <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {plan.jars.map((jar) => {
              const inJar = (category) => category !== config.childCategory && savedAssignments.get(category) === jar.id;
              const assigned = [...savedAssignments.keys()].filter(inJar);
              const budgets = assigned.map((category) => budgetProgress.find((item) => item.category === category) || {
                id: category, category, amount: 0,
                currentSpent: transactions.filter((row) => row.type === 'EXPENSE' && row.category === category)
                  .reduce((sum, row) => sum + Number(row.amount), 0),
              });
              return (
                <JarCard ready={plan.ready} key={jar.id} jar={jar} assigned={assigned} budgets={budgets}>
                  {renderBudgets(budgets)}
                </JarCard>
              );
            })}
          </div>
          <JarSuggestions suggestions={plan.suggestions} />
          {renderBudgets(budgetProgress.filter(({ category }) => category !== config.childCategory && !savedAssignments.has(category)))}
          {(plan.unassigned > 0 || plan.previousUnassigned > 0) && (
            <p className="text-sm text-slate-600">
              Chi chưa gán hũ · Tháng này {utils.formatVND(plan.unassigned)} · Tháng trước {utils.formatVND(plan.previousUnassigned)}
            </p>
          )}

        </>
      )}
    </section>
  );
}
