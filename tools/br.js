const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EDGE = process.env.K4_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
    constructor(wsUrl) {
        this.wsUrl = wsUrl;
        this.id = 0;
        this.pending = new Map();
        this.ws = null;
    }
    async connect() {
        this.ws = new WebSocket(this.wsUrl);
        await new Promise((resolve, reject) => {
            this.ws.addEventListener('open', resolve, { once: true });
            this.ws.addEventListener('error', () => reject(new Error('CDP 连接失败')), { once: true });
        });
        this.ws.addEventListener('message', (ev) => {
            const m = JSON.parse(ev.data);
            if (m.id && this.pending.has(m.id)) {
                const p = this.pending.get(m.id);
                this.pending.delete(m.id);
                if (m.error) p.reject(new Error(m.error.message));
                else p.resolve(m.result);
            }
        });
        return this;
    }
    send(method, params) {
        const id = ++this.id;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.ws.send(JSON.stringify({ id, method, params: params || {} }));
        });
    }
    async ev(expr, timeout) {
        const r = await this.send('Runtime.evaluate', {
            expression: expr,
            awaitPromise: true,
            returnByValue: true,
            timeout: timeout || 30000
        });
        if (r.exceptionDetails) {
            const d = r.exceptionDetails;
            throw new Error('页面脚本异常: ' + ((d.exception && d.exception.description) || d.text));
        }
        return r.result ? r.result.value : undefined;
    }
    async waitFor(expr, timeout, step) {
        const end = Date.now() + (timeout || 10000);
        let lastErr = null;
        while (Date.now() < end) {
            try {
                if (await this.ev(expr)) return true;
            } catch (e) { lastErr = e; }
            await sleep(step || 80);
        }
        throw new Error('等待超时: ' + expr + (lastErr ? ' / ' + lastErr.message : ''));
    }
    async navigate(url) {
        await this.send('Page.enable');
        await this.send('Runtime.enable');
        await this.send('Page.navigate', { url });
    }
    close() {
        try { this.ws && this.ws.close(); } catch (e) {}
    }
}

class Browser {
    constructor(opts) {
        opts = opts || {};
        this.port = opts.port || (9700 + Math.floor(Math.random() * 200));
        this.profile = opts.profile || path.join(os.tmpdir(), 'k4-test-' + process.pid + '-' + Date.now());
        this.width = opts.width || 1280;
        this.height = opts.height || 900;
        this.ext = opts.ext || '';
        this.proc = null;
    }
    async up() {
        try {
            const r = await fetch('http://127.0.0.1:' + this.port + '/json/version');
            return r.ok;
        } catch (e) { return false; }
    }
    async start() {
        fs.mkdirSync(this.profile, { recursive: true });
        const args = [
            '--headless=new',
            '--remote-debugging-port=' + this.port,
            '--user-data-dir=' + this.profile,
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-gpu',
            '--hide-scrollbars',
            '--mute-audio',
            this.ext ? '--disable-extensions-except=' + this.ext : '--disable-extensions',
            this.ext ? '--load-extension=' + this.ext : '--disable-extensions',
            '--window-size=' + this.width + ',' + this.height,
            '--force-device-scale-factor=1',
            'about:blank'
        ];
        this.proc = spawn(EDGE, args, { stdio: 'ignore', windowsHide: true });
        for (let i = 0; i < 120; i++) {
            await sleep(100);
            if (await this.up()) return this;
            if (this.proc.exitCode !== null) break;
        }
        this.kill();
        throw new Error('无头浏览器启动失败');
    }
    async newPage(url) {
        const list = await (await fetch('http://127.0.0.1:' + this.port + '/json/list')).json();
        const target = list.find((t) => t.type === 'page');
        if (!target) throw new Error('没有可用的页面');
        const page = await new CDP(target.webSocketDebuggerUrl).connect();
        if (url) await page.navigate(url);
        return page;
    }
    kill() {
        if (this.proc && this.proc.pid) {
            try {
                if (process.platform === 'win32') {
                    spawnSync('taskkill', ['/pid', String(this.proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
                } else {
                    this.proc.kill('SIGKILL');
                }
            } catch (e) {}
        }
        this.proc = null;
    }
    cleanup() {
        this.kill();
        try { fs.rmSync(this.profile, { recursive: true, force: true }); } catch (e) {}
    }
}

module.exports = { Browser, sleep };
