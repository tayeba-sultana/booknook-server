const express = require("express");
const { verifyJwt } = require("../middlewares/verifyJwt");
const { borrowBook, getBorrows, returnBook } = require("../controllers/borrowController");

const router = express.Router();

router.post("/", verifyJwt, borrowBook);
router.get("/", verifyJwt, getBorrows);
router.delete("/:id", verifyJwt, returnBook);

module.exports = router;
