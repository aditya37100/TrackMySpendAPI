const Expense = require('../database/expenses');
const Income = require('../database/income');

function getCurrentISTYear() {
  const now = new Date();
  const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
  const istDate = new Date(utcMillis + 5.5 * 60 * 60000);
  return istDate.getFullYear();
}

/**
 * Computes aligned year-by-year totals for a user across both Income and Expense
 * so chart labels match across /income/eachyearincome and /expense/eachyearexpense.
 */
async function calculateYearlyBreakdown(Model, userId) {
  if (!userId) {
    throw new Error('userId is required');
  }

  const [incomes, expenses] = await Promise.all([
    Income.find({ userId }).select('date').lean(),
    Expense.find({ userId }).select('date').lean(),
  ]);

  const yearSet = new Set();
  for (const doc of [...incomes, ...expenses]) {
    if (!doc.date) continue;
    const yr = new Date(doc.date).getFullYear();
    if (!Number.isNaN(yr)) yearSet.add(yr);
  }

  if (yearSet.size === 0) {
    yearSet.add(getCurrentISTYear());
  }

  const sortedYears = Array.from(yearSet).sort((a, b) => a - b);
  const yearIndex = new Map(sortedYears.map((y, idx) => [y, idx]));
  const totals = Array(sortedYears.length).fill(0);

  const docs = await Model.find({ userId }).select('date amount count').lean();
  for (const doc of docs) {
    if (!doc.date) continue;
    const yr = new Date(doc.date).getFullYear();
    const idx = yearIndex.get(yr);
    if (idx !== undefined) {
      totals[idx] += (doc.amount || 0) * (doc.count || 1);
    }
  }

  return {
    years: sortedYears.map(String),
    totals,
  };
}

module.exports = calculateYearlyBreakdown;
