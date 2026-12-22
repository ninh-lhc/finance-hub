import { getTransactionBalanceImpact } from './transactionBalance.js';
import { readGoalBalanceLink } from './goalMovement.js';

// Undo gross movements after the cutoff, not net amounts used for expense reports.
export function closingBalances({walletBalances, goals, history, repayments = [], period}) {
  const balances = {...walletBalances};
  const funds = new Map(goals.map(goal => [goal.id, {...goal}]));
  function undoLock(row) {
    const goal = funds.get(row.goalId);
    if (goal) goal.amount = Number(goal.amount || 0) - readGoalBalanceLink(row, goal).goalDelta;
  }
  for (const month of history) {
    if (month.period <= period) continue;
    for (const row of month.transactions) {
      for (const [wallet, delta] of getTransactionBalanceImpact(row)) {
        balances[wallet] = Number(balances[wallet] || 0) - delta;
      }
      undoLock(row);
    }
  }
  // Deposits within the same wallet have no transfer pair in the journal.
  for (const payment of repayments) {
    if (payment.payDate?.slice(0,7) > period && payment.sourceWallet &&
        payment.sourceWallet === payment.destinationWallet) {
      undoLock({...payment,goalDelta:payment.amount});
    }
  }
  return {walletBalances:balances, goals:[...funds.values()]};
}
