# Authentication API Format Documentation

This document outlines the request and response formats for sign-up, sign-in, and protected route requests in `TrackMySpendAPI`.

## User Authentication

### 1. User Sign-In
**Endpoint:** `POST /user/signin`

#### Request Format
```json
{
  "email": "user@example.com",
  "password": "pass@123"
}
```

#### Request Requirements
- **Content-Type:** `application/json`
- **email:** Valid email address
- **password:** 5-50 characters with at least one special character (`!@#$%^&*(),.?":{}|<>`)

#### Success Response (`200`)
```json
{
  "middlewareMessage": "middleware validation successfull!!",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "name": "Aditya",
    "email": "user@example.com"
  },
  "message": "Sign-in successful"
}
```

#### Error Responses
- **400 - Validation Failed:**
  ```json
  {
    "message": "Password must be 5-50 characters with at least one special character (!@#$%^&*(),.?\":{}|<>)."
  }
  ```
- **403 - Invalid Credentials:**
  ```json
  {
    "message": "Invalid credentials"
  }
  ```

---

### 2. User Sign-Up
**Endpoint:** `POST /user/signup`

#### Request Format
```json
{
  "name": "Aditya",
  "email": "newuser@example.com",
  "password": "new@123"
}
```

#### Request Requirements
- **Content-Type:** `application/json`
- **name:** 2-50 characters
- **email:** Valid email address
- **password:** 5-50 characters with at least one special character (`!@#$%^&*(),.?":{}|<>`)

#### Success Response (`201`)
```json
{
  "middlewareMessage": "middleware validation successfull!!",
  "message": "Sign-up successful",
  "user": {
    "name": "Aditya",
    "email": "newuser@example.com"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

#### Error Responses
- **400 - Validation Failed:** Returns field-specific error message (`name`, `email`, or `password`).
- **409 - Email Already Taken:**
  ```json
  {
    "message": "Email already taken"
  }
  ```

---

## Admin Authentication

### 3. Admin Sign-In
**Endpoint:** `POST /admin/signin`

- Uses the same `email` and `password` validation rules as User Sign-In.
- Returns `200` with `token` on success, `403` (`"admin not found!!"`) if not found, or `400` if input validation fails.

---

## Token Usage

Include the JWT in the `Authorization` header for all protected routes (`/income`, `/expense`, `/category`, `/budget`, `/report`, `/reminder`, `/subscription`, `/ocr`, `/user/aboutme`):

```javascript
fetch("https://trackmyspendapi-tl4h.onrender.com/expense/viewexpense", {
  method: "GET",
  headers: {
    "Authorization": `Bearer ${sessionStorage.getItem("token")}`,
    "Content-Type": "application/json"
  }
});
```

### Token Format
- **Header:** `Authorization: Bearer <token>`
- **Expiry:** 1 hour from issue
- **Payload:** `{ id, email, name }`
- **Client storage:** Stored in `sessionStorage` on the frontend so sessions clear when the tab/browser closes or on Sign Out.

## Idempotency on Mutations

`POST /expense/addexpense` and `POST /income/addincome` accept an optional `Idempotency-Key` header (kept for 60 seconds in memory) to prevent duplicate entries or double-incremented `count` values on accidental double clicks or retries.
