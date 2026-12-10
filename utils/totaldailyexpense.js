const Expense = require("../database/expenses");


async function calculateDailyTotalExpense(day, month, year, userId) {
  if (!userId) {
    throw new Error("userId is required");
  }
  const parsedday = parseInt(day);
  const parsedmonth = parseInt(month);
  const parsedyear = parseInt(year);

  const expenses = await Expense.find({ userId });
  let totaldailyExpense = 0;
  expenses.forEach(function (expense) {
    const expenseDate = new Date(expense.date);

    if (
      expenseDate.getDate() === parsedday &&
      expenseDate.getMonth() + 1 === parsedmonth &&
      expenseDate.getFullYear() === parsedyear
    ) {
      totaldailyExpense += (expense.amount || 0) * (expense.count || 1);
    }
  });
  return totaldailyExpense;
}

module.exports = calculateDailyTotalExpense;
    