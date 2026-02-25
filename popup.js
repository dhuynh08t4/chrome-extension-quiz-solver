document.addEventListener('DOMContentLoaded', () => {
    const solveBtn = document.getElementById('solveBtn');
    const statusPill = document.getElementById('statusPill');
    const resultsArea = document.getElementById('results');
    const questionDisplay = document.getElementById('questionDisplay');
    const answerDisplay = document.getElementById('answerDisplay');
    const apiKeyInput = document.getElementById('apiKey');
    const autoSolveCheck = document.getElementById('autoSolve');
    const baseWaitInput = document.getElementById('baseWait');
    const deltaWaitInput = document.getElementById('deltaWait');

    // Load saved settings
    chrome.storage.local.get(['geminiApiKey', 'autoSolve', 'baseWait', 'deltaWait'], (result) => {
        if (result.geminiApiKey) apiKeyInput.value = result.geminiApiKey;
        if (result.autoSolve !== undefined) autoSolveCheck.checked = result.autoSolve;
        if (result.baseWait) baseWaitInput.value = result.baseWait;
        if (result.deltaWait) deltaWaitInput.value = result.deltaWait;
    });

    // Save settings when changed
    const saveSettings = () => {
        chrome.storage.local.set({
            geminiApiKey: apiKeyInput.value,
            autoSolve: autoSolveCheck.checked,
            baseWait: parseInt(baseWaitInput.value),
            deltaWait: parseInt(deltaWaitInput.value)
        });
    };

    apiKeyInput.addEventListener('input', saveSettings);
    autoSolveCheck.addEventListener('change', () => {
        saveSettings();
        if (!autoSolveCheck.checked) {
            chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
                if (tab) chrome.tabs.sendMessage(tab.id, { action: "stop" });
            });
        }
    });
    baseWaitInput.addEventListener('input', saveSettings);
    deltaWaitInput.addEventListener('input', saveSettings);

    solveBtn.addEventListener('click', async () => {
        const apiKeyRaw = apiKeyInput.value.trim();
        const apiKeys = apiKeyRaw.split('\n').map(k => k.trim()).filter(k => k.length > 0);
        const auto = autoSolveCheck.checked;
        const baseWait = parseInt(baseWaitInput.value) || 20000;
        const deltaWait = parseInt(deltaWaitInput.value) || 15000;

        if (apiKeys.length === 0) {
            alert("Vui lòng nhập ít nhất một Gemini API Key");
            return;
        }

        // Update UI to processing state
        statusPill.textContent = 'Đang xử lý...';
        statusPill.className = 'status-pill processing';
        solveBtn.disabled = true;

        try {
            // Query the active tab
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

            // Send message to content script
            chrome.tabs.sendMessage(tab.id, {
                action: "solve",
                apiKeys,
                auto,
                baseWait,
                deltaWait
            }, (response) => {
                if (chrome.runtime.lastError) {
                    const errorMsg = chrome.runtime.lastError.message;
                    updateStatus('Lỗi kết nối', 'error');

                    if (errorMsg.includes("Could not establish connection")) {
                        alert("Lỗ: Không thể kết nối với trang web. \n\nCách khắc phục:\n1. Hãy TẢI LẠI (F5) trang web chứa câu hỏi.\n2. Đảm bảo bạn không chạy extension trên trang hệ thống Chrome.");
                    } else {
                        alert("Lỗi: " + errorMsg);
                    }

                    solveBtn.disabled = false;
                    return;
                }

                if (response && response.status === "success") {
                    if (response.data.error) {
                        updateStatus('Không tìm thấy', 'idle');
                        alert(response.data.error);
                    } else {
                        updateStatus('Hoàn tất', 'done');
                        showResults(response.data);
                    }
                } else {
                    updateStatus('Thất bại', 'idle');
                }
                solveBtn.disabled = false;
            });
        } catch (err) {
            updateStatus('Lỗi hệ thống', 'idle');
            solveBtn.disabled = false;
            console.error(err);
        }
    });

    function updateStatus(text, type) {
        statusPill.textContent = text;
        statusPill.className = `status-pill ${type}`;
    }

    function showResults(data) {
        resultsArea.classList.remove('hidden');
        questionDisplay.textContent = data.question;
        answerDisplay.textContent = data.answerPicked;
    }
});
