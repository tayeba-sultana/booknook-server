const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const dns = require("node:dns");
if (process.env.NODE_ENV !== "production") {
    dns.setServers(["8.8.8.8", "8.8.4.4"]);
}
const { MongoClient } = require("mongodb");

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;
const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || "booknook";

// One reusable MongoDB connection shared by the whole app
let client;
let db;

// Hide the connection string if it ever appears in an error message
function safeMessage(error) {
    const message = error.message || "Unknown error";
    return uri ? message.replaceAll(uri, "[REDACTED]") : message;
}

// Connect once to MongoDB Atlas
async function connectToMongoDB() {
    if (!uri) {
        throw new Error("MONGODB_URI is missing from .env");
    }

    client = new MongoClient(uri);
    await client.connect();
    db = client.db(dbName);
    console.log("MongoDB connected successfully");
}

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
        await db.command({ ping: 1 });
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