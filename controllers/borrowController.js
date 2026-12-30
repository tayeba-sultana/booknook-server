const { ObjectId } = require("mongodb");
const { getDb, getClient } = require("../config/db");

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Throwing inside withTransaction rolls back both writes, including on a failed return.
class BorrowError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function runTransaction(work) {
    return getClient().withSession(session => session.withTransaction(work));
}

function handleBorrowError(res, error) {
    if (error instanceof BorrowError) {
        return res.status(error.status).json({ message: error.message });
    }
    if (error.code === 11000) {
        return res.status(409).json({ message: "You already borrowed this book" });
    }
    return res.status(500).json({ message: "Unable to complete borrow operation" });
}

async function borrowBook(req, res) {
    const value = req.body?.bookId;
    if (typeof value !== "string" || !ObjectId.isValid(value)) {
        return res.status(400).json({ message: "Invalid book ID" });
    }
    const bookId = new ObjectId(value);
    const { id: userId, name: userName, email: userEmail } = req.user;

    try {
        const books = getDb().collection("books");
        const borrows = getDb().collection("borrows");
        const borrow = await runTransaction(async session => {
            const book = await books.findOneAndUpdate(
                { _id: bookId, availableCopies: { $gt: 0 } },
                { $inc: { availableCopies: -1 }, $currentDate: { updatedAt: true } },
                { session, projection: { title: 1, image: 1 } }
            );
            if (!book) {
                const exists = await books.findOne({ _id: bookId }, { session, projection: { _id: 1 } });
                if (!exists) {
                    throw new BorrowError(404, "Book not found");
                }
                throw new BorrowError(409, "No copies available");
            }

            const borrowDate = new Date();
            const record = {
                bookId,
                bookTitle: book.title,
                bookImage: book.image,
                userId,
                userName,
                userEmail,
                borrowDate,
                returnDate: new Date(borrowDate.getTime() + WEEK_MS),
            };
            const { insertedId } = await borrows.insertOne(record, { session });
            return { ...record, _id: insertedId };
        });
        return res.status(201).json({ message: "Book borrowed successfully", borrow });
    } catch (error) {
        return handleBorrowError(res, error);
    }
}

async function getBorrows(req, res) {
    try {
        const records = await getDb().collection("borrows")
            .find({ userId: req.user.id }, {
                projection: {
                    bookId: 1, bookTitle: 1, bookImage: 1,
                    userId: 1, userName: 1, userEmail: 1, borrowDate: 1, returnDate: 1,
                },
            })
            .sort({ borrowDate: -1, _id: -1 })
            .toArray();
        return res.json(records);
    } catch {
        return res.status(500).json({ message: "Unable to retrieve borrows" });
    }
}

async function returnBook(req, res) {
    if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: "Invalid borrow ID" });
    }
    const _id = new ObjectId(req.params.id);
    try {
        const borrows = getDb().collection("borrows");
        const books = getDb().collection("books");
        await runTransaction(async session => {
            const record = await borrows.findOneAndDelete({ _id, userId: req.user.id }, { session });
            if (!record) {
                const exists = await borrows.findOne({ _id }, { session, projection: { _id: 1 } });
                if (exists) {
                    throw new BorrowError(403, "Only the borrower can return this book");
                }
                throw new BorrowError(404, "Borrow not found");
            }
            const result = await books.updateOne(
                { _id: record.bookId, $expr: { $lt: ["$availableCopies", "$totalCopies"] } },
                { $inc: { availableCopies: 1 }, $currentDate: { updatedAt: true } },
                { session }
            );
            if (!result.matchedCount) {
                throw new BorrowError(409, "Cannot restore stock for this book");
            }
        });
        return res.json({ message: "Book returned successfully" });
    } catch (error) {
        return handleBorrowError(res, error);
    }
}

module.exports = { borrowBook, getBorrows, returnBook };
