 const Expense = require("../database/expenses");


async function calculateYearlyTotalExpense(year, userId) {
  if (!userId) {
    throw new Error("userId is required");
  }
  const parsedyear = parseInt(year);

  const expenses = await Expense.find({ userId });

  let totalyearlyExpense = 0;

  expenses.forEach(function (expense) {
    const expenseDate = new Date(expense.date);

    if (expenseDate.getFullYear() === parsedyear) {
      totalyearlyExpense += (expense.amount || 0) * (expense.count || 1);
    }
  });
  return totalyearlyExpense;
}

module.exports = calculateYearlyTotalExpense;
 