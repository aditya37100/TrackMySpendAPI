const express = require('express');
const router = express.Router();
const tokenVerificationMiddleware = require('../middlewares/tokenauth');
const calculateTotalExpense = require('../utils/totalexpense');
const calculateTotalIncome = require('../utils/totalincome');
const calculateMonthlyTotalExpense = require('../utils/totalmonthlyexpense');
const calculateMonthlyTotalIncome = require('../utils/totalmonthlyincome');
const calculateYearlyTotalExpense = require('../utils/totalyearlyexpense');
const calculateYearlyTotalIncome = require('../utils/totalyearlyincome');
const calculateDailyTotalExpense = require('../utils/totaldailyexpense');
const calculateDailyTotalIncome = require('../utils/totaldailyincome');

// Apply authentication middleware to all routes
router.use(tokenVerificationMiddleware);

function budgetcalculator(income, expense) {
  const budget = income * 0.3;

  if (budget <= expense) {
    const extra = Math.abs(budget - expense);
    return {
      message: 'you have spend ' + extra + ' more then expected',
    };
  }
  const extra = Math.abs(budget - expense);
  return {
    message: 'you have spend ' + extra + ' less then expected on this category',
  };
}

function getCurrentIST() {
  const now = new Date();
  const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utcMillis + 5.5 * 60 * 60000);
}

/**
 * @swagger
 * /budget/totalbudget:
 *   get:
 *     summary: Get total budget analysis
 *     tags: [Budget]
 *     responses:
 *       200:
 *         description: Budget evaluation response
 */
router.get('/totalbudget', async function (req, res) {
  try {
    const userId = req.user._id;
    const [totalIncome, totalExpense] = await Promise.all([
      calculateTotalIncome({ userId }),
      calculateTotalExpense({ userId }),
    ]);
    const message = budgetcalculator(totalIncome, totalExpense);
    return res.send({ message });
  } catch (err) {
    console.error('Error computing total budget:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.get('/monthlybudget', async function (req, res) {
  try {
    const istDate = getCurrentIST();
    const month = parseInt(req.query.month, 10) || istDate.getMonth() + 1;
    const year = parseInt(req.query.year, 10) || istDate.getFullYear();
    const userId = req.user._id;

    const [monthlyIncome, monthlyExpense] = await Promise.all([
      calculateMonthlyTotalIncome(month, year, userId),
      calculateMonthlyTotalExpense(month, year, userId),
    ]);
    const message = budgetcalculator(monthlyIncome, monthlyExpense);
    return res.send({ message });
  } catch (err) {
    console.error('Error computing monthly budget:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.get('/yearlybudget', async function (req, res) {
  try {
    const istDate = getCurrentIST();
    const year = parseInt(req.query.year, 10) || istDate.getFullYear();
    const userId = req.user._id;

    const [yearlyIncome, yearlyExpense] = await Promise.all([
      calculateYearlyTotalIncome(year, userId),
      calculateYearlyTotalExpense(year, userId),
    ]);
    const message = budgetcalculator(yearlyIncome, yearlyExpense);
    return res.send({ message });
  } catch (err) {
    console.error('Error computing yearly budget:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.get('/dailybudget', async function (req, res) {
  try {
    const istDate = getCurrentIST();
    const day = parseInt(req.query.day, 10) || istDate.getDate();
    const month = parseInt(req.query.month, 10) || istDate.getMonth() + 1;
    const year = parseInt(req.query.year, 10) || istDate.getFullYear();
    const userId = req.user._id;

    const [dailyIncome, dailyExpense] = await Promise.all([
      calculateDailyTotalIncome(day, month, year, userId),
      calculateDailyTotalExpense(day, month, year, userId),
    ]);
    const message = budgetcalculator(dailyIncome, dailyExpense);
    return res.send({ message });
  } catch (err) {
    console.error('Error computing daily budget:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
