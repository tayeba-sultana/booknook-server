# BookNook — Backend API

[Live Website](https://booknook-client-nine-lilac.vercel.app) · [Live Backend](https://booknook-server-3vqy.onrender.com/) · [API Endpoints](#api-endpoints)

## Project Overview

BookNook’s RESTful API powers the shared catalog and borrowing system for the BookNook library platform. Visitors can search for books and check availability. Signed-in members can contribute books, manage their listings, and track active loans and due dates.

## Key Features

- **Catalog management** — Create, view, update, and delete books. Only the member who added a book can edit or remove it.
- **Search and filtering** — Search titles and authors without regard to case, filter by category, or view your own listings.
- **Borrowing and returns** — Borrow one copy per book at a time, view active loans, and return copies. The server sets each due date **seven days after checkout**.
- **Inventory management** — Track total and available copies. MongoDB transactions keep stock and loan records in sync.
- **JWT authentication** — JOSE verifies bearer tokens and supplies the identity used for ownership checks.
- **Server-side validation** — The API checks book fields, IDs, and query parameters. JSON errors distinguish invalid input, denied access, missing records, and inventory conflicts.

## Technology Stack

![Node.js](https://img.shields.io/badge/Node.js-317832?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-222222?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-00684A?style=for-the-badge&logo=mongodb&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-151525?style=for-the-badge&logo=jsonwebtokens&logoColor=white)
![JOSE](https://img.shields.io/badge/JOSE-6842BA?style=for-the-badge)
![Render](https://img.shields.io/badge/Render-4338CA?style=for-the-badge&logo=render&logoColor=white)

Node.js and Express.js handle HTTP requests. The official MongoDB driver manages queries, indexes, and transactions. The `jose` library verifies JWTs issued by Better Auth. Render hosts the live API.

## API Endpoints

**Base URL** · [https://booknook-server-3vqy.onrender.com/](https://booknook-server-3vqy.onrender.com/)

| Method | Endpoint | Authentication | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/books` | Public unless `mine=true` | List matching books, newest first. |
| `GET` | `/books/:id` | JWT | Retrieve book details and contributor information. |
| `POST` | `/books` | JWT | Add a book and set its initial stock. |
| `PATCH` | `/books/:id` | JWT · Owner | Update details or the total copy count. |
| `DELETE` | `/books/:id` | JWT · Owner | Remove a book once all copies are back. |
| `POST` | `/borrows` | JWT | Borrow a copy using `bookId` in the JSON body. |
| `GET` | `/borrows` | JWT | List the member’s active loans, newest first. |
| `DELETE` | `/borrows/:id` | JWT · Borrower | Return a copy using the **borrow record ID**. |

Combine filters in a request such as `GET /books?search=austen&category=Fiction&limit=10`. Add `mine=true` with a valid JWT to restrict results to your own listings.

## Database Architecture

| Collection | Data and relationships |
| :--- | :--- |
| `books` | Stores catalog details, contributor identity in `addedBy`, timestamps, `totalCopies`, and `availableCopies`. |
| `borrows` | Stores one record per active loan. Each record links `bookId` to `books._id` and includes the borrower’s identity, book title and image, `borrowDate`, and `returnDate`. |

A book can have several active loans from different members. Returning a copy removes the corresponding loan record and restores one available copy.

## Security and Data Integrity

- **Token verification** — Protected routes expect `Authorization: Bearer <token>`. JOSE uses Better Auth’s public keys to verify the EdDSA signature and checks the issuer, audience, expiration, and required identity claims.
- **Ownership checks** — The verified JWT subject (`sub`) must match `addedBy.userId` for book edits and deletions or the loan’s `userId` for returns.
- **Duplicate prevention** — A unique compound index on `bookId` and `userId` prevents a member from holding two active loans for the same book.
- **Atomic stock updates** — Checkout requires positive availability. Returns cannot raise availability above the total. Each transaction commits both the loan and stock changes together or rolls both back.
- **Inventory safeguards** — Stock edits preserve the number of copies on loan and reject conflicting changes. Deletion requires full stock and no active loans.

## Project Links

| Resource | Link |
| :--- | :--- |
| Live website | [BookNook on Vercel](https://booknook-client-nine-lilac.vercel.app) |
| Client repository | [tayeba-sultana/booknook-client](https://github.com/tayeba-sultana/booknook-client) |
| Server repository | [tayeba-sultana/booknook-server](https://github.com/tayeba-sultana/booknook-server) |
| Live backend | [BookNook API on Render](https://booknook-server-3vqy.onrender.com/) |
