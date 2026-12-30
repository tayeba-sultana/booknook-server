const express = require("express");
const cors = require("cors");
const { connectToMongoDB, getDb, safeMessage } = require("./config/db");

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Root route
app.get("/", (req, res) => {
    res.send("BookNook server is running");
});

// Health route: checks the database connection using ping
app.get("/health", async (req, res) => {
    try {
        await getDb().command({ ping: 1 });
        res.json({ status: "ok", database: "connected" });
    } catch (error) {
        console.error("MongoDB ping failed:", safeMessage(error));
        res.status(503).json({ status: "error", database: "disconnected" });
    }
});

// Start the server only after the database connection succeeds
async function startServer() {
    try {
        await connectToMongoDB();

        app.listen(port, () => {
            console.log(`BookNook server running on port ${port}`);
        });
    } catch (error) {
        console.error("Failed to connect to MongoDB:", safeMessage(error));
        process.exit(1);
    }
}

startServer();
