(function () {
    'use strict';
    if (window.__cmChatInstalled) return;
    window.__cmChatInstalled = true;

    var VERSION = '5.0';
    var PREFIX = '#%^&114514*/n';
    var COLLAB_HOST = 'socketcoll.codemao.cn';
    var COMMENT_LOCATION = [9999, 9999];
    var COMMENT_SIZE = [140, 48];
    var KEEP_MS = 1500;
    var NativeWebSocket = window.WebSocket;

    var state = {
        version: VERSION,
        clientId: 'c' + Math.random().toString(36).slice(2, 10),
        connected: false,
        collab: false,
        roomId: null,
        actorId: null,
        sceneId: null,
        chatSceneId: null,
        userId: null,
        selfName: null,
        revision: 1,
        framesIn: 0,
        msgIn: 0,
        msgOut: 0,
        acks: 0,
        lastAck: null,
        lastError: null
    };
    state.users = Object.create(null);
    window.__cmChatDebug = state;

    var seen = Object.create(null);
    var seenN = 0;
    var socket = null;

    function toUI(msg) {
        msg.__cmChat = 1;
        window.postMessage(msg, '*');
    }
    function status() {
        toUI({
            type: 'CM_STATUS',
            s: {
                connected: state.connected,
                collab: !!state.collab,
                roomId: state.roomId,
                projectName: state.projectName || '',
                actorId: state.actorId,
                chatSceneId: state.chatSceneId,
                revision: state.revision,
                msgIn: state.msgIn,
                msgOut: state.msgOut,
                acks: state.acks,
                lastAck: state.lastAck,
                lastError: state.lastError
            }
        });
    }

    function identity() {
        var list = [];
        Object.keys(state.users).forEach(function (id) {
            var u = state.users[id];
            if (!u || !u.n) return;
            list.push({ id: Number(id) || id, n: u.n, a: u.a || '' });
        });
        toUI({
            type: 'CM_IDENTITY',
            userId: state.userId || null,
            name: state.selfName || '',
            users: list
        });
    }

    function resolveSelfName() {
        if (!state.userId) return;
        var u = state.users[state.userId];
        if (u && u.n && u.n !== state.selfName) {
            state.selfName = u.n;
            identity();
        }
    }

    function learnUser(u) {
        if (!u || u.id === undefined || u.id === null) return;
        var id = Number(u.id) || u.id;
        var name = typeof u.nickname === 'string' ? u.nickname : (typeof u.name === 'string' ? u.name : '');
        var prev = state.users[id];
        var next = { n: name || (prev ? prev.n : ''), a: u.avatar_url || (prev ? prev.a : '') };
        state.users[id] = next;
        var changed = !prev || prev.n !== next.n || prev.a !== next.a;
        if (state.userId !== null && Number(state.userId) === Number(id)) {
            if (next.n && next.n !== state.selfName) { state.selfName = next.n; changed = true; }
        }
        if (changed) identity();
    }

    function learnSelfId(id) {
        var n = Number(id);
        if (!n) return;
        if (state.userId !== n) {
            state.userId = n;
            resolveSelfName();
            identity();
        }
    }

    function parseFrame(raw) {
        if (typeof raw !== 'string' || raw.charAt(0) !== '4' || raw.charAt(1) !== '2') return null;
        var s = raw.slice(2), nsp = '/';
        if (s.charAt(0) === '/') {
            var comma = s.indexOf(',');
            if (comma < 0) return null;
            nsp = s.slice(0, comma);
            s = s.slice(comma + 1);
        }
        var i = 0;
        while (i < s.length && s.charCodeAt(i) >= 48 && s.charCodeAt(i) <= 57) i++;
        if (i) s = s.slice(i);
        if (s.charAt(0) !== '[') return null;
        var arr;
        try { arr = JSON.parse(s); } catch (e) { return null; }
        if (!Array.isArray(arr) || typeof arr[0] !== 'string') return null;
        return { name: arr[0], args: arr.slice(1), nsp: nsp };
    }

    function flattenOps(op) {
        var out = [];
        (function walk(node) {
            if (!Array.isArray(node)) return;
            if (typeof node[0] === 'string') { out.push(node); return; }
            node.forEach(walk);
        })(op);
        return out;
    }

    function isOurLoc(loc) {
        return Array.isArray(loc) &&
            Number(loc[0]) === COMMENT_LOCATION[0] &&
            Number(loc[1]) === COMMENT_LOCATION[1];
    }

    function inspectComment(cmd) {
        var i = cmd.indexOf('comments');
        if (i < 0 || cmd[0] !== 'theatre') return null;
        var cid = cmd[i + 1];
        var action = cmd[i + 2];
        if (typeof cid !== 'string' || !action || typeof action !== 'object') return null;
        var isOurs = cid.indexOf('chat_') === 0;
        var inChat = cmd[1] === 'scenes' && typeof state.chatSceneId === 'string' &&
            cmd[2] === state.chatSceneId && cmd[3] === 'block_data_json' && i === 4;

        if (action.i && typeof action.i === 'object' && typeof action.i.text === 'string') {
            if (action.i.text.indexOf(PREFIX) !== 0) return null;
            if (!inChat || !isOurLoc(action.i.location)) return { kind: 'elsewhere', cid: cid };
            return { kind: 'create', cid: cid, text: action.i.text.slice(PREFIX.length) };
        }
        if (action.r === true && isOurs) return { kind: inChat ? 'delete' : 'elsewhere', cid: cid };
        return null;
    }

    function pickChatScene(doc) {
        try {
            var t = doc && doc.theatre;
            if (!t || !t.scenes) return null;
            var order = Array.isArray(t.scenes_order) ? t.scenes_order : [];
            for (var i = 0; i < order.length; i++) {
                var id = order[i];
                if (typeof id === 'string' && t.scenes[id]) return id;
            }
            var keys = Object.keys(t.scenes);
            return keys.length ? keys[0] : null;
        } catch (e) {
            state.lastError = 'pickChatScene: ' + e.message;
            return null;
        }
    }

    function ensureChatScene() {
        try {
            var t = state.doc && state.doc.theatre;
            if (state.chatSceneId && t && t.scenes && t.scenes[state.chatSceneId]) return state.chatSceneId;
        } catch (e) {}
        var sid = pickChatScene(state.doc);
        if (sid) {
            state.chatSceneId = sid;
            state.actorId = sid;
        }
        return sid;
    }

    function learnFromJoinAck(payload) {
        try {
            var d = payload && payload.data;
            state.joinInfo = { code: payload && payload.code };
            if (!d || !d.doc) { state.lastError = 'join_ack 没有 doc'; return; }
            state.joinInfo.docKeys = Object.keys(d.doc).slice(0, 12);
            var theatre = d.doc.theatre;
            if (!theatre) { state.lastError = 'doc 里没有 theatre'; return; }
            state.joinInfo.theatreKeys = Object.keys(theatre).slice(0, 12);

            state.doc = d.doc;

            var pn = d.doc.project_name || d.doc.work_name || '';
            if (typeof pn === 'string' && pn) state.projectName = pn;

            var sceneId = theatre.current_scene;
            if (sceneId) state.sceneId = sceneId;
            if (typeof d.revision === 'number') state.revision = Math.max(state.revision, d.revision);

            var sid = pickChatScene(d.doc);
            if (sid) {
                state.chatSceneId = sid;
                state.actorId = sid;
                state.joinInfo.scenes = (theatre.scenes && typeof theatre.scenes === 'object')
                    ? Object.keys(theatre.scenes).length
                    : 0;
            }
            status();
            sweepLegacy(d.doc);
        } catch (e) { state.lastError = 'join_ack: ' + e.message; }
    }

    function onIncoming(raw) {
        var pkt = parseFrame(raw);
        if (!pkt) return false;

        state.recent = state.recent || [];
        state.recent.push(pkt.name + '(' + String(raw).length + ')');
        if (state.recent.length > 12) state.recent.shift();

        if (pkt.name === 'join_ack') { learnFromJoinAck(pkt.args[0]); return false; }

        if (pkt.name === 'svr_user_status_change') {
            var list = pkt.args[0];
            if (!Array.isArray(list)) list = [list];
            list.forEach(learnUser);
            return false;
        }

        if (pkt.name === 'operation_ack') {
            var a = pkt.args[0] || {};
            state.acks++;
            state.lastAck = { code: a.code, t: Date.now() };
            if (a.user_id) learnSelfId(a.user_id);
            toUI({ type: 'CM_ACK', code: a.code });

            var pend = state.pendingChat;
            if (a.code === 1) {
                state.pendingChat = null;
                if (state.burnChat) {
                    var burnNow = state.burnChat;
                    state.burnChat = null;
                    burnNow(0);
                }
            } else if (pend && !pend.retried) {
                pend.retried = true;
                setTimeout(function () {
                    try { sendCommand(pend.cmd); toUI({ type: 'CM_RETRY' }); } catch (e) {}
                }, 700);
            }
            return false;
        }

        if (pkt.name !== 'operation_relay') return false;

        var payload = pkt.args[0];
        if (!payload || !Array.isArray(payload.op)) return false;

        state.framesIn++;
        var cmds = flattenOps(payload.op);
        var mineCount = 0, hits = [];

        cmds.forEach(function (cmd) {
            var info = inspectComment(cmd);
            if (info) { mineCount++; if (info.kind === 'create') hits.push(info); }
        });

        hits.forEach(function (hit) {
            var body = null;
            try { body = JSON.parse(hit.text); } catch (e) { body = null; }
            if (!body || typeof body !== 'object') return;
            if (body.c && body.c === state.clientId) return;
            if (body.id && seen[body.id]) return;
            if (body.id) {
                seen[body.id] = 1;
                if (++seenN > 500) { seen = Object.create(null); seenN = 0; }
            }
            state.msgIn++;

            var uid = Number(body.u) || 0;
            var known = uid && state.users[uid] ? state.users[uid].n : '';
            var nick = known || String(body.n || '对方');
            var img = typeof body.img === 'string' && /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.img)
                ? body.img : '';
            var mentions = Array.isArray(body.mentions)
                ? body.mentions.map(Number).filter(function (x) { return !!x; }).slice(0, 20) : [];
            var ava = (uid && state.users[uid] && state.users[uid].a) || '';

            var gid = typeof body.g === 'string' && body.g ? body.g.slice(0, 24) : '';
            toUI({
                type: 'CM_RECEIVE',
                m: {
                    id: String(body.id || ''),
                    nickname: nick,
                    uid: uid || 0,
                    avatar: ava,
                    text: String(body.t == null ? '' : body.t),
                    img: img,
                    mentions: mentions,
                    gid: gid,
                    gi: gid ? (Number(body.gi) || 0) : 0,
                    gt: gid ? Math.max(1, Math.min(20, Number(body.gt) || 1)) : 1,
                    ts: Number(body.ts) || Date.now()
                }
            });
            status();
        });

        return mineCount > 0 && mineCount === cmds.length;
    }

    function nextRevision() {
        state.revision = (state.revision || 0) + 1;
        return state.revision;
    }

    function sendRaw(cmd) {
        if (!socket || socket.readyState !== 1) throw new Error('协作连接未就绪');
        var frame = '42' + JSON.stringify(['operation', {
            revision: nextRevision(),
            op: [[cmd]],
            lock: []
        }]);
        state.selfSending = true;
        try { socket.send(frame); } finally { state.selfSending = false; }
    }

    function sendCommand(cmd) {
        if (!state.chatSceneId) throw new Error('屏幕1的背景还没同步，请稍后再试');
        sendRaw(cmd);
    }

    function sweepLegacy(doc) {
        if (state.swept) return;
        state.swept = true;
        try {
            var t = doc && doc.theatre;
            if (!t) return;
            var found = [];
            function scan(kind, map) {
                if (!map || typeof map !== 'object' || Array.isArray(map)) return;
                Object.keys(map).forEach(function (eid) {
                    if (kind === 'scenes' && eid === state.chatSceneId) return;
                    var bd = (map[eid] || {}).block_data_json;
                    var comments = bd && bd.comments;
                    if (!comments || typeof comments !== 'object') return;
                    Object.keys(comments).forEach(function (cid) {
                        var it = comments[cid];
                        if (it && typeof it.text === 'string' && it.text.indexOf(PREFIX) === 0) {
                            found.push({ kind: kind, entityId: eid, cid: cid });
                        }
                    });
                });
            }
            scan('actors', t.actors);
            scan('scenes', t.scenes);
            if (!found.length) return;
            state.legacyFound = found.length;
            found.slice(0, 12).forEach(function (item, i) {
                setTimeout(function () {
                    try {
                        sendRaw(['theatre', item.kind, item.entityId, 'block_data_json', 'comments', item.cid, { r: true }]);
                    } catch (e) {}
                }, 1200 + i * 500);
            });
        } catch (e) { state.lastError = 'sweep: ' + e.message; }
    }

    function commentCmd(cid) {
        var base = ['theatre', 'scenes', state.chatSceneId, 'block_data_json', 'comments', cid];
        return base.concat([].slice.call(arguments, 1));
    }

    function sendChat(text, nickname, reqId, extra, tries) {
        extra = extra || {};
        tries = tries || 0;
        try {
            if (!socket || socket.readyState !== 1) throw new Error('协作连接还没建立，请确认已进入多人编辑');

            if (!ensureChatScene()) {
                if (tries < 8) { setTimeout(function () { sendChat(text, nickname, reqId, extra, tries + 1); }, 350); return; }
                throw new Error('还没同步到屏幕1的背景，稍后再试');
            }

            var quiet = 300 - (Date.now() - (state.lastAppOpAt || 0));
            if (quiet > 0 && tries < 40) {
                setTimeout(function () { sendChat(text, nickname, reqId, extra, tries + 1); }, quiet + 30);
                return;
            }

            var img = String(extra.img || '');
            if (img && !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) {
                throw new Error('图片格式不支持');
            }

            var cid = 'chat_' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
            var body = { v: 1, id: cid, c: state.clientId, u: state.userId || 0,
                n: state.selfName || nickname || '匿名', t: text, ts: Date.now() };
            if (img) body.img = img;
            if (extra.gid) {
                body.g = String(extra.gid).slice(0, 24);
                body.gi = Number(extra.gi) || 0;
                body.gt = Math.max(1, Math.min(20, Number(extra.gt) || 1));
            }
            if (Array.isArray(extra.mentions) && extra.mentions.length) {
                body.mentions = extra.mentions.map(Number).filter(function (x) { return !!x; }).slice(0, 20);
            }
            var full = PREFIX + JSON.stringify(body);

            var cmd = commentCmd(cid, {
                i: {
                    id: cid,
                    parent_id: null,
                    text: full,
                    pinned: false,
                    size: COMMENT_SIZE.slice(),
                    location: COMMENT_LOCATION.slice(),
                    auto_layout: false,
                    color_theme: 'BLUE'
                }
            });
            state.pendingChat = { cid: cid, cmd: cmd, retried: false };

            var burned = false;
            var burn = function (attempt) {
                if (burned) return;
                var wait = 300 - (Date.now() - (state.lastAppOpAt || 0));
                if (wait > 0 && attempt < 40) {
                    setTimeout(function () { burn(attempt + 1); }, wait + 30);
                    return;
                }
                burned = true;
                try {
                    if (socket && socket.readyState === 1) sendCommand(commentCmd(cid, { r: true }));
                } catch (e) {
                    if (attempt < 3) {
                        burned = false;
                        setTimeout(function () { burn(attempt + 1); }, 800);
                    }
                }
            };
            state.burnChat = burn;

            sendCommand(cmd);

            state.msgOut++;
            toUI({ type: 'CM_SENT', reqId: reqId, ok: true, cid: cid });
            status();

            setTimeout(function () { burn(0); }, KEEP_MS);
        } catch (e) {
            state.lastError = e.message;
            toUI({ type: 'CM_SENT', reqId: reqId, ok: false, error: e.message });
        }
    }

    function attach(ws, url) {
        socket = ws;
        window.__cmChatSocket = ws;
        state.collab = true;
        state.connected = ws.readyState === 1;
        var m = /work_id=(\d+)/.exec(url);
        if (m) state.roomId = m[1];

        ws.addEventListener('message', function (ev) {
            var block = false;
            try { block = onIncoming(ev.data); } catch (e) { state.lastError = 'in: ' + e.message; }
            if (block) ev.stopImmediatePropagation();
        });
        ws.addEventListener('open', function () {
            state.connected = true; status();
        });
        ws.addEventListener('close', function () {
            state.connected = false; status();
        });

        var rawSend = ws.send;
        try {
            ws.send = function (data) {
                try {
                    var pkt = parseFrame(data);
                    if (pkt && pkt.name === 'operation' && pkt.args[0]) {
                        if (typeof pkt.args[0].revision === 'number') {
                            state.revision = Math.max(state.revision, pkt.args[0].revision);
                        }
                        if (!state.selfSending) state.lastAppOpAt = Date.now();
                    }
                } catch (e) {}
                return rawSend.apply(ws, arguments);
            };
        } catch (e) {}

        status();
    }

    function PatchedWebSocket(url, protocols) {
        var ws = protocols === undefined ? new NativeWebSocket(url) : new NativeWebSocket(url, protocols);
        try {
            if (String(url).indexOf(COLLAB_HOST) !== -1) attach(ws, String(url));
        } catch (e) { state.lastError = 'attach: ' + e.message; }
        return ws;
    }
    PatchedWebSocket.prototype = NativeWebSocket.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k) {
        try { PatchedWebSocket[k] = NativeWebSocket[k]; } catch (e) {}
    });
    try { Object.defineProperty(PatchedWebSocket, 'name', { value: 'WebSocket' }); } catch (e) {}
    window.WebSocket = PatchedWebSocket;

    window.addEventListener('message', function (ev) {
        if (ev.source && ev.source !== window) return;
        var d = ev.data;
        if (!d || typeof d !== 'object' || !d.type) return;
        if (d.type === 'CM_SEND') {
            sendChat(String(d.text || ''), String(d.nickname || '匿名'), d.reqId, {
                img: d.img || '',
                mentions: d.mentions || [],
                gid: d.gid || '',
                gi: d.gi || 0,
                gt: d.gt || 1
            });
        }
        else if (d.type === 'CM_PING') { status(); identity(); }
    });

})();
