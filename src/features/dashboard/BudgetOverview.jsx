import { ArrowDownLeft, ArrowUpRight, ChartPie, CheckCircle2, ChevronDown, CircleAlert, Layers, ReceiptText, Wallet } from 'lucide-react';
import utils from '../../utils/format.js';
import './BudgetOverview.css';

const money = utils.formatVND;

function Metric({ icon, label, value, tone, children }) {
  const Icon = icon;
  return (
    <div className="jar-metric" data-tone={tone}>
      <div><Icon size={19} aria-hidden="true" />{label}</div>
      <strong>{money(value)}</strong>
      <small>{children}</small>
    </div>
  );
}

function Line({ label, value, visible = true, signed = true, total = false, children }) {
  const tone = value < 0 ? 'red' : signed && value > 0 ? 'green' : undefined;
  return (
    <div className={total ? 'jar-line jar-total' : 'jar-line'}>
      <span>{children}{label}</span>
      <strong data-tone={tone}>{visible ? (signed && value > 0 ? '+' : '') + money(value) : '••••'}</strong>
    </div>
  );
}

function Receipts({ label, rows, amount }) {
  if (!rows.length) return null;
  return (
    <details className="jar-receipts">
      <summary className="six-jar-toggle">
        <Line label={label} value={amount ?? rows.reduce((sum, row) => sum + Number(row.amount), 0)}>
          <ChevronDown size={16} aria-hidden="true" />
        </Line>
      </summary>
      <div>
        {rows.map((row, i) => (
          <Line key={row.id || i} value={Number(row.amount)}
            label={[utils.formatDisplayDate(row.date), row.category, row.note, row.wallet].filter(Boolean).join(' · ')} />
        ))}
      </div>
    </details>
  );
}

export default function BudgetOverview({ plan, showBalance }) {
  const { flow, salaryPlan, available, pool, spent, remainingTotal, walletParts } = plan;
  const groups = flow.payday ? [
    ['Nhận thêm trước lương', row => row.date < flow.payday],
    ['Nhận thêm cùng ngày lương', row => row.date === flow.payday],
    ['Nhận thêm sau lương', row => row.date > flow.payday],
  ] : [['Thu khác trong tháng', () => true]];
  const ratio = pool > 0 ? spent / pool : 0;
  const usage = pool > 0 ? 'Đã chi ' + (ratio * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '% ngân sách'
    : spent ? 'Đã chi khi không còn ngân sách' : 'Chưa có ngân sách';
  const difference = remainingTotal - available;
  const gap = Boolean(difference);
  const hasAdjustments = salaryPlan?.deferred || flow.deposited || flow.collectionGap ||
    flow.transfers || plan.childPaid || flow.advances || flow.otherPaid;
  const line = (label, value, visible = true) => <Line label={label} value={value} visible={visible} />;
  const salaryLine = (label, value) => line(label, value, showBalance);
  return (
    <div className="jar-overview">
      <div className="jar-metrics">
        <Metric icon={Wallet} label={walletParts ? 'Có thể chi' : 'Khả dụng cuối tháng'} value={available}
          tone={available < 0 ? 'red' : 'green'}>Sau khi trừ quỹ và tiền giữ lại</Metric>
        <Metric icon={ReceiptText} label="Đã chi trong 6 hũ" value={spent} tone="orange">
          {remainingTotal < 0 ? 'Vượt ' + money(-remainingTotal) : 'Theo danh mục đã gán'}
        </Metric>
        <Metric icon={Layers} label="Ngân sách 6 hũ" value={pool} tone="blue">Gồm cả phần đã chi</Metric>
        <Metric icon={ChartPie} label="Chi tiêu cá nhân" value={plan.personalExpense} tone="purple">
          6 hũ + chi cho con {money(plan.childPaid)}{!!plan.unassigned && ' + chưa gán ' + money(plan.unassigned)}
        </Metric>
      </div>
      <details className="jar-breakdown">
        <summary className="six-jar-toggle">
          <span className="jar-usage">
            <span>{usage}</span>
            <span className="jar-track" aria-hidden="true">
              <span style={{width: (pool ? Math.min(100, ratio * 100) : spent ? 100 : 0) + '%'}} />
            </span>
          </span>
          {gap && <span className="jar-warning" role="alert">Lệch {money(Math.abs(difference))}</span>}
          <span className="jar-trigger">Nguồn tiền &amp; đối chiếu <ChevronDown size={18} /></span>
        </summary>
        <div className="jar-columns">
          <section>
            <h3 data-tone="green"><ArrowDownLeft size={20} />Nguồn tiền trong tháng</h3>
            <Line label="Dư đầu kỳ (ước tính)" value={flow.opening} signed={false} />
            {salaryLine('Lương thực nhận', flow.salary)}
            {!!salaryPlan?.released && salaryLine('Mở khóa lương nhận trước', salaryPlan.released)}
            {groups.map(([label, test]) => <Receipts key={label} label={label} rows={flow.receipts.filter(test)} />)}
            {!!flow.refunds && line('Tiền hoàn chưa trừ vào chi tháng này', flow.refunds)}
            <Receipts label="Đã thu gốc trong kỳ" rows={flow.recoveries} amount={flow.recovered} />
            <Receipts label="Tiền nhận chưa đối chiếu" rows={flow.pendingReceipts} amount={flow.pending} />
            {!!flow.released && line('Rút hoặc mượn từ quỹ', flow.released)}
            {!!hasAdjustments && <h3 data-tone="red"><ArrowUpRight size={20} />Chi ngoài hũ và điều chỉnh</h3>}
            {!!salaryPlan?.deferred && salaryLine('Giữ cho kỳ lương sau', -salaryPlan.deferred)}
            {!!flow.deposited && line('Nạp hoặc trả quỹ', -flow.deposited)}
            {!!flow.collectionGap && line('Chênh lệch thu hộ cần kiểm tra', flow.collectionGap)}
            {!!flow.transfers && line('Chuyển ví chênh lệch', flow.transfers)}
            {!!plan.childPaid && line('Chi cho con', -plan.childPaid)}
            {!!flow.advances && line('Chi hộ', -flow.advances)}
            {!!flow.otherPaid && line('Khoản khác ngoài 6 hũ', -flow.otherPaid)}
            <Line label="Ngân sách 6 hũ" value={pool} signed={false} total />
            <p>Dư đầu kỳ được tính ngược từ số dư ví và giao dịch đã ghi.
              {!!flow.deposited && ' Tiền nạp hoặc trả quỹ đã được trừ.'}</p>
          </section>
          <section>
            <h3 data-tone="blue"><Wallet size={20} />Đối chiếu số dư ví</h3>
            <Line label="Tổng số dư ví" value={plan.walletTotal} signed={false} />
            {line('Trừ tiền khóa trong quỹ', -plan.locked)}
            {walletParts?.length > 0 && (
              <div className="jar-wallet-parts">
                {walletParts.map(([name, value]) => <Line key={name} label={name + ' · sau khóa quỹ'} value={value} signed={false} />)}
              </div>
            )}
            {!!plan.held && line('Trừ tiền giữ hộ', -plan.held)}
            {!!salaryPlan?.reserved && salaryLine('Trừ lương giữ cho kỳ sau', -salaryPlan.reserved)}
            <Line label="Tiền khả dụng" value={available} signed={false} total />
            <h3 data-tone="purple"><Layers size={20} />Đối chiếu 6 hũ</h3>
            <Line label="Ngân sách 6 hũ" value={pool} signed={false} />
            {line('Trừ chi trong 6 hũ', -spent)}
            <Line label="Còn lại trong 6 hũ" value={remainingTotal} signed={false} total />
          </section>
        </div>
        <div className="jar-verdict" data-tone={gap ? 'red' : 'green'}>
          <span>Khả dụng trong ví <strong>{money(available)}</strong></span>
          <b>{gap ? <CircleAlert size={19} /> : <CheckCircle2 size={19} />}
            {gap ? 'Lệch ' + money(Math.abs(difference)) : 'Đã khớp'}</b>
          <span>Còn lại trong 6 hũ <strong>{money(remainingTotal)}</strong></span>
        </div>
      </details>
    </div>
  );
}
