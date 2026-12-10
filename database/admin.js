
const mongoose = require('mongoose');

const AdminSchema = new mongoose.Schema({
  username: String,
  email: {
    type: String,
    lowercase: true,
    trim: true,
    unique: true,
    sparse: true,
  },
  password: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    default: 'admin',
  },
});

const Admin = mongoose.model('admin', AdminSchema);
module.exports = Admin;