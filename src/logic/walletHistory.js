import { getTransactionBalanceImpact } from './transactionBalance.js';
import { readGoalBalanceLink } from './goalMovement.js';

// Undo gross movements after the cutoff, not net amounts used for expense reports.
export function closingBalances({walletBalances, goals, history, repayments = [], period}) {
  const balances = {...walletBalances};
  const recorded = new Map();
  const openings = new Set();
  const differences = [];
  const funds = new Map(goals.map(goal => [goal.id, {...goal}]));
  function undoLock(row) {
    const goal = funds.get(row.goalId);
    if (goal) goal.amount = Number(goal.amount || 0) - readGoalBalanceLink(row, goal).goalDelta;
  }
  for (const month of history) {
    for (const row of month.transactions) {
      for (const [wallet, delta] of getTransactionBalanceImpact(row)) {
        recorded.set(wallet, (recorded.get(wallet) || 0) + delta);
        if (month.period > period) balances[wallet] = Number(balances[wallet] || 0) - delta;
        else if (row.category === 'Số dư đầu kỳ') openings.add(wallet);
      }
      if (month.period > period) undoLock(row);
    }
  }
  // Deposits within the same wallet have no transfer pair in the journal.
  for (const payment of repayments) {
    if (payment.payDate?.slice(0,7) > period && payment.sourceWallet &&
        payment.sourceWallet === payment.destinationWallet) {
      undoLock({...payment,goalDelta:payment.amount});
    }
  }
  for (const wallet of Object.keys(balances)) {
    const difference = Number(walletBalances[wallet] || 0) - (recorded.get(wallet) || 0);
    if (!difference) continue;
    const hasOpening = openings.has(wallet);
    // Without an opening entry the difference may be the starting balance itself.
    if (hasOpening) balances[wallet] -= difference;
    differences.push({wallet,difference,hasOpening});
  }
  return {walletBalances:balances, goals:[...funds.values()], differences};
}
