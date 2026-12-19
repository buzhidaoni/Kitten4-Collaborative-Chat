chrome.runtime.onInstalled.addListener(function () {
    try {
        chrome.tabs.query({ url: '*://kitten4.codemao.cn/*' }, function (tabs) {
            if (!tabs || !tabs.length) return;
            tabs.forEach(function (tab) {
                if (!tab || tab.id === undefined || tab.id === null) return;
                try { chrome.tabs.reload(tab.id); } catch (e) {}
            });
        });
    } catch (e) {}
});

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || msg.type !== 'CM_CAPTURE') return;
    try {
        chrome.tabs.captureVisibleTab(
            sender.tab && sender.tab.windowId,
            { format: 'png' },
            function (dataUrl) {
                var err = chrome.runtime.lastError;
                if (err || !dataUrl) {
                    sendResponse({ ok: false, error: (err && err.message) || '截图失败' });
                    return;
                }
                sendResponse({ ok: true, dataUrl: dataUrl });
            }
        );
    } catch (e) {
        sendResponse({ ok: false, error: e.message || '截图失败' });
    }
    return true;
});
