import { ArrowDownLeft, ArrowUpRight, Landmark } from 'lucide-react';
import utils from '../../utils/format.js';
import { ColorStat } from './MonthlySummary.jsx';
import { compactVnd } from './summaryMoney.js';

export default function FlowSummary({ totals, details, shortDetails, monthly, onFilter }) {
  const period = monthly ? 'tháng này' : 'trong kỳ';
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {[
        ['Thu ' + period, 'Thu', 'bg-[#05CD99]', totals.income, ArrowUpRight, 'INCOME'],
        ['Chi ' + period, 'Chi', 'bg-[#EE5D50]', totals.expense, ArrowDownLeft, 'EXPENSE'],
        ['Chênh lệch thu chi', 'Thu − chi', 'bg-[#E3940A]', totals.surplus, Landmark, 'ALL'],
      ].map(([label, shortLabel, tone, amount, icon, type], index) => {
        const Icon = icon;
        return <ColorStat key={type} {...{label, shortLabel, tone}} icon={<Icon size={17} />}
          amount={utils.formatVND(amount)} compact={compactVnd(amount)}
          detail={details[index]} shortDetail={shortDetails?.[index] ?? details[index]}
          onClick={onFilter ? () => onFilter(type) : undefined} />;
      })}
    </div>
  );
}
