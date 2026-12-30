const express = require("express");
const { verifyJwt } = require("../middlewares/verifyJwt");
const { getBooks, getBookById } = require("../controllers/bookController");

const router = express.Router();

function authenticateIfMine(req, res, next) {
    if (req.query.mine === "true") {
        return verifyJwt(req, res, next);
    }
    return next();
}

router.get("/", authenticateIfMine, getBooks);
router.get("/:id", verifyJwt, getBookById);

module.exports = router;
