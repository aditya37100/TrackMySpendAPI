const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const tokenVerificationMiddleware = require('../middlewares/tokenauth');
const Income = require('../database/income');
const validationMiddleware = require('../middlewares/validauth');
const idempotencyMiddleware = require('../middlewares/idempotency');
const calculateTotalIncome = require('../utils/totalincome');
const calculateMonthlyTotalIncome = require('../utils/totalmonthlyincome');
const calculateYearlyTotalIncome = require('../utils/totalyearlyincome');
const calculateDailyTotalIncome = require('../utils/totaldailyincome');
const calculateYearlyBreakdown = require('../utils/yearlyBreakdown');

// Apply authentication middleware to all routes
router.use(tokenVerificationMiddleware);

router.get("/viewincome", async function (req, res) {
  try {
    const incomelist = await Income.find({ userId: req.user._id });
    return res.send({
      message: "here view your income list",
      incomelist,
      middlewareMessage: req.authMessage,
    });
  } catch (err) {
    console.error("Error viewing incomes:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

/**
 * @swagger
 * /income/addincome:
 *   post:
 *     summary: Add income record
 *     tags: [Income]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               amount:
 *                 type: number
 *               category:
 *                 type: string
 *               date:
 *                 type: string
 *               count:
 *                 type: number
 *     responses:
 *       200:
 *         description: Income added or updated
 */
router.post("/addincome", idempotencyMiddleware, validationMiddleware, async function (req, res) {
  try {
    const { amount, category, date, count, time, from } = req.body;
    const userId = req.user._id;

    const existingIncome = await Income.findOne({
      userId,
      amount,
      category,
      date,
      time,
      from,
    });

    if (existingIncome) {
      const updated = await Income.findOneAndUpdate(
        { _id: existingIncome._id, userId },
        { $inc: { count: count || 1 } },
        { new: true }
      );

      return res.send({
        message: "Income updated successfully!",
        middlewareMessage: req.authMessage,
        income: updated,
      });
    }

    const newIncome = await Income.create({
      userId,
      amount,
      category,
      date,
      count,
      time,
      from,
    });

    return res.send({
      message: "Income added successfully!!!",
      middlewareMessage: req.authMessage,
      income: newIncome,
    });
  } catch (err) {
    console.error("Error adding income:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

router.put("/updateincome", validationMiddleware, async function (req, res) {
  try {
    const { id, amount, category, date, count, time, from } = req.body;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).send({ message: "Invalid income ID" });
    }

    const updateFields = {};
    if (amount !== undefined) updateFields.amount = amount;
    if (category !== undefined) updateFields.category = category;
    if (date !== undefined) updateFields.date = date;
    if (count !== undefined) updateFields.count = count;
    if (time !== undefined) updateFields.time = time;
    if (from !== undefined) updateFields.from = from;

    const updatedincome = await Income.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      { $set: updateFields },
      { new: true }
    );

    if (!updatedincome) {
      return res.status(404).send({
        message: "Income not found",
        msg: "Income not found",
      });
    }

    return res.send({
      middlewareMessage: req.authMessage,
      message: "income updated successfully!!",
      updatedincome,
    });
  } catch (err) {
    console.error("Error updating income:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

router.delete("/deleteincome", validationMiddleware, async function (req, res) {
  try {
    const { id } = req.body;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).send({ message: "Invalid income ID" });
    }

    const deleted = await Income.findOneAndDelete({
      _id: id,
      userId: req.user._id,
    });

    if (!deleted) {
      return res.status(404).send({
        message: "Income not found",
        msg: "Income not found",
      });
    }

    return res.send({
      middlewareMessage: req.authMessage,
      message: "income deleted successfully!!",
    });
  } catch (err) {
    console.error("Error deleting income:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

router.get("/totalincome", async function (req, res) {
  try {
    const filters = {
      userId: req.user._id,
      year: req.query.year,
      month: req.query.month,
      day: req.query.day,
      category: req.query.category,
    };

    const totalIncome = await calculateTotalIncome(filters);
    return res.json({ totalIncome });
  } catch (err) {
    if (err.message?.startsWith("Invalid ")) {
      return res.status(400).json({ message: err.message });
    }
    console.error("Error computing total income:", err);
    return res.status(500).json({ message: "Server error" });
  }
});
router.get("/monthlytotalincome", async (req, res) => {
  try {
    // 1️⃣ Compute “today” in IST
    const now       = new Date();
    const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
    const istOffset = 5.5 * 60 * 60000;
    const istDate   = new Date(utcMillis + istOffset);

    // 2️⃣ Use query params if available; else use IST date
    const month = parseInt(req.query.month, 10) || (istDate.getMonth() + 1); // 1–12
    const year  = parseInt(req.query.year,  10) || istDate.getFullYear();

    // 3️⃣ Call util to calculate total
    const total = await calculateMonthlyTotalIncome(month, year, req.user._id);

    // 4️⃣ Return response
    return res.json({ totalMonthlyIncome: total });
  } 
  catch (err) {
    console.error("Error computing monthly total income:", err);
    return res.status(500).json({ message: "Server error" });
  }
});


    
  router.get('/eachmonthincome', async (req, res) => {
  try {
    // 🕒 Get IST date
    const now       = new Date();
    const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
    const istOffset = 5.5 * 60 * 60000;
    const istDate   = new Date(utcMillis + istOffset);

    // 📅 Determine target year
    const year = parseInt(req.query.year, 10) || istDate.getFullYear();

    // 📦 Fetch user's income records
    const incomes = await Income.find({ userId: req.user._id });

    // 📊 Initialize monthly totals (Jan–Dec)
    const monthlyTotals = Array(12).fill(0);

    // 🧮 Sum incomes by month (accounting for count)
    for (const income of incomes) {
      const dateObj = new Date(income.date);
      if (dateObj.getFullYear() === year) {
        const monthIndex = dateObj.getMonth(); // 0-based index
        const incomeTotal = (income.amount || 0) * (income.count || 1);
        monthlyTotals[monthIndex] += incomeTotal;
      }
    }

    // 🏷 Month labels
    const months = [
      'Jan','Feb','Mar','Apr','May','Jun',
      'Jul','Aug','Sep','Oct','Nov','Dec'
    ];

    return res.json({ months, totals: monthlyTotals });
  }
  catch (err) {
    console.error('Error in eachmonthincome:', err);
    return res.status(500).json({ error: 'Server error' });
  }
});
router.get('/eachweekincome', async (req, res) => {
  try {
    // 1️⃣ Get current IST date
    const now       = new Date();
    const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
    const istOffset = 5.5 * 60 * 60000;
    const istDate   = new Date(utcMillis + istOffset);

    // 2️⃣ Parse year/month from query or default to IST values
    const year  = parseInt(req.query.year, 10) || istDate.getFullYear();
    const month = parseInt(req.query.month, 10) || (istDate.getMonth() + 1);

    // 3️⃣ Fetch user's incomes
    const incomes = await Income.find({ userId: req.user._id });

    // 4️⃣ Initialize weekly totals [W1–W5]
    const weeklyTotals = [0, 0, 0, 0, 0];

    // 5️⃣ Calculate totals by week
    for (const income of incomes) {
      const dateObj = new Date(income.date);
      const incomeYear  = dateObj.getFullYear();
      const incomeMonth = dateObj.getMonth() + 1;

      if (incomeYear === year && incomeMonth === month) {
        const dayOfMonth = dateObj.getDate();
        const weekInMonth = Math.ceil(dayOfMonth / 7); // Week 1 to 5
        const amount = (income.amount || 0) * (income.count || 1);

        if (weekInMonth >= 1 && weekInMonth <= 5) {
          weeklyTotals[weekInMonth - 1] += amount;
        }
      }
    }

    // 6️⃣ Week labels
    const weeks = ['W1', 'W2', 'W3', 'W4', 'W5'];

    return res.json({ weeks, totals: weeklyTotals });
  }
  catch (err) {
    console.error('Error in eachweekincome:', err);
    return res.status(500).json({ error: 'Server error' });
  }
});

router.get('/eachdayincome', async (req, res) => {
  try {
    // 🕒 Compute IST date
    const now       = new Date();
    const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
    const istOffset = 5.5 * 60 * 60000;
    const istDate   = new Date(utcMillis + istOffset);

    const year  = parseInt(req.query.year,  10) || istDate.getFullYear();
    const month = parseInt(req.query.month, 10) || (istDate.getMonth() + 1);
    const week  = parseInt(req.query.week,  10)
               || Math.ceil(istDate.getDate() / 7);

    // Step 1️⃣: Get user's incomes for that year/month
    const incomes = await Income.find({ userId: req.user._id });

    // Step 2️⃣: Filter and compute income totals per day in the week
    const weeklyTotals = Array(7).fill(0); // Mon–Sun

    for (const income of incomes) {
      const dateObj = new Date(income.date);
      if (
        dateObj.getFullYear() === year &&
        (dateObj.getMonth() + 1) === month &&
        Math.ceil(dateObj.getDate() / 7) === week
      ) {
        const isoWeekday = dateObj.getDay(); // 0 (Sun) to 6 (Sat)

        // Convert to 1 (Mon) to 7 (Sun) format
        const adjustedDay = isoWeekday === 0 ? 7 : isoWeekday;

        // Call your utility to compute `amount × count`
        const incomeTotal = (income.amount || 0) * (income.count || 1);
        weeklyTotals[adjustedDay - 1] += incomeTotal;
      }
    }

    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return res.json({ days, totals: weeklyTotals });
  }
  catch (err) {
    console.error('Error in /eachdayincome:', err);
    return res.status(500).json({ error: 'Server error' });
  }
});

router.get("/yearlytotalincome", async (req, res) => {
  try {
    // 1️⃣ Compute “today” in IST
    const now       = new Date();
    const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
    const istOffset = 5.5 * 60 * 60000;
    const istDate   = new Date(utcMillis + istOffset);

    // 2️⃣ Use query param if available; else fallback to IST year
    const year = parseInt(req.query.year, 10) || istDate.getFullYear();

    // 3️⃣ Call util to compute total
    const total = await calculateYearlyTotalIncome(year, req.user._id);

    // 4️⃣ Return result
    return res.json({ totalYearlyIncome: total });
  } 
  catch (err) {
    console.error("Error computing yearly total income:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

  // routes/income.js
// routes/income.js
// routes/income.js

// routes/income.js

router.get("/dailytotalincome", async (req, res) => {
  try {
    // 1️⃣ Compute IST “now”
    const now       = new Date();
    const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
    const istOffset = 5.5 * 60 * 60000;
    const istDate   = new Date(utcMillis + istOffset);

    // 2️⃣ Use query params or fallback to IST date
    const year  = parseInt(req.query.year,  10) || istDate.getFullYear();
    const month = parseInt(req.query.month, 10) || (istDate.getMonth() + 1);
    const day   = parseInt(req.query.day,   10) || istDate.getDate();

    // 3️⃣ Call your existing helper
    const total = await calculateDailyTotalIncome(day, month, year, req.user._id);

    // 4️⃣ Respond
    return res.json({
     // date: `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`,
      totalDailyIncome: total
    });
  } 
  catch (err) {
    console.error("Error computing today's total income:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

router.get('/eachyearincome', async (req, res) => {
  try {
    const result = await calculateYearlyBreakdown(Income, req.user._id);
    return res.json(result);
  } catch (err) {
    console.error('Error in /eachyearincome:', err);
    return res.status(500).json({ error: 'Server error' });
  }
});



module.exports= router;