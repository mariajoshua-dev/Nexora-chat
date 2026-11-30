const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { HttpsError, onCall } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");

initializeApp();

const db = getFirestore();
const openAIKey = defineSecret("OPENAI_API_KEY");
const MAX_PROMPT_LENGTH = 4000;
const RATE_LIMIT_REQUESTS = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;

async function enforceRateLimit(uid) {
    const ref = db.collection("nexora_ai_rate_limits").doc(uid);
    const now = Date.now();

    await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref);
        const windowStartedAtMs = snapshot.exists ? snapshot.get("windowStartedAtMs") : 0;
        const requestCount = snapshot.exists ? snapshot.get("requestCount") : 0;

        if (now - windowStartedAtMs < RATE_LIMIT_WINDOW_MS && requestCount >= RATE_LIMIT_REQUESTS) {
            throw new HttpsError("resource-exhausted", "Too many Nexora AI requests. Try again in a minute.");
        }

        if (!snapshot.exists || now - windowStartedAtMs >= RATE_LIMIT_WINDOW_MS) {
            transaction.set(ref, { windowStartedAtMs: now, requestCount: 1 });
        } else {
            transaction.update(ref, { requestCount: requestCount + 1 });
        }
    });
}

exports.nexoraAI = onCall({
    region: "us-central1",
    secrets: [openAIKey],
    timeoutSeconds: 60,
    maxInstances: 10
}, async (request) => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Sign in to use Nexora AI.");
    }

    const prompt = typeof request.data?.prompt === "string" ? request.data.prompt.trim() : "";
    if (!prompt) {
        throw new HttpsError("invalid-argument", "Enter a prompt for Nexora AI.");
    }
    if (prompt.length > MAX_PROMPT_LENGTH) {
        throw new HttpsError("invalid-argument", `Prompts must be ${MAX_PROMPT_LENGTH} characters or fewer.`);
    }

    try {
        await enforceRateLimit(request.auth.uid);
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        logger.error("Nexora AI rate limit check failed", error);
        throw new HttpsError("internal", "Nexora AI is temporarily unavailable.");
    }

    let response;
    try {
        response = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${openAIKey.value()}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: process.env.OPENAI_MODEL || "gpt-4o-mini",
                messages: [
                    { role: "system", content: "You are Nexora AI, a helpful assistant. Be clear, accurate, and concise." },
                    { role: "user", content: prompt }
                ],
                max_tokens: 800
            }),
            signal: AbortSignal.timeout(45000)
        });
    } catch (error) {
        logger.error("Nexora AI provider request failed", { message: error.message });
        throw new HttpsError("unavailable", "Nexora AI could not reach its AI provider. Please try again.");
    }

    if (!response.ok) {
        logger.error("Nexora AI provider returned an error", { status: response.status });
        throw new HttpsError("unavailable", "Nexora AI is temporarily unavailable. Please try again.");
    }

    let payload;
    try {
        payload = await response.json();
    } catch (error) {
        logger.error("Nexora AI provider returned invalid JSON", { message: error.message });
        throw new HttpsError("unavailable", "Nexora AI returned an invalid response.");
    }

    const reply = typeof payload.choices?.[0]?.message?.content === "string"
        ? payload.choices[0].message.content.trim()
        : "";
    if (!reply) {
        throw new HttpsError("unavailable", "Nexora AI returned an empty response.");
    }

    return { reply };
});
