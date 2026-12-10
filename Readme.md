# TrackMySpend API

REST API for TrackMySpend built with Node.js, Express 5, and MongoDB (Mongoose).

- **Live API:** https://trackmyspendapi-tl4h.onrender.com
- **Swagger Docs:** https://trackmyspendapi-tl4h.onrender.com/api-docs

## Technologies Used

- **Runtime & Framework:** Node.js, Express 5
- **Database:** MongoDB + Mongoose 8
- **Authentication & Security:** `jsonwebtoken`, `bcryptjs` (10 salt rounds), Zod (`zod`)
- **Receipt OCR & AI Parsing:** `axios`, `sharp`, `tesseract.js`, `multer`, `@aws-sdk/client-textract`, `@aws-sdk/client-s3`
- **Notifications & Scheduling:** `web-push`, `node-cron`
- **API Docs & Testing:** `swagger-jsdoc`, `swagger-ui-express`, `node:test`, `mongodb-memory-server`

## Folder Structure

```text
TrackMySpendAPI/
├── main.js                          # Express app, CORS, route mounts, Swagger, cron job
├── swagger.js                       # OpenAPI 3.0 spec config
├── config/
│   ├── awsConfig.js                 # AWS Textract and S3 clients
│   ├── jwtConfig.js                 # Centralized JWT secret and 1h expiry
│   └── webPushConfig.js             # VAPID setup for Web Push
├── database/
│   ├── database.js                  # MongoDB connection helper
│   ├── users.js                     # User schema (name, email, username, password)
│   ├── admin.js                     # Admin schema (username, email, password, role)
│   ├── expenses.js                  # Expense schema (indexed userId)
│   ├── income.js                    # Income schema (indexed userId)
│   ├── reminder.js                  # Scheduled reminder schema (user, incomeId, remindAt)
│   └── subscription.js              # Web Push subscription schema
├── middlewares/
│   ├── tokenauth.js                 # Bearer JWT verification and req.user population
│   ├── adminauth.js                 # Role-based guard requiring req.user.role === 'admin'
│   ├── zodauth.js                   # Sign-in and sign-up input validation
│   ├── validauth.js                 # Expense and income payload validation
│   ├── rateLimit.js                 # In-memory rate limiter for auth and OCR routes
│   └── idempotency.js               # Idempotency-Key deduplication (60s in-memory TTL)
├── routes/
│   ├── userroutes.js                # /user/signup, /user/signin, /user/aboutme
│   ├── adminroutes.js               # /admin/signin, /admin/userlist
│   ├── expenseroutes.js             # /expense/* CRUD and aggregations
│   ├── incomeroutes.js              # /income/* CRUD and aggregations
│   ├── categoryroutes.js            # /category/* filters and breakdowns
│   ├── budgetroutes.js              # /budget/* evaluations
│   ├── reportroutes.js              # /report/viewreport, /report/pdf
│   ├── reminderroutes.js            # /reminder/* CRUD
│   ├── subscriptionroutes.js        # /subscription push registration
│   └── ocrroutes.js                 # /ocr/advanced, /ocr/advanced-base64
├── utils/
│   ├── passwordAuth.js              # bcrypt hashing and transparent legacy upgrade
│   ├── ocrSpaceService.js           # OCR.space Engine 2 + sharp 1 MB compression
│   ├── textractService.js           # Optional AWS Textract + S3 helper
│   ├── mixtralService.js            # Groq / Mistral JSON receipt parser
│   ├── buildTotalQuery.js           # Safe regex and date query builder
│   ├── yearlyBreakdown.js           # Aligned user-scoped year-by-year totals
│   └── total*.js                    # 8 user-scoped daily/monthly/yearly/total helpers
├── jobs/
│   └── pushReminders.js             # Cron job sending due Web Push reminders
├── tests/
│   └── security.test.js             # Integration suite (auth, isolation, IDOR, budgets)
└── .env.example
```

## Installation and Startup

```bash
cd TrackMySpendAPI
npm install
```

Copy `.env.example` to `.env` and populate the required values, then start the server:

```bash
npm start
```

Run the integration test suite:

```bash
npm test
```

## Environment Variables

See [`.env.example`](.env.example) for the complete template:

- `PORT` (defaults to `8000` in `main.js` if unset)
- `NODE_ENV` (`production` enforces `JWT_SECRET` at startup)
- `MONGODB_URI` (MongoDB connection string)
- `JWT_SECRET` (JWT signing/verification key)
- `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (required by `config/webPushConfig.js`)
- `OCR_SPACE_API_KEY`, `OCR_SPACE_ENGINE` (optional; primary OCR provider)
- `MIXTRAL_BASE_URL`, `MIXTRAL_API_KEY`, `MIXTRAL_MODEL` (optional; primary AI receipt parser)
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `S3_BUCKET_NAME` (optional; AWS Textract fallback)

## Database Configuration

`database/database.js` connects to MongoDB via `mongoose.connect(process.env.MONGODB_URI)` on server startup. If the connection fails, the process logs the error and exits (`process.exit(1)`).

## API Route Overview

- `/user` — Account registration, login, and profile (`/aboutme`)
- `/admin` — Admin login and protected user listing (`/userlist`)
- `/expense` & `/income` — User-scoped CRUD (`view*`, `add*`, `updat*`, `delet*`) and daily/weekly/monthly/yearly/total aggregations
- `/category` — User-scoped date/category filtering and `/by-category` chart data
- `/budget` & `/report` — User-scoped budget evaluations and consolidated report endpoint
- `/ocr` — Authenticated receipt image upload and structured field extraction
- `/subscription` & `/reminder` — Web Push subscription and reminder management

See [../docs/API_DOCUMENTATION.md](../docs/API_DOCUMENTATION.md) for endpoint details.

## Authentication Approach

- **Password storage:** Passwords are hashed with `bcryptjs` (10 salt rounds) on signup. On signin, `verifyAndUpgradePassword` verifies bcrypt hashes and transparently upgrades any legacy plaintext passwords on first successful login.
- **Tokens & Middleware:** `/user/signin`, `/user/signup`, and `/admin/signin` issue 1-hour JWTs containing `{ id, email, name, role }`. `tokenVerificationMiddleware` verifies the Bearer token and sets `req.user`; `adminAuthorizationMiddleware` restricts `/admin/userlist` to `role === 'admin'`.
- **Data isolation:** Every Expense and Income document stores an indexed `userId` (`ObjectId` referencing `user`), and all queries, updates, deletes, and aggregations scope by `req.user._id`.
