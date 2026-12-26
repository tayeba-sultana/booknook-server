const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Root route
app.get("/", (req, res) => {
    res.send("BookNook server is running");
});

// Start server
app.listen(port, () => {
    console.log(`BookNook server running on port ${port}`);
});