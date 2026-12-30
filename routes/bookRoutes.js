const express = require("express");
const { verifyJwt } = require("../middlewares/verifyJwt");
const {
    getBooks, getBookById, createBook, requireBookOwner, updateBook, deleteBook,
} = require("../controllers/bookController");

const router = express.Router();

function authenticateIfMine(req, res, next) {
    if (req.query.mine === "true") {
        return verifyJwt(req, res, next);
    }
    return next();
}

router.get("/", authenticateIfMine, getBooks);
router.post("/", verifyJwt, createBook);
router.get("/:id", verifyJwt, getBookById);
router.patch("/:id", verifyJwt, requireBookOwner, updateBook);
router.delete("/:id", verifyJwt, requireBookOwner, deleteBook);

module.exports = router;
