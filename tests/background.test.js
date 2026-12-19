const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const CODE = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');

let passed = 0, failed = 0;
function ok(name, cond, extra) {
    if (cond) { passed++; console.log('  PASS ' + name); }
    else { failed++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

const installed = [];
const onMessage = [];
const calls = [];
const queries = [];
const reloads = [];
let capImpl = null;
let queryResult = [];
const chrome = {
    runtime: {
        lastError: null,
        onInstalled: { addListener(fn) { installed.push(fn); } },
        onMessage: { addListener(fn) { onMessage.push(fn); } }
    },
    tabs: {
        query(q, cb) {
            queries.push(q);
            cb(queryResult);
        },
        reload(tabId) {
            reloads.push(tabId);
        },
        captureVisibleTab(windowId, opts, cb) {
            calls.push({ windowId, opts });
            if (capImpl) capImpl(cb);
        }
    }
};
const ctx = vm.createContext({ chrome, console });
vm.runInContext(CODE, ctx, { filename: 'background.js' });

console.log('== 安装后自动让已打开的 Kitten4 页面生效 ==');
ok('注册了安装监听与消息监听', installed.length === 1 && onMessage.length === 1);
queryResult = [{ id: 5 }, { id: 9 }, { id: null }, {}];
installed[0]();
ok('安装时查找已打开的 Kitten4 标签页', queries.length === 1 && queries[0].url === '*://kitten4.codemao.cn/*', queries[0]);
ok('找到的标签页逐个自动刷新', reloads.length === 2 && reloads[0] === 5 && reloads[1] === 9, reloads);
reloads.length = 0;
queryResult = [];
installed[0]();
ok('没有打开的标签页时不刷新任何页面', reloads.length === 0);

console.log('== 后台截图消息 ==');
let response = null;
capImpl = (cb) => cb('data:image/png;base64,AAAA');
let ret = onMessage[0]({ type: 'CM_CAPTURE' }, { tab: { windowId: 9 } }, (r) => { response = r; });
ok('截图消息返回 true 保持异步通道', ret === true);
ok('调用 captureVisibleTab 抓当前窗口 png', calls.length === 1 && calls[0].windowId === 9 && calls[0].opts.format === 'png', calls[0]);
ok('回传 dataUrl', response && response.ok === true && response.dataUrl === 'data:image/png;base64,AAAA', response);

console.log('== 截图失败处理 ==');
response = null;
chrome.runtime.lastError = { message: '无法截取' };
capImpl = (cb) => cb(undefined);
ret = onMessage[0]({ type: 'CM_CAPTURE' }, { tab: { windowId: 3 } }, (r) => { response = r; });
chrome.runtime.lastError = null;
ok('错误时回传 ok=false 与原因', ret === true && response && response.ok === false && response.error === '无法截取', response);

console.log('== 无关消息不处理 ==');
ok('其它 type 返回 undefined 不占用通道', onMessage[0]({ type: 'OTHER' }, {}, () => {}) === undefined);

console.log('\n后台测试结果: ' + passed + '/' + (passed + failed) + ' 通过');
process.exit(failed ? 1 : 0);
