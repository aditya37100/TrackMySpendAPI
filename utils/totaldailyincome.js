const Income = require("../database/income");


async function calculateDailyTotalIncome(day, month, year, userId) {
  if (!userId) {
    throw new Error("userId is required");
  }
  const parsedday = parseInt(day);
  const parsedmonth = parseInt(month);
  const parsedyear = parseInt(year);

  const incomes = await Income.find({ userId });
  let totaldailyIncome = 0;
  incomes.forEach(function (income) {
    const incomeDate = new Date(income.date);

    if (
      incomeDate.getDate() === parsedday &&
      incomeDate.getMonth() + 1 === parsedmonth &&
      incomeDate.getFullYear() === parsedyear
    ) {
      totaldailyIncome += (income.amount || 0) * (income.count || 1);
    }
  });
  return totaldailyIncome;
}

module.exports = calculateDailyTotalIncome;
    