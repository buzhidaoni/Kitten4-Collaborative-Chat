(function () {
    window.addEventListener('message', function (e) {
        var d = e && e.data;
        if (!d || typeof d !== 'object' || d.type !== 'CM_SHOT_REQ') return;
        if (e.source && e.source !== window) return;
        var id = d.id;
        function back(ok, dataUrl, error) {
            window.postMessage({ type: 'CM_SHOT_RES', id: id, ok: !!ok, dataUrl: dataUrl || '', error: error || '' }, '*');
        }
        if (!(window.chrome && chrome.runtime && chrome.runtime.sendMessage)) {
            back(false, '', '当前环境不支持截图');
            return;
        }
        try {
            chrome.runtime.sendMessage({ type: 'CM_CAPTURE' }, function (res) {
                var le = null;
                try { le = chrome.runtime.lastError; } catch (err) {}
                if (le) { back(false, '', '截图失败：' + le.message); return; }
                if (!res || !res.ok) { back(false, '', (res && res.error) || '截图失败'); return; }
                back(true, res.dataUrl, '');
            });
        } catch (err) {
            back(false, '', '截图失败：' + ((err && err.message) || err));
        }
    });
})();
