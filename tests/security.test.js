const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const { JWT_SECRET } = require('../config/jwtConfig');
const User = require('../database/users');
const Admin = require('../database/admin');
const Expense = require('../database/expenses');
const Income = require('../database/income');
const Subscription = require('../database/subscription');
const Reminder = require('../database/reminder');

const userRouter = require('../routes/userroutes');
const adminRouter = require('../routes/adminroutes');
const expenseRouter = require('../routes/expenseroutes');
const incomeRouter = require('../routes/incomeroutes');
const categoryRouter = require('../routes/categoryroutes');
const budgetRouter = require('../routes/budgetroutes');
const reportRouter = require('../routes/reportroutes');
const reminderRouter = require('../routes/reminderroutes');
const subscriptionRouter = require('../routes/subscriptionroutes');

// Stub native sharp binary in test harness to avoid Windows native loader crash when mounting ocrroutes
const Module = require('module');
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'sharp') {
    return () => ({
      rotate: () => ({ grayscale: () => ({ normalize: () => ({ toBuffer: async () => Buffer.from('') }) }) }),
    });
  }
  return originalLoad.apply(this, arguments);
};
const ocrRouter = require('../routes/ocrroutes');
Module._load = originalLoad;

let mongoServer;
let server;
let baseUrl;

async function request(path, { method = 'GET', token, body, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

describe('TrackMySpendAPI Security & Isolation Suite', () => {
  let userAToken;
  let userBToken;
  let userAId;
  let userBId;
  let userAExpenseId;
  let userAIncomeId;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    const app = express();
    app.set('trust proxy', 1);
    app.use(express.json({ limit: '10mb' }));
    app.use('/admin', adminRouter);
    app.use('/user', userRouter);
    app.use('/expense', expenseRouter);
    app.use('/income', incomeRouter);
    app.use('/category', categoryRouter);
    app.use('/budget', budgetRouter);
    app.use('/report', reportRouter);
    app.use('/reminder', reminderRouter);
    app.use('/subscription', subscriptionRouter);
    app.use('/ocr', ocrRouter);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        process.env.PORT = String(port);
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  it('1. Signup hashes passwords with bcrypt and never returns password', async () => {
    const resA = await request('/user/signup', {
      method: 'POST',
      body: { name: 'User Alpha', email: 'alpha@example.com', password: 'Alpha@123' },
    });
    assert.equal(resA.status, 201);
    assert.ok(resA.data.token);
    assert.equal(resA.data.user.password, undefined);
    userAToken = resA.data.token;

    const dbUserA = await User.findOne({ email: 'alpha@example.com' });
    assert.ok(dbUserA);
    assert.notEqual(dbUserA.password, 'Alpha@123');
    assert.match(dbUserA.password, /^\$2[aby]\$\d{2}\$/);
    userAId = String(dbUserA._id);

    const resB = await request('/user/signup', {
      method: 'POST',
      body: { name: 'User Beta', email: 'beta@example.com', password: 'Beta@123' },
    });
    assert.equal(resB.status, 201);
    userBToken = resB.data.token;
    const dbUserB = await User.findOne({ email: 'beta@example.com' });
    userBId = String(dbUserB._id);
  });

  it('2. Signin verifies bcrypt hash and rejects wrong passwords', async () => {
    const bad = await request('/user/signin', {
      method: 'POST',
      body: { email: 'alpha@example.com', password: 'Wrong@123' },
    });
    assert.equal(bad.status, 403);

    const ok = await request('/user/signin', {
      method: 'POST',
      body: { email: 'alpha@example.com', password: 'Alpha@123' },
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.data.token);
  });

  it('3. Existing plaintext account login transparently upgrades to bcrypt hash', async () => {
    await User.create({
      name: 'Legacy User',
      email: 'legacy@example.com',
      password: 'Legacy@123',
    });

    const loginRes = await request('/user/signin', {
      method: 'POST',
      body: { email: 'legacy@example.com', password: 'Legacy@123' },
    });
    assert.equal(loginRes.status, 200);

    const upgraded = await User.findOne({ email: 'legacy@example.com' });
    assert.notEqual(upgraded.password, 'Legacy@123');
    assert.match(upgraded.password, /^\$2[aby]\$\d{2}\$/);

    const secondLogin = await request('/user/signin', {
      method: 'POST',
      body: { email: 'legacy@example.com', password: 'Legacy@123' },
    });
    assert.equal(secondLogin.status, 200);
  });

  it('4. Rejects missing, malformed, tampered, and expired JWTs', async () => {
    const noAuth = await request('/expense/viewexpense');
    assert.equal(noAuth.status, 401);

    const malformed = await request('/expense/viewexpense', {
      headers: { Authorization: 'Token abc' },
    });
    assert.equal(malformed.status, 401);

    const tampered = await request('/expense/viewexpense', {
      token: `${userAToken}tampered`,
    });
    assert.equal(tampered.status, 401);

    const expiredToken = jwt.sign(
      { id: userAId, email: 'alpha@example.com', name: 'User Alpha', role: 'user' },
      JWT_SECRET,
      { expiresIn: -10 }
    );
    const expired = await request('/expense/viewexpense', { token: expiredToken });
    assert.equal(expired.status, 401);
  });

  it('5. Blocks regular users from /admin/userlist and enforces admin role + password exclusion', async () => {
    const forbidden = await request('/admin/userlist', { token: userAToken });
    assert.equal(forbidden.status, 403);

    await Admin.create({
      username: 'adminuser',
      email: 'admin@example.com',
      password: 'Admin@123',
      role: 'admin',
    });

    const adminSignin = await request('/admin/signin', {
      method: 'POST',
      body: { email: 'admin@example.com', password: 'Admin@123' },
    });
    assert.equal(adminSignin.status, 200);
    assert.ok(adminSignin.data.token);

    const dbAdmin = await Admin.findOne({ email: 'admin@example.com' });
    assert.match(dbAdmin.password, /^\$2[aby]\$\d{2}\$/);

    const userListRes = await request('/admin/userlist', { token: adminSignin.data.token });
    assert.equal(userListRes.status, 200);
    assert.ok(Array.isArray(userListRes.data.users));
    assert.ok(userListRes.data.users.length >= 3);
    for (const u of userListRes.data.users) {
      assert.equal(u.password, undefined);
    }
  });

  it('6. Enforces two-user isolation on create, duplicate detection, and read', async () => {
    const expPayload = {
      amount: 2000,
      category: 'Food',
      date: '2026-12-05',
      count: 1,
      to: 'Cafe',
      time: '12:30',
    };
    const incPayload = {
      amount: 10000,
      category: 'Salary',
      date: '2026-12-01',
      count: 1,
      from: 'Acme Corp',
      time: '09:00',
    };

    // User A creates expense with Idempotency-Key (twice -> deduplicated)
    const idemKey = 'idem-test-1';
    const expA1 = await request('/expense/addexpense', {
      method: 'POST',
      token: userAToken,
      headers: { 'Idempotency-Key': idemKey },
      body: expPayload,
    });
    assert.equal(expA1.status, 200);
    userAExpenseId = expA1.data.expense._id;

    const expA1Retry = await request('/expense/addexpense', {
      method: 'POST',
      token: userAToken,
      headers: { 'Idempotency-Key': idemKey },
      body: expPayload,
    });
    assert.equal(expA1Retry.status, 200);
    assert.equal(expA1Retry.data.expense._id, userAExpenseId);

    const incA = await request('/income/addincome', {
      method: 'POST',
      token: userAToken,
      body: incPayload,
    });
    assert.equal(incA.status, 200);
    userAIncomeId = incA.data.income._id;

    // User B creates an identical expense & their own income; must NOT touch User A's count
    const expB = await request('/expense/addexpense', {
      method: 'POST',
      token: userBToken,
      body: { ...expPayload, amount: 800 },
    });
    assert.equal(expB.status, 200);
    assert.notEqual(expB.data.expense._id, userAExpenseId);

    const expBIdentical = await request('/expense/addexpense', {
      method: 'POST',
      token: userBToken,
      body: expPayload,
    });
    assert.equal(expBIdentical.status, 200);
    assert.notEqual(expBIdentical.data.expense._id, userAExpenseId);

    const incB = await request('/income/addincome', {
      method: 'POST',
      token: userBToken,
      body: { ...incPayload, amount: 1000 },
    });
    assert.equal(incB.status, 200);

    // Verify User A still has count=1 on their expense
    const dbExpA = await Expense.findById(userAExpenseId);
    assert.equal(dbExpA.count, 1);
    assert.equal(String(dbExpA.userId), userAId);

    // Verify User A only sees User A's records
    const viewExpA = await request('/expense/viewexpense', { token: userAToken });
    assert.equal(viewExpA.data.expenselist.length, 1);
    assert.equal(viewExpA.data.expenselist[0].amount, 2000);

    const viewExpB = await request('/expense/viewexpense', { token: userBToken });
    assert.equal(viewExpB.data.expenselist.length, 2);

    const viewIncA = await request('/income/viewincome', { token: userAToken });
    assert.equal(viewIncA.data.incomelist.length, 1);
    assert.equal(viewIncA.data.incomelist[0].amount, 10000);

    const viewIncB = await request('/income/viewincome', { token: userBToken });
    assert.equal(viewIncB.data.incomelist.length, 1);
    assert.equal(viewIncB.data.incomelist[0].amount, 1000);
  });

  it('7. Prevents IDOR on update and delete for expenses and incomes', async () => {
    const updExpB = await request('/expense/updatexpense', {
      method: 'PUT',
      token: userBToken,
      body: { id: userAExpenseId, amount: 99999 },
    });
    assert.equal(updExpB.status, 404);

    const delExpB = await request('/expense/deletexpense', {
      method: 'DELETE',
      token: userBToken,
      body: { id: userAExpenseId },
    });
    assert.equal(delExpB.status, 404);

    const updIncB = await request('/income/updateincome', {
      method: 'PUT',
      token: userBToken,
      body: { id: userAIncomeId, amount: 99999 },
    });
    assert.equal(updIncB.status, 404);

    const delIncB = await request('/income/deleteincome', {
      method: 'DELETE',
      token: userBToken,
      body: { id: userAIncomeId },
    });
    assert.equal(delIncB.status, 404);

    // Verify User A's records are untouched
    const dbExpA = await Expense.findById(userAExpenseId);
    assert.equal(dbExpA.amount, 2000);
    const dbIncA = await Income.findById(userAIncomeId);
    assert.equal(dbIncA.amount, 10000);

    // Owner update succeeds
    const updExpA = await request('/expense/updatexpense', {
      method: 'PUT',
      token: userAToken,
      body: { id: userAExpenseId, amount: 2500 },
    });
    assert.equal(updExpA.status, 200);
    assert.equal(updExpA.data.updatedexpense.amount, 2500);
  });

  it('8. Aggregations, categories, budgets, and reports are strictly user-specific', async () => {
    // User A: income 10000, expense 2500 (on 2026-12-05)
    // User B: income 1000, expense 800 + 2000 = 2800
    const totExpA = await request('/expense/totalexpense', { token: userAToken });
    assert.equal(totExpA.data.totalExpense, 2500);

    const totExpB = await request('/expense/totalexpense', { token: userBToken });
    assert.equal(totExpB.data.totalExpense, 2800);

    const monExpA = await request('/expense/monthlytotalexpense?month=12&year=2026', { token: userAToken });
    assert.equal(monExpA.data.totalmonthlyExpense, 2500);

    const monIncA = await request('/income/monthlytotalincome?month=12&year=2026', { token: userAToken });
    assert.equal(monIncA.data.totalMonthlyIncome, 10000);

    const yrExpA = await request('/expense/yearlytotalexpense?year=2026', { token: userAToken });
    assert.equal(yrExpA.data.totalYearlyExpense, 2500);

    const dayExpA = await request('/expense/dailytotalexpense?day=5&month=12&year=2026', { token: userAToken });
    assert.equal(dayExpA.data.totalDailyExpense, 2500);

    // Category totals called twice should NOT accumulate global state
    const catA1 = await request('/category/totalexpensecategory?category=Food', { token: userAToken });
    const catA2 = await request('/category/totalexpensecategory?category=Food', { token: userAToken });
    assert.equal(catA1.data.totalexpensecategory, 2500);
    assert.equal(catA2.data.totalexpensecategory, 2500);

    const byCatA = await request('/category/by-category?year=2026&month=12', { token: userAToken });
    assert.deepEqual(byCatA.data, { categories: ['Food'], totals: [2500] });

    // Budget for User A: 30% of 10000 = 3000; expense 2500 -> 500 less than expected
    const budgetA = await request('/budget/totalbudget', { token: userAToken });
    assert.match(budgetA.data.message.message, /500 less/);

    // Budget for User B: 30% of 1000 = 300; expense 2800 -> 2500 more than expected
    const budgetB = await request('/budget/totalbudget', { token: userBToken });
    assert.match(budgetB.data.message.message, /2500 more/);

    const reportA = await request('/report/viewreport?day=5&month=12&year=2026', { token: userAToken });
    assert.equal(reportA.status, 200);
    assert.match(reportA.data.report.monthlyBudget.message, /500 less/);
  });

  it('9. Reminder ownership and OCR auth work properly', async () => {
    const sub = await Subscription.create({
      endpoint: 'https://push.example.com/sub-1',
      keys: { p256dh: 'key1', auth: 'auth1' },
      user: userAId,
    });

    const addRem = await request('/reminder/add', {
      method: 'POST',
      token: userAToken,
      body: { incomeId: userAIncomeId, remindAt: new Date(Date.now() + 60000).toISOString(), subscriptionId: sub._id },
    });
    assert.equal(addRem.status, 201);
    assert.equal(String(addRem.data.reminder.user), userAId);
    const remId = addRem.data.reminder._id;

    const listA = await request('/reminder/list', { token: userAToken });
    assert.equal(listA.data.reminders.length, 1);

    const listB = await request('/reminder/list', { token: userBToken });
    assert.equal(listB.data.reminders.length, 0);

    const delB = await request(`/reminder/${remId}`, { method: 'DELETE', token: userBToken });
    assert.equal(delB.status, 404);

    const delA = await request(`/reminder/${remId}`, { method: 'DELETE', token: userAToken });
    assert.equal(delA.status, 200);

    // OCR endpoint requires auth and validates missing image
    const ocrUnauth = await request('/ocr/advanced-base64', { method: 'POST', body: {} });
    assert.equal(ocrUnauth.status, 401);

    const ocrBad = await request('/ocr/advanced-base64', { method: 'POST', token: userAToken, body: {} });
    assert.equal(ocrBad.status, 400);
  });

  it('10. Supports eachyear*, escapes regex filters, validates reminder foreign keys, and sets rate-limit headers', async () => {
    const eachYearIncA = await request('/income/eachyearincome', { token: userAToken });
    const eachYearExpA = await request('/expense/eachyearexpense', { token: userAToken });
    assert.equal(eachYearIncA.status, 200);
    assert.equal(eachYearExpA.status, 200);
    assert.deepEqual(eachYearIncA.data.years, ['2026']);
    assert.deepEqual(eachYearIncA.data.totals, [10000]);
    assert.deepEqual(eachYearExpA.data.years, ['2026']);
    assert.deepEqual(eachYearExpA.data.totals, [2500]);

    // Regex metacharacters in category are escaped; invalid year filter returns 400
    const regexCat = await request('/expense/totalexpense?category=Food.*', { token: userAToken });
    assert.equal(regexCat.status, 200);
    assert.equal(regexCat.data.totalExpense, 0);

    const badYear = await request('/expense/totalexpense?year=2026.*', { token: userAToken });
    assert.equal(badYear.status, 400);

    // User B cannot attach User A's subscription or income to a reminder
    const subA = await Subscription.findOne({ user: userAId });
    const crossSubRem = await request('/reminder/add', {
      method: 'POST',
      token: userBToken,
      body: { remindAt: new Date(Date.now() + 60000).toISOString(), subscriptionId: subA._id },
    });
    assert.equal(crossSubRem.status, 404);

    const subB = await Subscription.create({
      endpoint: 'https://push.example.com/sub-b',
      keys: { p256dh: 'keyb', auth: 'authb' },
      user: userBId,
    });
    const crossIncRem = await request('/reminder/add', {
      method: 'POST',
      token: userBToken,
      body: { incomeId: userAIncomeId, remindAt: new Date(Date.now() + 60000).toISOString(), subscriptionId: subB._id },
    });
    assert.equal(crossIncRem.status, 404);

    // Rate-limit headers present on auth endpoint and 429 + Retry-After enforced when exceeded
    for (let i = 0; i < 25; i++) {
      const res = await fetch(`${baseUrl}/user/signin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '203.0.113.50',
        },
        body: JSON.stringify({ email: 'ratelimit@example.com', password: 'Wrong@123' }),
      });
      assert.equal(res.status, 403);
      assert.ok(res.headers.get('x-ratelimit-limit'));
      assert.ok(res.headers.get('x-ratelimit-remaining'));
    }

    const throttled = await fetch(`${baseUrl}/user/signin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.50',
      },
      body: JSON.stringify({ email: 'ratelimit@example.com', password: 'Wrong@123' }),
    });
    assert.equal(throttled.status, 429);
    const retryAfter = throttled.headers.get('retry-after');
    assert.ok(retryAfter && Number(retryAfter) >= 1);

    // Different client IP behind trust proxy is not blocked
    const otherIpRes = await fetch(`${baseUrl}/user/signin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.51',
      },
      body: JSON.stringify({ email: 'ratelimit@example.com', password: 'Wrong@123' }),
    });
    assert.equal(otherIpRes.status, 403);
  });
});
