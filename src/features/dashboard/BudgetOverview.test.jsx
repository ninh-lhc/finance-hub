import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import BudgetOverview from './BudgetOverview.jsx';

const plan = {
  available: 3793991, pool: 11707768, spent: 7913777, remainingTotal: 3793991,
  personalExpense: 11913777, childPaid: 4000000, unassigned: 0,
  walletTotal: 34694505, locked: 21250514, held: 9650000,
  walletParts: [['Tiền mặt',464100], ['Agribank',12979891]],
  flow: {
    opening: 1041533, salary: 9731266, payday: '2026-12-05',
    receipts: [{date:'2026-12-05',category:'Hoa hồng',amount:5485},{date:'2026-12-18',amount:6880493}],
    recoveries: [{date:'2026-12-16',amount:1102595}], recovered:1102595,
    pendingReceipts: [], deposited:1000000, advances:2053604,
  },
};

it('reconciles wallet and jar balances while preserving salary privacy', () => {
  const html = renderToStaticMarkup(<BudgetOverview plan={plan} showBalance={false} />);
  expect(html).toContain('Đã khớp');
  expect(html).toContain('67,6%');
  expect(html).toContain('3.793.991');
  expect(html).toContain('-9.650.000');
  expect(html).toContain('+1.102.595');
  expect(html).toContain('18/12/2026');
  expect(html).not.toContain('9.731.266');
  expect(html).toContain('••••');
});

it('warns of a difference even when the summary is collapsed and handles zero budget', () => {
  const html = renderToStaticMarkup(<BudgetOverview showBalance plan={{...plan,
    pool:0, spent:0, remainingTotal:0, available:-100000, walletParts:undefined }} />);
  expect(html.split('</summary>')[0]).toContain('Lệch 100.000');
  expect(html).toContain('9.731.266');
  expect(html).not.toMatch(/NaN|Infinity|Đã khớp/);
});
