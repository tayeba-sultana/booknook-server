// Errors caused by the client's JWT itself (map to HTTP 401).
// Anything else (JWKS fetch/network failures, malformed remote key sets, unexpected
// runtime errors) is treated as a temporary authentication service failure (HTTP 503).
const CLIENT_TOKEN_ERROR_CODES = new Set([
    "ERR_JWT_EXPIRED",
    "ERR_JWT_CLAIM_VALIDATION_FAILED",
    "ERR_JWT_INVALID",
    "ERR_JWS_INVALID",
    "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
    "ERR_JOSE_ALG_NOT_ALLOWED",
    "ERR_JOSE_NOT_SUPPORTED",
    "ERR_JWKS_NO_MATCHING_KEY",
]);

// jose checks presence for requiredClaims and validates exp/aud/iss values.
const REQUIRED_CLAIMS = ["exp", "sub", "name", "email"];

class JwtConfigError extends Error {}

// Validates JWT environment variables and derives issuer and JWKS URL.
function validateJwtConfig(env = process.env) {
    const rawBaseUrl = env.BETTER_AUTH_URL;
    if (typeof rawBaseUrl !== "string" || !rawBaseUrl.trim()) {
        throw new JwtConfigError("JWT configuration error: BETTER_AUTH_URL environment variable is missing or empty");
    }

    let parsedUrl;
    try {
        parsedUrl = new URL(rawBaseUrl.trim());
    } catch {
        throw new JwtConfigError("JWT configuration error: BETTER_AUTH_URL must be a valid HTTP or HTTPS URL");
    }

    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new JwtConfigError("JWT configuration error: BETTER_AUTH_URL must use http:// or https://");
    }

    if (parsedUrl.username || parsedUrl.password) {
        throw new JwtConfigError("JWT configuration error: BETTER_AUTH_URL must not contain embedded credentials");
    }

    if (parsedUrl.search || parsedUrl.hash) {
        throw new JwtConfigError("JWT configuration error: BETTER_AUTH_URL must not contain a query string or hash");
    }

    const baseUrl = `${parsedUrl.origin}${parsedUrl.pathname.replace(/\/+$/, "")}`;

    const rawAudience = env.JWT_AUDIENCE;
    if (typeof rawAudience !== "string" || !rawAudience.trim()) {
        throw new JwtConfigError("JWT configuration error: JWT_AUDIENCE environment variable is missing or empty");
    }

    return {
        issuer: baseUrl,
        audience: rawAudience.trim(),
        jwksUrl: `${baseUrl}/api/auth/jwks`,
    };
}

// Cached per process so config and the remote JWKS verifier are never rebuilt per request.
let cachedConfig = null;
let verifierPromise = null;

function getJwtConfig() {
    if (!cachedConfig) {
        cachedConfig = validateJwtConfig(process.env);
    }
    return cachedConfig;
}

async function createVerifier() {
    // Dynamic import keeps CommonJS compatible with ESM-only jose versions.
    const { jwtVerify, createRemoteJWKSet } = await import("jose");
    const config = getJwtConfig();

    // One shared remote JWKS function: jose caches keys, deduplicates fetches and handles kid rotation.
    const jwks = createRemoteJWKSet(new URL(config.jwksUrl), {
        timeoutDuration: 5000,
        cooldownDuration: 30000,
        cacheMaxAge: 600000,
    });

    return { jwtVerify, jwks, config };
}

function getVerifier() {
    if (!verifierPromise) {
        verifierPromise = createVerifier().catch((error) => {
            verifierPromise = null;
            throw error;
        });
    }
    return verifierPromise;
}

function extractBearerToken(req) {
    const header = req.headers.authorization;

    if (typeof header !== "string" || !header.trim()) {
        return { error: "Missing Authorization header" };
    }

    const match = /^Bearer ([^\s]+)$/i.exec(header.trim());
    if (!match) {
        return { error: "Invalid Authorization header format. Expected: Bearer <token>" };
    }

    const token = match[1];
    const parts = token.split(".");
    if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
        return { error: "Malformed JWT" };
    }

    return { token };
}

function validateUserClaims(payload) {
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
        return "Token must include a valid expiration claim";
    }
    if (typeof payload.sub !== "string" || !payload.sub.trim()) {
        return "Token must include a valid subject claim";
    }
    if (typeof payload.name !== "string" || !payload.name.trim()) {
        return "Token must include a valid name claim";
    }
    if (typeof payload.email !== "string" || !payload.email.trim()) {
        return "Token must include a valid email claim";
    }
    return null;
}

async function verifyJwt(req, res, next) {
    const { token, error: headerError } = extractBearerToken(req);
    if (headerError) {
        return res.status(401).json({ message: headerError });
    }

    let verifier;
    try {
        verifier = await getVerifier();
    } catch (error) {
        if (error instanceof JwtConfigError) {
            console.error(error.message);
            return res.status(500).json({ message: "Authentication is not configured on the server" });
        }
        console.error("Failed to initialize JWT verifier:", (error && error.name) || "UnknownError");
        res.set("Retry-After", "30");
        return res.status(503).json({ message: "Authentication service is temporarily unavailable" });
    }

    try {
        const { payload } = await verifier.jwtVerify(token, verifier.jwks, {
            algorithms: ["EdDSA"],
            issuer: verifier.config.issuer,
            audience: verifier.config.audience,
            requiredClaims: REQUIRED_CLAIMS,
            clockTolerance: 5,
        });

        const claimError = validateUserClaims(payload);
        if (claimError) {
            return res.status(401).json({ message: claimError });
        }

        // Identity comes only from verified token claims; sub is the stable user ID.
        req.user = {
            id: payload.sub,
            name: payload.name,
            email: payload.email,
        };

        return next();
    } catch (error) {
        const code = error && typeof error.code === "string" ? error.code : "";

        if (CLIENT_TOKEN_ERROR_CODES.has(code)) {
            // Log only the safe error code — never the token, claims or authorization header.
            console.warn("JWT verification rejected:", code);
            if (code === "ERR_JWT_EXPIRED") {
                return res.status(401).json({ message: "Authentication token has expired" });
            }
            return res.status(401).json({ message: "Invalid authentication token" });
        }

        console.error("JWKS verification service error:", code || (error && error.name) || "UnknownError");
        res.set("Retry-After", "30");
        return res.status(503).json({ message: "Authentication service is temporarily unavailable. Please try again later." });
    }
}

module.exports = {
    verifyJwt,
    validateJwtConfig,
};
