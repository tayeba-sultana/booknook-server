// Must match the frontend category names (booknook-client/src/lib/book-categories.ts) exactly
const BOOK_CATEGORIES = Object.freeze([
    "Fiction",
    "Science",
    "History",
    "Kids",
    "Islamic",
    "Engineering",
    "Programming",
    "Others",
]);

const BOOK_CATEGORY_SET = new Set(BOOK_CATEGORIES);

// Exact, case-sensitive check against the supported categories
function isValidCategory(category) {
    return typeof category === "string" && BOOK_CATEGORY_SET.has(category);
}

module.exports = {
    BOOK_CATEGORIES,
    isValidCategory,
};
