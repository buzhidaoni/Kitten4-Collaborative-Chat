const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const CODE = fs.readFileSync(path.join(ROOT, 'inject.js'), 'utf8');
const PREFIX = '#%^&114514*/n';

let passed = 0, failed = 0;
function ok(name, cond, extra) {
    if (cond) { passed++; console.log('  PASS ' + name); }
    else { failed++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function flatten(op) {
    const out = [];
    (function walk(n) {
        if (!Array.isArray(n)) return;
        if (typeof n[0] === 'string') { out.push(n); return; }
        n.forEach(walk);
    })(op);
    return out;
}
function parseSent(frame) {
    const arr = JSON.parse(frame.slice(2));
    return { name: arr[0], payload: arr[1], cmds: flatten(arr[1].op) };
}
function frame(name, payload) {
    return '42' + JSON.stringify([name, payload]);
}

function makeDoc() {
    return {
        project_name: '测试作品',
        theatre: {
            current_scene: 'scene2',
            scenes_order: ['scene1', 'scene2'],
            scenes: {
                scene1: { id: 'scene1', name: '屏幕1', block_data_json: { comments: {} } },
                scene2: {
                    id: 'scene2', name: '屏幕2',
                    block_data_json: {
                        comments: {
                            chat_old_scene: { text: PREFIX + JSON.stringify({ v: 1, id: 'chat_old_scene', t: '旧残留' }), location: [100, 100] }
                        }
                    }
                }
            },
            actors: {
                actor1: {
                    block_data_json: {
                        comments: {
                            chat_old_actor: { text: PREFIX + JSON.stringify({ v: 1, id: 'chat_old_actor', t: '旧角色残留' }), location: [100, 100] }
                        }
                    }
                }
            }
        }
    };
}

function createEnv() {
    const win = {};
    const listeners = { message: [] };
    const ui = [];
    win.instances = [];
    const FakeWS = class FakeWS {
        constructor(url, protocols) {
            this.url = url;
            this.protocols = protocols;
            this.readyState = 0;
            this.sent = [];
            this._l = { message: [], open: [], close: [] };
            win.instances.push(this);
        }
        addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f); }
        removeEventListener(t, f) { this._l[t] = (this._l[t] || []).filter((x) => x !== f); }
        send(d) { this.sent.push(String(d)); }
        open() {
            this.readyState = 1;
            (this._l.open || []).slice().forEach((f) => f.call(this, {}));
        }
        close() {
            this.readyState = 3;
            (this._l.close || []).slice().forEach((f) => f.call(this, {}));
        }
        emit(data) {
            let blocked = false;
            const ev = { data, stopImmediatePropagation() { blocked = true; }, stopPropagation() { blocked = true; } };
            (this._l.message || []).slice().forEach((f) => { if (!blocked) f.call(this, ev); });
            return blocked;
        }
    };
    FakeWS.CONNECTING = 0; FakeWS.OPEN = 1; FakeWS.CLOSING = 2; FakeWS.CLOSED = 3;
    win.WebSocket = FakeWS;
    win.window = win;
    win.addEventListener = function (t, f) { (listeners[t] = listeners[t] || []).push(f); };
    win.removeEventListener = function (t, f) { listeners[t] = (listeners[t] || []).filter((x) => x !== f); };
    win.postMessage = function (msg) {
        ui.push(msg);
        (listeners.message || []).slice().forEach((f) => f({ data: msg, source: win }));
    };
    win.__ui = ui;
    win.__listeners = listeners;

    const sandbox = {
        window: win,
        console,
        setTimeout: (fn, ms) => (ms >= 1000 ? 0 : setTimeout(fn, ms)),
        clearTimeout,
        Date, Math, JSON, Object, Array, Number, String, RegExp, Error
    };
    vm.createContext(sandbox);
    vm.runInContext(CODE, sandbox, { filename: 'inject.js' });

    const ws = new win.WebSocket('wss://socketcoll.codemao.cn:8098/collaborate/?work_id=777', undefined);
    return { win, ws, ui, dbg: win.__cmChatDebug };
}

function lastUi(env, type) {
    for (let i = env.ui.length - 1; i >= 0; i--) if (env.ui[i].type === type) return env.ui[i];
    return null;
}
function countUi(env, type) {
    return env.ui.filter((m) => m.type === type).length;
}

(async function main() {
    console.log('== 协议 / 注释位置 / 图片限制 ==');
    const env = createEnv();
    const dbg = env.dbg;

    ok('WebSocket 被包装并立刻 attach 状态', dbg.connected === false && env.win.__cmChatSocket === env.ws);
    env.ws.open();
    ok('socket open 后立刻 connected', dbg.connected === true);
    let st = lastUi(env, 'CM_STATUS');
    ok('open 立刻广播 CM_STATUS connected', st && st.s.connected === true, st);

    env.ws.emit(frame('join_ack', { code: 1, data: { doc: makeDoc(), revision: 5 } }));
    ok('锁定屏幕1（scenes_order 第一项）而不是当前屏幕', dbg.chatSceneId === 'scene1' && dbg.actorId === 'scene1', {
        chatSceneId: dbg.chatSceneId, actorId: dbg.actorId, current: dbg.sceneId
    });
    ok('当前屏幕仍记录为 scene2', dbg.sceneId === 'scene2');
    ok('存量旧聊天注释被登记清理（角色 + 其它屏幕）', dbg.legacyFound === 2, dbg.legacyFound);
    st = lastUi(env, 'CM_STATUS');
    ok('CM_STATUS 带上 chatSceneId', st && st.s.chatSceneId === 'scene1');
    const beforeSent = env.ws.sent.length;

    console.log('== 发送：注释落在 theatre/scenes/屏幕1/block_data_json ==');
    env.win.postMessage({ type: 'CM_SEND', text: '你好', nickname: '我', reqId: 'r1', img: '', mentions: [], gid: '', gi: 0, gt: 1 });
    ok('发出一帧操作', env.ws.sent.length === beforeSent + 1, env.ws.sent.length - beforeSent);
    let sent = parseSent(env.ws.sent[0]);
    let create = sent.cmds[0];
    ok('操作路径是 scenes/scene1/block_data_json/comments', create[0] === 'theatre' && create[1] === 'scenes' && create[2] === 'scene1' && create[3] === 'block_data_json' && create[4] === 'comments' && create[5].indexOf('chat_') === 0, create.slice(0, 7));
    ok('注释位置固定 9999,9999', create[6].i.location.join(',') === '9999,9999', create[6].i.location);
    const body1 = JSON.parse(create[6].i.text.slice(PREFIX.length));
    ok('消息正文正确', body1.t === '你好' && body1.id === create[5], body1);
    ok('UI 收到 CM_SENT ok', lastUi(env, 'CM_SENT').ok === true);

    console.log('== 收到创建回执后立即删除 ==');
    const beforeAck = env.ws.sent.length;
    env.ws.emit(frame('operation_ack', { code: 1, user_id: 42 }));
    ok('ack code=1 当场发出删除（不用等 1.5 秒）', env.ws.sent.length === beforeAck + 1, env.ws.sent.length - beforeAck);
    const del = parseSent(env.ws.sent[env.ws.sent.length - 1]).cmds[0];
    ok('删除包也指向屏幕1背景的同一注释', del[0] === 'theatre' && del[1] === 'scenes' && del[2] === 'scene1' && del[3] === 'block_data_json' && del[4] === 'comments' && del[5] === create[5] && del[6].r === true, del);
    ok('身份同步到 user_id=42', dbg.userId === 42);

    console.log('== 图片大小限制已去除 ==');
    const bigImg = 'data:image/jpeg;base64,' + 'A'.repeat(450000);
    const beforeBig = env.ws.sent.length;
    env.win.postMessage({ type: 'CM_SEND', text: '', nickname: '我', reqId: 'r2', img: bigImg, mentions: [], gid: '', gi: 0, gt: 1 });
    ok('600KB 大图直接发出，没有报「太大」', env.ws.sent.length === beforeBig + 1, lastUi(env, 'CM_SENT'));
    const bigSent = lastUi(env, 'CM_SENT');
    ok('大图 CM_SENT 没有失败', bigSent && bigSent.ok === true && bigSent.reqId === 'r2', bigSent);
    if (env.ws.sent.length > beforeBig) {
        const bigCmd = parseSent(env.ws.sent[env.ws.sent.length - 1]).cmds[0];
        const bigBody = JSON.parse(bigCmd[6].i.text.slice(PREFIX.length));
        ok('大图完整保留在注释里', bigBody.img === bigImg && bigBody.img.length > 450000, bigBody.img.length);
        env.ws.emit(frame('operation_ack', { code: 1, user_id: 42 }));
    }

    console.log('== 接收：只认屏幕1背景 + 9999,9999 的聊天注释 ==');
    const remoteBody = { v: 1, id: 'chat_remote', u: 42, n: '小明', t: '来自屏幕1', ts: Date.now() };
    const remoteOp = (path, loc, extra) => frame('operation_relay', {
        op: [[path.concat([{
            i: Object.assign({ id: 'chat_remote', parent_id: null, text: PREFIX + JSON.stringify(remoteBody), pinned: false, size: [140, 48], location: loc, auto_layout: false, color_theme: 'BLUE' }, extra || {})
        }])]]
    });
    const recvBefore = countUi(env, 'CM_RECEIVE');
    let blocked = env.ws.emit(remoteOp(['theatre', 'scenes', 'scene1', 'block_data_json', 'comments', 'chat_remote'], [9999, 9999]));
    ok('屏幕1背景 + 9999,9999：拦下不外泄且上屏', blocked === true && countUi(env, 'CM_RECEIVE') === recvBefore + 1);
    ok('收到的消息内容正确', lastUi(env, 'CM_RECEIVE').m.text === '来自屏幕1' && lastUi(env, 'CM_RECEIVE').m.nickname === '小明');

    const recvBefore2 = countUi(env, 'CM_RECEIVE');
    blocked = env.ws.emit(remoteOp(['theatre', 'actors', 'actor1', 'block_data_json', 'comments', 'chat_x1'], [9999, 9999]));
    ok('角色里的暗号注释：拦下、不上屏', blocked === true && countUi(env, 'CM_RECEIVE') === recvBefore2);
    blocked = env.ws.emit(remoteOp(['theatre', 'scenes', 'scene2', 'block_data_json', 'comments', 'chat_x2'], [9999, 9999]));
    ok('其它屏幕背景里的暗号注释：拦下、不上屏', blocked === true && countUi(env, 'CM_RECEIVE') === recvBefore2);
    blocked = env.ws.emit(remoteOp(['theatre', 'scenes', 'scene1', 'block_data_json', 'comments', 'chat_x3'], [100, 100]));
    ok('屏幕1背景但位置不对：拦下、不上屏', blocked === true && countUi(env, 'CM_RECEIVE') === recvBefore2);
    blocked = env.ws.emit(frame('operation_relay', {
        op: [[['theatre', 'scenes', 'scene1', 'block_data_json', 'comments', 'normal_1', {
            i: { id: 'normal_1', text: '普通注释', location: [9999, 9999], size: [140, 48] }
        }]]]
    }));
    ok('普通注释不受影响（放行给编辑器）', blocked === false);

    console.log('== 新进入页面立刻响应状态 ==');
    const env2 = createEnv();
    env2.win.postMessage({ type: 'CM_PING' });
    const st2 = lastUi(env2, 'CM_STATUS');
    ok('未连接也会立刻回 CM_STATUS', !!st2 && st2.s.connected === false);
    env2.ws.open();
    env2.win.postMessage({ type: 'CM_PING' });
    const st3 = lastUi(env2, 'CM_STATUS');
    ok('连上后 ping 立刻返回 connected=true', !!st3 && st3.s.connected === true);

    console.log('== 无 scenes_order 时回退到第一个场景 ==');
    const env3 = createEnv();
    const doc3 = makeDoc();
    delete doc3.theatre.scenes_order;
    env3.ws.emit(frame('join_ack', { code: 1, data: { doc: doc3, revision: 1 } }));
    ok('回退取 scenes 第一个 key', env3.dbg.chatSceneId === 'scene1', env3.dbg.chatSceneId);

    await sleep(50);
    console.log('\n协议测试结果: ' + passed + '/' + (passed + failed) + ' 通过');
    process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
