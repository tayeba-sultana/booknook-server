const express = require("express");
const cors = require("cors");
const { connectToMongoDB, getDb, safeMessage } = require("./config/db");
const { verifyJwt } = require("./middlewares/verifyJwt");
const bookRoutes = require("./routes/bookRoutes");
const borrowRoutes = require("./routes/borrowRoutes");

const app = express();
const port = process.env.PORT || 5000;

// Intended frontend origins: BETTER_AUTH_URL (dev or production) plus local dev origin
const allowedOrigins = new Set();
if (process.env.NODE_ENV !== "production") {
    allowedOrigins.add("http://localhost:3000");
}
if (process.env.BETTER_AUTH_URL) {
    try {
        allowedOrigins.add(new URL(process.env.BETTER_AUTH_URL).origin);
    } catch {
        // Invalid BETTER_AUTH_URL is reported clearly by the JWT configuration check.
    }
}

// Middleware
app.use(cors({
    origin(origin, callback) {
        // Requests without an Origin header (curl, health checks, same-server calls) are allowed
        if (!origin || allowedOrigins.has(origin)) {
            return callback(null, true);
        }
        return callback(null, false);
    },
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json());
// Malformed JSON fails before the request reaches the book controller.
app.use(["/books", "/borrows"], (error, req, res, next) => {
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Invalid JSON request body" });
    }
    next(error);
});
app.use("/books", bookRoutes);
app.use("/borrows", borrowRoutes);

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

// Protected route: returns only the authenticated user's verified identity
app.get("/auth/me", verifyJwt, (req, res) => {
    res.json({
        id: req.user.id,
        name: req.user.name,
        email: req.user.email,
    });
});

// Start the server only after the database connection succeeds
async function startServer() {
    try {
        await connectToMongoDB();
        await getDb().collection("borrows").createIndex(
            { bookId: 1, userId: 1 },
            { unique: true }
        );

        app.listen(port, () => {
            console.log(`BookNook server running on port ${port}`);
        });
    } catch (error) {
        console.error("Database connection or borrow index initialization failed", error.code);
        process.exit(1);
    }
}

startServer();
