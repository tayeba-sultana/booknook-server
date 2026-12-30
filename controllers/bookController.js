const { ObjectId } = require("mongodb");
const { getDb } = require("../config/db");
const { isValidCategory } = require("../constants/bookCategories");
const { validateBookCreate } = require("../utils/bookValidation");

const allowedQueries = ["limit", "category", "search", "mine"];

// Only return known book fields, even if new private fields are added later.
const listProjection = {
    _id: 1,
    title: 1,
    author: 1,
    category: 1,
    image: 1,
    description: 1,
    totalCopies: 1,
    availableCopies: 1,
    "addedBy.name": 1,
    createdAt: 1,
    updatedAt: 1,
};

async function getBooks(req, res) {
    const query = req.query;
    for (const [key, value] of Object.entries(query)) {
        if (!allowedQueries.includes(key) || typeof value !== "string") {
            return res.status(400).json({ message: "Unknown or repeated query parameter" });
        }
    }

    const { limit, category, search, mine } = query;
    const filter = {};

    if (limit !== undefined && !/^[1-9]\d*$/.test(limit)) {
        return res.status(400).json({ message: "limit must be a positive integer" });
    }

    if (mine !== undefined && mine !== "true" && mine !== "false") {
        return res.status(400).json({ message: "mine must be true or false" });
    }
    if (mine === "true") {
        filter["addedBy.userId"] = req.user.id;
    }

    if (category !== undefined) {
        if (!isValidCategory(category)) {
            return res.status(400).json({ message: "Invalid book category" });
        }
        filter.category = category;
    }

    if (search !== undefined) {
        if (!search.trim() || search.length > 100 || search.includes("\0")) {
            return res.status(400).json({ message: "Provide a nonblank search of up to 100 characters without null bytes" });
        }
        const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const pattern = new RegExp(escaped, "i");
        filter.$or = [{ title: pattern }, { author: pattern }];
    }

    try {
        const cursor = getDb().collection("books")
            .find(filter, { projection: listProjection })
            .sort({ createdAt: -1, _id: -1 });

        if (limit !== undefined) {
            cursor.limit(Math.min(Number(limit), 100));
        }
        return res.json(await cursor.toArray());
    } catch {
        return res.status(500).json({ message: "Unable to retrieve books" });
    }
}

async function getBookById(req, res) {
    if (Object.keys(req.query).length) {
        return res.status(400).json({ message: "Book details do not accept query parameters" });
    }
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid book ID" });
    }

    try {
        const book = await getDb().collection("books").findOne(
            { _id: new ObjectId(id) },
            { projection: { ...listProjection, "addedBy.email": 1 } }
        );
        if (!book) {
            return res.status(404).json({ message: "Book not found" });
        }
        return res.json(book);
    } catch {
        return res.status(500).json({ message: "Unable to retrieve book" });
    }
}

async function createBook(req, res) {
    const { isValid, errors, data } = validateBookCreate(req.body);
    if (!isValid) {
        return res.status(400).json({ message: "Invalid book data", errors });
    }

    const { id, name, email } = req.user;
    const now = new Date();
    const book = {
        ...data,
        addedBy: { userId: id, name, email },
        createdAt: now,
        updatedAt: now,
    };

    try {
        const { insertedId } = await getDb().collection("books").insertOne(book);
        return res.status(201).json({
            message: "Book created successfully",
            book: { ...book, _id: insertedId, addedBy: { name, email } },
        });
    } catch {
        return res.status(500).json({ message: "Unable to create book" });
    }
}

module.exports = { getBooks, getBookById, createBook };
