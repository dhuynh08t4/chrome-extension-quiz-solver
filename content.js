// Content script to read questions and click answers

console.log("Quiz Solver Content Script Loaded");

// --- CONFIGURATION ---
const QUESTION_SELECTORS = [
    '.question-panel__content',
    // '.question-text',
    // '.question'
];

const OPTION_SELECTORS = [
    '.mc-text-question__radio-answer',
    // '.option',
    // '.choice'
];

const NEXT_BUTTON_SELECTOR = '.ant-btn.btn-primary';
// ----------------------

let isAutoSolving = false;
let currentApiKey = "";

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "solve") {
        currentApiKey = request.apiKey;
        isAutoSolving = request.auto || false;

        runSolver(sendResponse);
        return true; // Keep open for async
    }

    if (request.action === "stop") {
        isAutoSolving = false;
        sendResponse({ status: "stopped" });
    }
});

async function runSolver(sendResponse) {
    try {
        const results = await solveQuiz(currentApiKey);
        if (sendResponse) sendResponse({ status: "success", data: results });

        if (isAutoSolving && !results.error) {
            // Wait for next button and click
            await new Promise(r => setTimeout(r, 1000 + Math.random() * 2000));
            const nextButton = document.querySelector(NEXT_BUTTON_SELECTOR);

            if (nextButton) {
                if (nextButton.disabled || nextButton.classList.contains('ant-btn-disabled')) {
                    console.log("Next button is disabled, stopping auto-solve.");
                    isAutoSolving = false;
                    return;
                }

                nextButton.click();
                console.log("Next button clicked, waiting for next question...");

                // Wait for page to update (random 2s as requested)
                const delay = 2000 + Math.random() * 1000;
                setTimeout(() => {
                    if (isAutoSolving) runSolver();
                }, delay);
            } else {
                console.log("Next button not found, stopping auto-solve.");
                isAutoSolving = false;
            }
        }
    } catch (err) {
        if (sendResponse) sendResponse({ status: "error", error: err.message });
        isAutoSolving = false;
    }
}

async function solveQuiz(apiKey) {
    // 1. Try to find the question
    let questionText = "";
    for (const selector of QUESTION_SELECTORS) {
        const element = document.querySelector(selector);
        if (element && element.innerText.trim().length > 10) {
            questionText = element.innerText.trim();
            element.style.border = "2px solid #00ff00"; // Highlight found question
            break;
        }
    }

    if (!questionText) {
        return { error: "Could not find question text" };
    }

    // 2. Try to find options
    let options = [];
    for (const selector of OPTION_SELECTORS) {
        const elements = document.querySelectorAll(selector);
        if (elements.length >= 2) {
            options = Array.from(elements).filter(el => el.innerText.trim().length > 0);
            if (options.length >= 2) break;
        }
    }

    if (options.length === 0) {
        return { error: "Could not find options" };
    }

    const optionsTexts = options.map(o => o.innerText.trim());

    // 3. Send to Gemini via Background Script
    try {
        const aiResult = await new Promise((resolve, reject) => {
            chrome.runtime.sendMessage({
                action: "ask_gemini",
                payload: {
                    apiKey,
                    question: questionText,
                    options: optionsTexts
                }
            }, response => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                } else if (response.status === "success") {
                    resolve(response.data);
                } else {
                    reject(new Error(response.message));
                }
            });
        });

        const targetIndex = aiResult.index;
        const targetOption = options[targetIndex] || options[0];

        console.log("Gemini suggest index:", targetIndex);
        console.log("Reason:", aiResult.reason);

        // Simulate click
        // find the input and click, if not found, click the option
        let input = targetOption.querySelector('input');
        if (input) {
            input.click();
        } else {
            targetOption.click();
        }
        targetOption.style.backgroundColor = "rgba(0, 255, 0, 0.2)";
        targetOption.scrollIntoView({ behavior: 'smooth', block: 'center' });

        return {
            question: questionText,
            answerPicked: targetOption.innerText.trim(),
            reason: aiResult.reason
        };
    } catch (err) {
        console.error("Gemini solving error:", err);
        alert("AI Error: " + err.message);
        return { error: "AI Error: " + err.message };
    }
}
