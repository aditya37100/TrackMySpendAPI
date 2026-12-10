const express = require('express');
const router = express.Router();
const tokenVerificationMiddleware = require('../middlewares/tokenauth');
const Expense = require('../database/expenses');
const Income = require('../database/income');

// Apply authentication middleware to all routes
router.use(tokenVerificationMiddleware);
/**
 * @swagger
 * /viewexpensecategory:
 *   get:
 *     summary: View all expenses in a specific category
 *     description: Returns a list of expenses matching the given category.
 *     parameters:
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
 *         required: true
 *         description: Expense category to filter
 *     responses:
 *       200:
 *         description: List of matching expenses
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 categories:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Expense'
 */

/**
 * @swagger
 * /viewincomecategory:
 *   get:
 *     summary: View all incomes in a specific category
 *     description: Returns a list of incomes matching the given category.
 *     parameters:
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
 *         required: true
 *         description: Income category to filter
 *     responses:
 *       200:
 *         description: List of matching incomes
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 categories:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Income'
 */

/**
 * @swagger
 * /totalexpensecategory:
 *   get:
 *     summary: Get total expense for a specific category
 *     description: Calculates and returns the total amount spent for the specified expense category.
 *     parameters:
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
 *         required: true
 *         description: Expense category
 *     responses:
 *       200:
 *         description: Total expense amount for the category
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 totalexpensecategory:
 *                   type: number
 */

/**
 * @swagger
 * /totalincomecategory:
 *   get:
 *     summary: Get total income for a specific category
 *     description: Calculates and returns the total income for the specified income category.
 *     parameters:
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
 *         required: true
 *         description: Income category
 *     responses:
 *       200:
 *         description: Total income amount for the category
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 totalincomecategory:
 *                   type: number
 */
router.get("/filter", async (req, res) => {
  const { month, year, day } = req.query;

  const incomes = await Income.find({ userId: req.user._id });
  const filtered = incomes.filter((inc) => {
    const [incYear, incMonth, incDay] = inc.date.split("-"); // assumes YYYY-MM-DD

    return (
      (!month || incMonth === month) &&
      (!year || incYear === year) &&
      (!day || incDay === day)
    );
  });

  res.send({ filtered });
});

router.get("/expensefilter", async (req, res) => {
  const { month, year, day } = req.query;

  const expenses = await Expense.find({ userId: req.user._id });
  const filtered = expenses.filter((inc) => {
    const [incYear, incMonth, incDay] = inc.date.split("-"); // assumes YYYY-MM-DD

    return (
      (!month || incMonth === month) &&
      (!year || incYear === year) &&
      (!day || incDay === day)
    );
  });

  res.send({ filtered });
});

router.get("/viewexpensecategory", async function (req, res) {
  const categories = [];
  const expenses = await Expense.find({ userId: req.user._id });

  expenses.forEach(function (expense) {
    if (expense.category === req.query.category) {
      categories.push(expense);
    }
  });
  res.send({ categories });
});

router.get("/viewincomecategory", async function (req, res) {
  const categories = [];
  const incomes = await Income.find({ userId: req.user._id });

  incomes.forEach(function (income) {
    if (income.category === req.query.category) {
      categories.push(income);
    }
  });
  res.send({ categories });
});

router.get("/totalexpensecategory", async function (req, res) {
  const expenses = await Expense.find({ userId: req.user._id });
  let totalexpensecategory = 0;

  expenses.forEach(function (expense) {
    if (expense.category === req.query.category) {
      totalexpensecategory += (expense.amount || 0) * (expense.count || 1);
    }
  });

  res.send({ totalexpensecategory });
});

router.get("/totalincomecategory", async function (req, res) {
  const incomes = await Income.find({ userId: req.user._id });
  let totalincomecategory = 0;

  incomes.forEach(function (income) {
    if (income.category === req.query.category) {
      totalincomecategory += (income.amount || 0) * (income.count || 1);
    }
  });

  res.send({ totalincomecategory });
});
// routes/expense.js

/**
 * GET /expense/by-category
 * Query params:
 *   - day (1–31)
 *   - month (1–12)
 *   - year (e.g. 2025)
 *
 * Returns JSON:
 * {
 *   categories: [ "Food", "Transport", ... ],
 *   totals:     [ 1250,      430,         ... ]
 * }
 */
// routes/expense.js

/**
 * GET /expense/by-category
 * Query params (all optional):
 *   - year  (e.g. "2025")
 *   - month (e.g. "06")
 *   - day   (e.g. "18")
 *
 * Returns:
 * { categories: [...], totals: [...] }
 */
router.get('/by-category', async (req, res) => {
  try {
    const { year, month, day } = req.query;

    // 1. Fetch user's expenses
    const allExpenses = await Expense.find({ userId: req.user._id });

    // 2. JS-filter by date string
    const filtered = allExpenses.filter(exp => {
      const [eYear, eMonth, eDay] = exp.date.split('-'); // "YYYY-MM-DD"
      return (
        (!year  || eYear  === year)  &&
        (!month || eMonth === month) &&
        (!day   || eDay   === day)
      );
    });

    // 3. Group by category
    const categorySums = filtered.reduce((acc, exp) => {
      acc[exp.category] = (acc[exp.category] || 0) + exp.amount;
      return acc;
    }, {});

    // 4. Build parallel arrays
    const categories = Object.keys(categorySums);
    const totals     = categories.map(cat => categorySums[cat]);

    res.json({ categories, totals });
  } catch (err) {
    console.error('Error in /expense/by-category:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});








module.exports= router;