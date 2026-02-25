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

let isAutoSolving = false;
let isPaused = false;
let currentApiKeys = [];
let baseWait = 1000;
let deltaWait = 2000;
let widget = null;
let countdownInterval = null;

// --- WIDGET UI ---
const WIDGET_STYLE = `
    #quiz-solver-widget {
        position: fixed;
        top: 20px;
        right: 20px;
        width: 280px;
        background: rgba(15, 23, 42, 0.85);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 16px;
        padding: 16px;
        color: white;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.4);
        z-index: 999999;
        transition: all 0.3s ease;
    }
    .widget-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 12px;
        font-weight: 600;
        font-size: 14px;
        color: #38bdf8;
    }
    .widget-info {
        font-size: 11px;
        color: rgba(255, 255, 255, 0.8);
        margin-bottom: 12px;
        line-height: 1.4;
    }
    .info-label {
        font-weight: 600;
        color: rgba(255, 255, 255, 0.4);
        text-transform: uppercase;
        letter-spacing: 0.05em;
        margin-top: 6px;
    }
    .info-value {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        margin-bottom: 4px;
    }
    .widget-controls {
        display: flex;
        gap: 8px;
    }
    .widget-btn {
        flex: 1;
        padding: 8px;
        border-radius: 8px;
        border: none;
        cursor: pointer;
        font-size: 12px;
        font-weight: 600;
        transition: all 0.2s;
    }
    .btn-pause { background: rgba(245, 158, 11, 0.2); color: #fbbf24; }
    .btn-pause:hover { background: rgba(245, 158, 11, 0.3); }
    .btn-continue { background: rgba(34, 197, 94, 0.2); color: #4ade80; }
    .btn-continue:hover { background: rgba(34, 197, 94, 0.3); }
    .btn-stop { background: rgba(239, 68, 68, 0.2); color: #f87171; }
    .btn-stop:hover { background: rgba(239, 68, 68, 0.3); }
    .btn-next { background: rgba(56, 189, 248, 0.2); color: #38bdf8; }
    .btn-next:hover { background: rgba(56, 189, 248, 0.3); }
    .countdown-timer {
        color: #f472b6;
        font-weight: 700;
    }
`;

let activeCallback = null;

function createWidget() {
    if (widget) return;

    if (!document.getElementById('quiz-widget-style')) {
        const style = document.createElement('style');
        style.id = 'quiz-widget-style';
        style.textContent = WIDGET_STYLE;
        document.head.appendChild(style);
    }

    widget = document.createElement('div');
    widget.id = 'quiz-solver-widget';
    widget.innerHTML = `
        <div class="widget-header">
            <span>Quiz Solver Active</span>
            <div id="widget-status-dot" style="width: 8px; height: 8px; background: #4ade80; border-radius: 50%;"></div>
        </div>
        <div class="widget-info">
            <div class="info-label">Câu hỏi</div>
            <div id="w-question" class="info-value">Đang quét...</div>
            <div class="info-label">Đáp án</div>
            <div id="w-answer" class="info-value">-</div>
            <div id="w-timer-container" class="info-label" style="display:none; margin-top: 10px; font-size: 12px; color: #fff;">
                Đang đợi: <span id="w-timer" class="countdown-timer">0</span>s
            </div>
        </div>
        <div class="widget-controls">
            <button id="w-next-btn" class="widget-btn btn-next">Next</button>
            <button id="w-pause-btn" class="widget-btn btn-pause">Tạm dừng</button>
            <button id="w-stop-btn" class="widget-btn btn-stop">Dừng hẳn</button>
        </div>
    `;
    document.body.appendChild(widget);

    document.getElementById('w-next-btn').onclick = skipWait;
    document.getElementById('w-pause-btn').onclick = togglePause;
    document.getElementById('w-stop-btn').onclick = stopSolving;
}

function skipWait() {
    if (countdownInterval && activeCallback) {
        clearInterval(countdownInterval);
        countdownInterval = null;
        const cb = activeCallback;
        activeCallback = null;
        document.getElementById('w-timer-container').style.display = 'none';
        cb();
    }
}

function updateWidget(data) {
    if (!widget) createWidget();
    if (data.question) document.getElementById('w-question').textContent = data.question;
    if (data.answer) document.getElementById('w-answer').textContent = data.answer;
}

function startCountdown(miliseconds, callback) {
    const container = document.getElementById('w-timer-container');
    const timerEl = document.getElementById('w-timer');
    const seconds = miliseconds / 1000;
    container.style.display = 'block';

    let remaining = Math.ceil(seconds);
    timerEl.textContent = remaining;

    if (countdownInterval) clearInterval(countdownInterval);
    activeCallback = callback;

    countdownInterval = setInterval(() => {
        if (isPaused) return; // Freeze timer when paused
        remaining--;
        timerEl.textContent = Math.max(0, remaining);
        if (remaining <= 0) {
            clearInterval(countdownInterval);
            countdownInterval = null;
            activeCallback = null;
            container.style.display = 'none';
            callback();
        }
    }, 1000);
}

function togglePause() {
    isPaused = !isPaused;
    const btn = document.getElementById('w-pause-btn');
    const dot = document.getElementById('widget-status-dot');

    btn.textContent = isPaused ? 'Tiếp tục' : 'Tạm dừng';
    btn.className = `widget-btn ${isPaused ? 'btn-continue' : 'btn-pause'}`;
    dot.style.background = isPaused ? '#fbbf24' : '#4ade80';
}

function stopSolving() {
    isAutoSolving = false;
    if (widget) {
        widget.remove();
        widget = null;
    }
    if (countdownInterval) clearInterval(countdownInterval);
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "solve") {
        currentApiKeys = request.apiKeys;
        isAutoSolving = request.auto || false;
        baseWait = request.baseWait || 1000;
        deltaWait = request.deltaWait || 2000;
        isPaused = false;

        if (isAutoSolving) createWidget();
        runSolver(sendResponse);
        return true;
    }

    if (request.action === "stop") {
        stopSolving();
        sendResponse({ status: "stopped" });
    }
});

function getWaitTime() {
    return baseWait + Math.random() * deltaWait;
}

async function runSolver(sendResponse) {
    if (!isAutoSolving) return;

    if (isPaused) {
        setTimeout(() => runSolver(sendResponse), 1000);
        return;
    }

    try {
        const results = await solveQuiz(currentApiKeys);
        if (sendResponse) sendResponse({ status: "success", data: results });

        if (results.error) {
            updateWidget({ question: "Lỗi", answer: results.error });
            return;
        }

        updateWidget({ question: results.question, answer: results.answerPicked });

        if (isAutoSolving) {
            const delayClick = getWaitTime();
            startCountdown(delayClick, () => {
                const nextButton = document.querySelector(NEXT_BUTTON_SELECTOR);
                if (nextButton) {
                    if (nextButton.disabled || nextButton.classList.contains('ant-btn-disabled')) {
                        console.log("Next button disabled, stopping.");
                        stopSolving();
                        return;
                    }
                    nextButton.click();

                    startCountdown(2000, () => {
                        if (isAutoSolving) runSolver();
                    });
                } else {
                    stopSolving();
                }
            });
        }
    } catch (err) {
        if (sendResponse) sendResponse({ status: "error", error: err.message });
        stopSolving();
    }
}

async function solveQuiz(apiKeys) {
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
                    apiKeys,
                    question: questionText,
                    options: optionsTexts
                }
            }, response => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                } else if (response && response.status === "success") {
                    resolve(response.data);
                } else {
                    reject(new Error(response ? response.message : "No response from background"));
                }
            });
        });

        const targetIndex = aiResult.index;
        const targetOption = options[targetIndex] || options[0];

        console.log("Gemini suggest index:", targetIndex);
        console.log("Reason:", aiResult.reason);

        // Simulate click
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
        return { error: err.message };
    }
}
