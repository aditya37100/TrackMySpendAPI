const Expense = require("../database/expenses");
const { buildTotalQuery } = require("./buildTotalQuery");

/**
 * Calculate total expense, optionally filtered by year/month/day/category.
 *
 * @param {Object} filters
 * @param {string} filters.userId     Authenticated user ID
 * @param {string} [filters.year]     Four-digit year, e.g. "2025"
 * @param {string} [filters.month]    Two-digit month, e.g. "06"
 * @param {string} [filters.day]      Two-digit day, e.g. "15"
 * @param {string} [filters.category] Partial or full category name, case-insensitive
 * @returns {Promise<number>} total
 */
async function calculateTotalExpense(filters = {}) {
  const query = buildTotalQuery(filters);
  const expenses = await Expense.find(query);

  return expenses.reduce(
    (sum, inc) => sum + (inc.amount || 0) * (inc.count || 1),
    0
  );
}

module.exports = calculateTotalExpense;
