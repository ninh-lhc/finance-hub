export const isSalary = (row) => row.type === 'INCOME' && row.category === 'Lương';

export const isSalaryMonth = (value) => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export function salaryForMonth(rows, month, field = 'salaryPeriod') {
  return rows.reduce((total, row) => {
    if (!isSalary(row)) return total;
    const period = isSalaryMonth(row[field]) ? row[field] : row.date?.slice(0, 7);
    return period === month ? total + Number(row.amount || 0) : total;
  }, 0);
}
