// Background service worker for Gemini API calls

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

    if (!apiKey) throw new Error("API Key is missing. Please set it in the extension popup.");

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent`;

    const prompt = `
    You are a quiz solving assistant. 
    Given a question and a list of options, respond ONLY with the index of the correct answer (0-indexed).
    If there are no options, provide a very short direct answer.
    
    Question: "${question}"
    Options: ${JSON.stringify(options)}
    
    Respond in JSON format: {"index": 0, "reason": "brief reason"}
  `;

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

    if (!response.ok) {
        const errorBody = await response.text();
        console.error("Gemini API Error Detail:", errorBody); // Log full error to background console
        throw new Error(`Gemini API error: ${response.status}. Kiểm tra Console của Background Script để xem chi tiết.`);
    }

    const result = await response.json();
    const content = result.candidates[0].content.parts[0].text;

    // Clean up markdown if AI returns it
    const jsonMatch = content.match(/\{.*\}/s);
    if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
    }

    throw new Error("Could not parse AI response as JSON");
}
