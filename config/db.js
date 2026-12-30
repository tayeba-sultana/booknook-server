const dns = require("node:dns");
const { MongoClient } = require("mongodb");
const dotenv = require("dotenv");

// Development-only DNS workaround for MongoDB Atlas SRV lookups
if (process.env.NODE_ENV !== "production") {
    dns.setServers(["8.8.8.8", "8.8.4.4"]);
}

dotenv.config();

// One reusable MongoDB client and database shared by the whole app
let client = null;
let db = null;
let connectingPromise = null;

// Hide the connection string if it ever appears in an error message
function safeMessage(error) {
    const uri = process.env.MONGODB_URI;
    const message = (error && error.message) || "Unknown error";
    return uri ? message.replaceAll(uri, "[REDACTED]") : message;
}

// Connect once to MongoDB Atlas and reuse the same client on later calls
async function connectToMongoDB() {
    if (db) {
        return db;
    }

    if (connectingPromise) {
        return connectingPromise;
    }

    connectingPromise = (async () => {
        const uri = process.env.MONGODB_URI;
        const dbName = process.env.DB_NAME || "booknook";

        if (!uri) {
            throw new Error("MONGODB_URI is missing from .env");
        }

        const newClient = new MongoClient(uri);
        try {
            await newClient.connect();
            client = newClient;
            db = client.db(dbName);
            console.log("MongoDB connected successfully");
            return db;
        } catch (error) {
            await newClient.close().catch(() => {});
            throw error;
        }
    })();

    try {
        return await connectingPromise;
    } finally {
        connectingPromise = null;
    }
}

// Reusable database access for future book and borrow controllers
function getDb() {
    if (!db) {
        throw new Error("Database is not connected yet. Call connectToMongoDB() first.");
    }
    return db;
}

// Reusable client access (useful for sessions/transactions later)
function getClient() {
    if (!client) {
        throw new Error("MongoDB client is not connected yet. Call connectToMongoDB() first.");
    }
    return client;
}

module.exports = {
    connectToMongoDB,
    getDb,
    getClient,
    safeMessage,
};
