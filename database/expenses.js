const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'user',
    required: true,
    index: true,
  },
  amount: Number,
  category: String,
  date: String,
  count: Number,
  to: String,
  time: String,
});

const Expense = mongoose.model('expense', expenseSchema);

module.exports = Expense;