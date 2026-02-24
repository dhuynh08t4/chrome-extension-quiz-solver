// Background service worker for Gemini API calls

const MODELS_PRIORITY = [
    'gemini-3-flash-preview',
    'gemini-3-pro-preview',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
];

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "ask_gemini") {
        handleGeminiRequest(request.payload)
            .then(response => sendResponse({ status: "success", data: response }))
            .catch(error => sendResponse({ status: "error", message: error.message }));
        return true; // Keep channel open for async response
    }
});

async function handleGeminiRequest(payload) {
    const { apiKey, question, options } = payload;
    if (!apiKey) throw new Error("API Key is missing.");

    const prompt = `
    You are a quiz solving assistant. 
    Given a question and a list of options, respond ONLY with the index of the correct answer (0-indexed).
    If there are no options, provide a very short direct answer.
    
    Question: "${question}"
    Options: ${JSON.stringify(options)}
    
    Respond in JSON format: {"index": 0, "reason": "brief reason"}
  `;

    let lastError = null;

    for (const model of MODELS_PRIORITY) {
        console.log(`Trying model: ${model}...`);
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
                console.warn(`Model ${model} hit quota limit (429). Trying next fallback...`);
                lastError = new Error("Tất cả các model đều hết Quota (429).");
                continue;
            }

            if (!response.ok) {
                const errorBody = await response.text();
                // If it's another type of error, we might still want to try next model, 
                // but usually status 404 or 400 means model name error or bad prompt.
                // We'll fallback for any non-ok response for safety, except maybe 403 (invalid key)?
                if (response.status === 403 || response.status === 400) {
                    throw new Error(`Gemini API error: ${response.status} - ${errorBody}`);
                }
                console.error(`Error with ${model}:`, errorBody);
                lastError = new Error(`Lỗi từ ${model}: ${response.status}`);
                continue;
            }

            const result = await response.json();
            if (!result.candidates || !result.candidates[0]) {
                throw new Error("AI không trả về kết quả.");
            }

            const content = result.candidates[0].content.parts[0].text;
            const jsonMatch = content.match(/\{.*\}/s);
            if (jsonMatch) {
                return JSON.parse(jsonMatch[0]);
            }
            throw new Error("Could not parse AI response as JSON");

        } catch (err) {
            console.error(`Attempt with ${model} failed:`, err.message);
            lastError = err;
            // If it's an abort or network error, let's try next model too
            continue;
        }
    }

    throw lastError || new Error("Không thể lấy câu trả lời từ bất kỳ model nào.");
}
