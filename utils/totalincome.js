const Income = require("../database/income");
const { buildTotalQuery } = require("./buildTotalQuery");

/**
 * Calculate total income, optionally filtered by year/month/day/category.
 *
 * @param {Object} filters
 * @param {string} filters.userId     Authenticated user ID
 * @param {string} [filters.year]     Four-digit year, e.g. "2025"
 * @param {string} [filters.month]    Two-digit month, e.g. "06"
 * @param {string} [filters.day]      Two-digit day, e.g. "15"
 * @param {string} [filters.category] Partial or full category name, case-insensitive
 * @returns {Promise<number>} total
 */
async function calculateTotalIncome(filters = {}) {
  const query = buildTotalQuery(filters);
  const incomes = await Income.find(query);

  return incomes.reduce(
    (sum, inc) => sum + (inc.amount || 0) * (inc.count || 1),
    0
  );
}

module.exports = calculateTotalIncome;
