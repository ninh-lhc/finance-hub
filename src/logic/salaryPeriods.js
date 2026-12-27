export const isSalary = (row) => row.type === 'INCOME' && row.category === 'Lương';

export const isSalaryMonth = (value) => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export function salaryForMonth(rows, month, field = 'salaryPeriod') {
  return rows.reduce((total, row) => {
    if (!isSalary(row)) return total;
    const period = isSalaryMonth(row[field]) ? row[field] : row.date?.slice(0, 7);
    return period === month ? total + Number(row.amount || 0) : total;
  }, 0);
}

// Each entry is the cumulative amount made available as of that month.
// Changing a later month must not rewrite earlier closing balances.
export function budgetMonth(row) {
  return isSalaryMonth(row.salaryBudgetMonth) ? row.salaryBudgetMonth : row.salaryPeriod;
}

export function salaryReserve(row, month) {
  const received = row.date?.slice(0, 7);
  const due = budgetMonth(row);
  if (!isSalary(row) || !received || received > month || !isSalaryMonth(due) || month >= due) return 0;
  let latest = '';
  let used = 0;
  for (const [key, value] of Object.entries(row.salaryUsage || {})) {
    if (isSalaryMonth(key) && key >= received && key <= month && key > latest &&
        Number.isSafeInteger(value) && value >= 0) {
      latest = key;
      used = value;
    }
  }
  return Math.max(0, Number(row.amount) - used);
}

export function salaryBudget(rows, month) {
  const [year, number] = month.split('-').map(Number);
  const previous = new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
  const plan = { reserved: 0, openingReserve: 0, deferred: 0, released: 0, allocated: 0, received: 0,
    byWallet: new Map(), items: [] };
  for (const row of rows) {
    if (!isSalary(row) || !row.date) continue;
    const paid = row.date.slice(0, 7);
    if (paid > month) continue;
    if (paid === month) plan.received += Number(row.amount);
    const before = salaryReserve(row, previous);
    const held = salaryReserve(row, month);
    plan.openingReserve += before;
    plan.reserved += held;
    plan.deferred += Math.max(0, held - before);
    plan.released += Math.max(0, before - held);
    if (held) plan.byWallet.set(row.wallet, (plan.byWallet.get(row.wallet) || 0) + held);
    if (isSalaryMonth(budgetMonth(row)) && budgetMonth(row) > month) {
      plan.items.push({ row, held, used: Number(row.amount) - held, due: budgetMonth(row) });
    }
  }
  plan.allocated = plan.received + plan.released - plan.deferred;
  return plan;
}

export function salaryFields(form) {
  const period = isSalary(form) && isSalaryMonth(form.salaryPeriod) ? form.salaryPeriod : '';
  const explicit = isSalary(form) && isSalaryMonth(form.salaryBudgetMonth) ? form.salaryBudgetMonth : '';
  const received = form.date?.slice(0, 7);
  const due = explicit || period;
  const fields = { salaryPeriod: period, salaryBudgetMonth: explicit, salaryUsage: {} };
  if (!received || due <= received) return fields;
  const amount = Number(form.amount);
  const used = form.salaryMode === 'all' ? amount : form.salaryMode === 'part' ? Number(form.salaryEarly) : 0;
  if (!Number.isSafeInteger(used) || used < 0 || used > amount || (form.salaryMode === 'part' && (!used || used === amount))) return null;
  fields.salaryUsage[received] = used;
  const old = form.originalTx;
  if (old && old.date?.slice(0, 7) === received && budgetMonth(old) === due) {
    for (const [key, value] of Object.entries(old.salaryUsage || {})) {
      if (key > received && key < due && isSalaryMonth(key)) fields.salaryUsage[key] = Math.min(value, amount);
    }
  }
  return fields;
}

export function salaryForm(row) {
  const held = salaryReserve(row, row.date.slice(0, 7));
  const used = Number(row.amount) - held;
  if (!isSalary(row) || !(budgetMonth(row) > row.date.slice(0, 7))) return {};
  return { salaryMode: !used ? 'hold' : held ? 'part' : 'all', salaryEarly: used };
}
