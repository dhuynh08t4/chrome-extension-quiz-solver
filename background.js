// Background service worker for Gemini API calls

const MODELS_PRIORITY = [
    'gemini-3-flash-preview',
    'gemini-3-pro-preview',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
];

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "ask_gemini") {
        handleGeminiRequestWithRotation(request.payload)
            .then(response => sendResponse({ status: "success", data: response }))
            .catch(error => sendResponse({ status: "error", message: error.message }));
        return true;
    }
});

async function handleGeminiRequestWithRotation(payload) {
    const { apiKeys, question, options } = payload;
    if (!apiKeys || apiKeys.length === 0) throw new Error("API Keys are missing.");

    // Randomize first key
    let shuffledKeys = [...apiKeys].sort(() => Math.random() - 0.5);
    let lastError = null;

    for (const apiKey of shuffledKeys) {
        console.log(`Using API Key: ${apiKey.substring(0, 8)}...`);
        try {
            const result = await handleGeminiWithModelFallback(apiKey, question, options);
            return result;
        } catch (err) {
            console.warn(`Key ${apiKey.substring(0, 8)} failed all models. Trying next key...`);
            lastError = err;
            continue;
        }
    }

    throw lastError || new Error("Tất cả các API Keys đều thất bại.");
}

async function handleGeminiWithModelFallback(apiKey, question, options) {
    const prompt = `
    You are a quiz solving assistant. 
    Given a question and a list of options, respond ONLY with the index of the correct answer (0-indexed).
    If there are no options, provide a very short direct answer.
    
    Question: "${question}"
    Options: ${JSON.stringify(options)}
    
    Respond in JSON format: {"index": 0, "reason": "brief reason"}
  `;

    let lastModelError = null;

    for (const model of MODELS_PRIORITY) {
        console.log(`  Trying model: ${model}...`);
        try {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKey
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [{ text: prompt }]
                    }]
                })
            });

            if (response.status === 429) {
                console.warn(`    Model ${model} hit quota limit (429).`);
                lastModelError = new Error("Quota 429");
                continue;
            }

            if (!response.ok) {
                const errorBody = await response.text();
                // If it's 403 (Invalid Key), we should stop trying models with THIS key
                if (response.status === 403) {
                    throw new Error("Invalid API Key");
                }
                console.error(`    Error with ${model}:`, errorBody);
                lastModelError = new Error(`Status ${response.status}`);
                continue;
            }

            const result = await response.json();
            if (!result.candidates || !result.candidates[0]) {
                lastModelError = new Error("No candidates");
                continue;
            }

            const content = result.candidates[0].content.parts[0].text;
            const jsonMatch = content.match(/\{.*\}/s);
            if (jsonMatch) {
                return JSON.parse(jsonMatch[0]);
            }
            lastModelError = new Error("Parse error");
            continue;

        } catch (err) {
            if (err.message === "Invalid API Key") throw err; // Bubble up to key rotation
            console.error(`    Attempt failed:`, err.message);
            lastModelError = err;
            continue;
        }
    }

    throw lastModelError || new Error("All models failed for this key");
}
