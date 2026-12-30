# BookNook Backend

BookNook is a REST API for a shared book catalog. Visitors can search the catalog and check availability. Signed-in users can add books, manage their own listings, borrow available copies, and track their active loans.

[Live website](https://booknook-client-nine-lilac.vercel.app) · [Live backend](https://booknook-server-3vqy.onrender.com/) · [Client repository](https://github.com/tayeba-sultana/booknook-client)

## Technology stack

| Component | Technology |
| --- | --- |
| Runtime and API | Node.js, CommonJS, Express 5 |
| Database | MongoDB with the official Node.js driver |
| Authentication | Better Auth JWTs verified with `jose` |
| Configuration and development | `dotenv`, `cors`, `nodemon` |

## Run locally

Use Node.js **22.24.0 or later** with npm, as required by the locked MongoDB driver. For borrowing and returns, use a transaction-capable MongoDB deployment such as an Atlas cluster or a local replica set. Protected routes also require a running Better Auth service that issues compatible JWTs.

1. From the backend repository root, install the locked dependencies.

   ```sh
   npm ci
   ```

2. Create a local `.env` file beside `index.js`. Supply the variables below and keep credentials out of version control.

   | Variable | Required for | Purpose |
   | --- | --- | --- |
   | `MONGODB_URI` | Startup | MongoDB connection string |
   | `BETTER_AUTH_URL` | Protected routes | Better Auth base URL used for the issuer, signing key lookup, and allowed browser origin |
   | `JWT_AUDIENCE` | Protected routes | Expected token audience |
   | `DB_NAME` | Optional | Overrides the default database name |
   | `PORT` | Optional | Overrides the HTTP listening port |
   | `NODE_ENV` | Optional | Controls development DNS and CORS behavior. Set this in the process environment for the DNS check, which runs before dotenv loads. |

3. Start the development server with automatic restarts.

   ```sh
   npm run dev
   ```

   For a regular start, run `npm start`. The server connects to MongoDB and creates the unique borrowing index before accepting requests. Startup fails if either step fails.

4. Open [the local health endpoint](http://localhost:5000/health) on the default port. A successful database ping returns `{"status":"ok","database":"connected"}`. A failed ping returns HTTP `503`.

## Book and borrowing API

Paths are relative to the [backend root](https://booknook-server-3vqy.onrender.com/). Send JSON bodies with `Content-Type: application/json`. Resource IDs are MongoDB ObjectId strings.

| Method | Path | Access | Successful result |
| --- | --- | --- | --- |
| GET | `/books` | Public unless `mine=true` | `200` Books matching the filters, newest first |
| GET | `/books/:id` | JWT | `200` Book details, including the contributor's name and email |
| POST | `/books` | JWT | `201` Creates a book and returns it with a message |
| PATCH | `/books/:id` | Book owner | `200` Updates selected fields and returns the updated book with a message |
| DELETE | `/books/:id` | Book owner | `200` Deletes a book once all copies are back |
| POST | `/borrows` | JWT | `201` Borrows one copy and returns the loan record with a message |
| GET | `/borrows` | JWT | `200` The caller's active loans, newest first |
| DELETE | `/borrows/:id` | Borrower | `200` Returns one copy and removes the loan record |

### Search and filter books

Combine filters in a request such as `GET /books?category=Fiction&search=austen&limit=10`. Unknown or repeated parameters return `400`.

| Parameter | Behavior |
| --- | --- |
| `search` | Case-insensitive literal match against title or author. Use 1–100 characters with at least one non-whitespace character and no null bytes. |
| `category` | Exact, case-sensitive category match |
| `limit` | Positive integer capped at 100 when supplied. Omit it to return all matches. |
| `mine` | Set to `true` to list only books added by the authenticated caller. Omit it or use `false` for the public catalog. |

### Create or update a book

`POST /books` requires all six fields shown below. `PATCH /books/:id` accepts any nonempty subset.

```json
{
  "title": "Pride and Prejudice",
  "author": "Jane Austen",
  "category": "Fiction",
  "image": "https://example.org/covers/pride-and-prejudice.jpg",
  "description": "Elizabeth Bennet reconsiders her first impressions of Mr. Darcy.",
  "totalCopies": 3
}
```

Text fields must be nonblank. The image must be an HTTP or HTTPS URL, and `totalCopies` must be a positive safe integer. Supported categories are `Fiction`, `Science`, `History`, `Kids`, `Islamic`, `Engineering`, `Programming`, and `Others`.

The server manages IDs, ownership, timestamps, and available stock. It ignores client-supplied values for those fields.

### Borrow and return a copy

Send the book's `_id` in the body of `POST /borrows`.

```json
{ "bookId": "64b7a6c9d421e2309c51f812" }
```

The response includes `borrow._id` and a `returnDate` seven days after `borrowDate`. To return the copy, use the **borrow record's `_id`** in `DELETE /borrows/:id`. You can also find this ID in `GET /borrows`.

## Authentication and ownership

Send `Authorization: Bearer <token>` on every protected request, including owner and borrower operations. The API verifies EdDSA signatures using public keys from `${BETTER_AUTH_URL}/api/auth/jwks`. It checks the issuer, audience, and expiration and requires `exp`, `sub`, `name`, and `email`.

The verified `sub` identifies the caller. Book edits and deletions require a match with `addedBy.userId`. Loan queries and returns use the borrow record's `userId`. Use `GET /auth/me` to inspect the verified ID, name, and email.

Missing or invalid tokens return `401`. Ownership violations return `403`. Missing authentication configuration returns `500`, while temporary key service failures return `503`.

## Transactions and inventory

New books start with `availableCopies` equal to `totalCopies`. MongoDB transactions keep stock and active loans consistent across the `books` and `borrows` collections.

- **Borrowing** decrements stock only when a copy is available and inserts the loan in the same transaction. A unique index on `(bookId, userId)` prevents a second active loan for the same user and book.
- **Returning** removes the caller's loan and restores one copy without exceeding the total. If either write fails, the transaction rolls back both changes.
- **Editing stock** preserves the number of copies on loan. The API rejects totals below that number and checks both previous counts to detect concurrent stock changes.
- **Deleting a book** requires no active loans and matching available and total counts.

Invalid input returns `400`, missing records return `404`, and inventory conflicts or duplicate loans return `409`.
