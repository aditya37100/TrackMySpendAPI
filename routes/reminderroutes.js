const express = require('express');
const mongoose = require('mongoose');
const Reminder = require('../database/reminder');
const Subscription = require('../database/subscription');
const Income = require('../database/income');
const router = express.Router();
const tokenVerificationMiddleware = require('../middlewares/tokenauth');

// Apply authentication middleware to all routes
router.use(tokenVerificationMiddleware);

// Create reminder scoped to authenticated user, verifying ownership of referenced records
router.post('/add', async (req, res) => {
  try {
    const { incomeId, remindAt, subscriptionId } = req.body;
    if (!remindAt || !subscriptionId) {
      return res.status(400).json({ error: 'remindAt and subscriptionId are required' });
    }
    if (!mongoose.Types.ObjectId.isValid(subscriptionId)) {
      return res.status(400).json({ error: 'Invalid subscriptionId' });
    }

    const ownedSubscription = await Subscription.findOne({
      _id: subscriptionId,
      user: req.user._id,
    });
    if (!ownedSubscription) {
      return res.status(404).json({ error: 'Subscription not found' });
    }

    if (incomeId !== undefined && incomeId !== null && incomeId !== '') {
      if (!mongoose.Types.ObjectId.isValid(incomeId)) {
        return res.status(400).json({ error: 'Invalid incomeId' });
      }
      const ownedIncome = await Income.findOne({
        _id: incomeId,
        userId: req.user._id,
      });
      if (!ownedIncome) {
        return res.status(404).json({ error: 'Income not found' });
      }
    }

    const reminder = await Reminder.create({
      user: req.user._id,
      incomeId: incomeId || undefined,
      remindAt,
      subscription: subscriptionId,
    });
    return res.status(201).json({ message: 'Reminder created', reminder });
  } catch (err) {
    console.error('Create reminder error:', err);
    return res.status(500).json({ error: 'Failed to create reminder' });
  }
});

// List reminders for authenticated user
router.get('/list', async (req, res) => {
  try {
    const reminders = await Reminder.find({ user: req.user._id });
    return res.json({ reminders });
  } catch (err) {
    console.error('List reminders error:', err);
    return res.status(500).json({ error: 'Failed to list reminders' });
  }
});

// Delete reminder owned by authenticated user
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid reminder ID' });
    }
    const deleted = await Reminder.findOneAndDelete({ _id: id, user: req.user._id });
    if (!deleted) {
      return res.status(404).json({ error: 'Reminder not found' });
    }
    return res.json({ message: 'Reminder deleted' });
  } catch (err) {
    console.error('Delete reminder error:', err);
    return res.status(500).json({ error: 'Failed to delete reminder' });
  }
});

module.exports = router;
