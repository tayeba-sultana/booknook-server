const { BOOK_CATEGORIES, isValidCategory } = require("../constants/bookCategories");

// Only these fields may come from the client.
// Server-managed fields (availableCopies, addedBy, createdAt, updatedAt, _id) are never copied from input.
const CLIENT_BOOK_FIELDS = [
    "title",
    "author",
    "category",
    "image",
    "description",
    "totalCopies",
];

function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidHttpUrl(value) {
    try {
        const url = new URL(value);
        return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
    } catch {
        return false;
    }
}

function isPositiveInteger(value) {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function validateTextField(fieldName, rawValue, isRequired) {
    if (rawValue === undefined) {
        return isRequired ? { error: `${fieldName} is required` } : { skip: true };
    }

    if (typeof rawValue !== "string") {
        return { error: `${fieldName} must be a string` };
    }

    const trimmed = rawValue.trim();
    if (!trimmed) {
        return { error: `${fieldName} cannot be empty` };
    }

    return { value: trimmed };
}

function validateCategoryField(rawValue, isRequired) {
    const textResult = validateTextField("category", rawValue, isRequired);
    if (textResult.error || textResult.skip) {
        return textResult;
    }

    if (!isValidCategory(textResult.value)) {
        return { error: `category must be one of: ${BOOK_CATEGORIES.join(", ")}` };
    }

    return { value: textResult.value };
}

function validateImageField(rawValue, isRequired) {
    const textResult = validateTextField("image", rawValue, isRequired);
    if (textResult.error || textResult.skip) {
        return textResult;
    }

    if (!isValidHttpUrl(textResult.value)) {
        return { error: "image must be a valid HTTP or HTTPS URL" };
    }

    return { value: textResult.value };
}

function validateTotalCopiesField(rawValue, isRequired) {
    if (rawValue === undefined) {
        return isRequired ? { error: "totalCopies is required" } : { skip: true };
    }

    if (!isPositiveInteger(rawValue)) {
        return { error: "totalCopies must be a positive integer" };
    }

    return { value: rawValue };
}

const FIELD_VALIDATORS = {
    title: (rawValue, isRequired) => validateTextField("title", rawValue, isRequired),
    author: (rawValue, isRequired) => validateTextField("author", rawValue, isRequired),
    category: validateCategoryField,
    image: validateImageField,
    description: (rawValue, isRequired) => validateTextField("description", rawValue, isRequired),
    totalCopies: validateTotalCopiesField,
};

function validateBookFields(input, isCreate) {
    const errors = {};
    const data = {};

    if (!isPlainObject(input)) {
        errors.general = "Request body must be a JSON object";
        return { isValid: false, errors, data };
    }

    let providedCount = 0;

    for (const fieldName of CLIENT_BOOK_FIELDS) {
        const rawValue = input[fieldName];

        // For updates, only validate fields that were actually sent
        if (!isCreate && rawValue === undefined) {
            continue;
        }

        providedCount += 1;
        const result = FIELD_VALIDATORS[fieldName](rawValue, isCreate);

        if (result.error) {
            errors[fieldName] = result.error;
        } else if (!result.skip) {
            data[fieldName] = result.value;
        }
    }

    if (isCreate) {
        // Server initializes availableCopies from validated totalCopies (never from client input)
        if (data.totalCopies !== undefined) {
            data.availableCopies = data.totalCopies;
        }
    } else if (providedCount === 0) {
        errors.general = `At least one updatable field is required (${CLIENT_BOOK_FIELDS.join(", ")})`;
    }

    return {
        isValid: Object.keys(errors).length === 0,
        errors,
        data,
    };
}

/**
 * Validates and sanitizes client data for creating a book.
 * - Returns { isValid, errors, data }.
 * - data contains trimmed text fields and availableCopies initialized to totalCopies.
 * - Client-provided availableCopies, addedBy, createdAt and updatedAt are ignored.
 * - The future controller must attach addedBy (authenticated user) and timestamps (new Date()).
 */
function validateBookCreate(input) {
    return validateBookFields(input, true);
}

/**
 * Validates and sanitizes client data for updating an existing book.
 * - Only provided client-editable fields are validated and returned in data.
 * - Client-provided availableCopies, addedBy, createdAt and updatedAt are ignored.
 * - The future controller must set updatedAt itself and handle any stock adjustments explicitly.
 */
function validateBookUpdate(input) {
    return validateBookFields(input, false);
}

module.exports = {
    validateBookCreate,
    validateBookUpdate,
};
