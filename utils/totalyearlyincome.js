 const Income = require("../database/income");


async function calculateYearlyTotalIncome(year, userId) {
  if (!userId) {
    throw new Error("userId is required");
  }
  const parsedyear = parseInt(year);

  const incomes = await Income.find({ userId });

  let totalyearlyIncome = 0;

  incomes.forEach(function (income) {
    const incomeDate = new Date(income.date);

    if (incomeDate.getFullYear() === parsedyear) {
      totalyearlyIncome += (income.amount || 0) * (income.count || 1);
    }
  });
  return totalyearlyIncome;
}

module.exports = calculateYearlyTotalIncome;
 