const mongoose = require('mongoose');

const incomeSchema = new mongoose.Schema({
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
  from: String,
  time: String,
});

const Income = mongoose.model('income', incomeSchema);

module.exports = Income;