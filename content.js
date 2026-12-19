









(function () {
    'use strict';
    if (window.__cmChatUI) return;

    
    var IS_EDITOR = (location.host === 'kitten4.codemao.cn');
    if (!IS_EDITOR && location.protocol !== 'file:') return;

    window.__cmChatUI = true;

    var myId = null;
    var myName = '';
    var myAvatar = '';
    var users = [];            

    var st = {
        connected: false, collab: false, roomId: null, projectName: '', actorId: null,
        msgIn: 0, msgOut: 0, acks: 0, lastError: null, revision: 0
    };
    var msgs = [];
    var reqSeq = 0;
    var pendingSend = {};      
    var waitingAck = [];       
    var ackCredit = 0;         
    var unread = 0;
    var atPending = false;     
    var pageFocused = true;    
    var TITLE_BASE_DEFAULT = '全新源码编辑器 - 搭积木一样有趣的编程工具';
    var TITLE_RE = /^（你有\d+条消息未读）/;   
    var nodes = {};
    var open = false;
    var pendingImgs = [];      
    var MAX_IMGS = 9;          
    var SEND_GAP = 600;        
    var mention = { open: false, items: [], index: 0 };
    var shotNodes = {};
    var shot = { active: false, drag: null, rect: null };

    
    var POS_KEY = 'cmc.pos.v1';
    var pos = null;            
    var dragStart = null;      
    var dragMoved = 0;
    var suppressClick = false; 
    var dragRaf = 0;

    
    var atSeen = {};           
    var jumpKey = '';          
    var jumpFallbackT = 0;     
    var scrollRaf = 0;
    var stickBottom = true;    

    window.__cmUiDebug = { clicks: 0, opens: 0, closes: 0 };

    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined && text !== null) n.textContent = text;
        return n;
    }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    
    function hhmmss(ts) {
        var d = new Date(ts || Date.now());
        return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    }
    function label(name, id) {
        var n = name || '协作成员';
        return id ? n + ' #' + id : n;
    }
    function nameWithId(name, id) {
        var frag = document.createDocumentFragment();
        frag.appendChild(el('span', 'cmc-name', name || '协作成员'));
        if (id) frag.appendChild(el('span', 'cmc-uid', '#' + id));
        return frag;
    }
    function findUser(id) {
        if (!id) return null;
        for (var i = 0; i < users.length; i++) if (Number(users[i].id) === Number(id)) return users[i];
        return null;
    }
    function initial(name) {
        var s = String(name || '?').trim();
        return s ? s.slice(0, 1).toUpperCase() : '?';
    }
    function avatarNode(name, id, url, small) {
        var box = el('div', 'cmc-ava' + (small ? ' cmc-ava-sm' : ''));
        if (url) {
            var img = document.createElement('img');
            img.src = url;
            img.alt = '';
            img.referrerPolicy = 'no-referrer';
            box.appendChild(img);
        } else {
            
            box.appendChild(el('span', 'cmc-ava-txt', initial(name)));
        }
        return box;
    }

    

    var ICON_CHAT = '<svg slot="icon" viewBox="0 -960 960 960" width="24" height="24" aria-hidden="true">' +
        '<path fill="currentColor" d="M280-240q-17 0-28.5-11.5T240-280v-80h520v-360h80q17 0 28.5 11.5T880-680v503q0 27-24.5 37.5T812-148l-92-92H280Zm-40-200-92 92q-19 19-43.5 8.5T80-377v-463q0-17 11.5-28.5T120-880h520q17 0 28.5 11.5T680-840v360q0 17-11.5 28.5T640-440H240Z"/></svg>';
    var ICON_AT = '<svg viewBox="0 -960 960 960" width="20" height="20" aria-hidden="true">' +
        '<path fill="currentColor" d="M480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480v58q0 59-40.5 100.5T740-280q-35 0-66-15t-52-43q-29 29-65.5 43.5T480-280q-83 0-141.5-58.5T280-480q0-83 58.5-141.5T480-680q83 0 141.5 58.5T680-480v58q0 26 17 44t43 18q26 0 43-18t17-44v-58q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93h160q17 0 28.5 11.5T680-120q0 17-11.5 28.5T640-80H480Zm0-280q50 0 85-35t35-85q0-50-35-85t-85-35q-50 0-85 35t-35 85q0 50 35 85t85 35Z"/></svg>';
    var ICON_IMG = '<svg viewBox="0 -960 960 960" width="20" height="20" aria-hidden="true">' +
        '<path fill="currentColor" d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0 0v-560 560Zm80-80h400q12 0 18-11t-2-21L586-459q-6-8-16-8t-16 8L450-320l-74-99q-6-8-16-8t-16 8l-80 107q-8 10-2 21t18 11Zm60-280q25 0 42.5-17.5T400-620q0-25-17.5-42.5T340-680q-25 0-42.5 17.5T280-620q0 25 17.5 42.5T340-560Z"/></svg>';
    var ICON_SHOT = '<svg viewBox="0 -960 960 960" width="20" height="20" aria-hidden="true">' +
        '<path fill="currentColor" d="M200-120q-33 0-56.5-23.5T120-200v-120q0-17 11.5-28.5T160-360q17 0 28.5 11.5T200-320v120h120q17 0 28.5 11.5T360-160q0 17-11.5 28.5T320-120H200Zm560 0H640q-17 0-28.5-11.5T600-160q0-17 11.5-28.5T640-200h120v-120q0-17 11.5-28.5T800-360q17 0 28.5 11.5T840-320v120q0 33-23.5 56.5T760-120ZM120-640v-120q0-33 23.5-56.5T200-840h120q17 0 28.5 11.5T360-800q0 17-11.5 28.5T320-760H200v120q0 17-11.5 28.5T160-600q-17 0-28.5-11.5T120-640Zm640 0v-120H640q-17 0-28.5-11.5T600-800q0-17 11.5-28.5T640-840h120q33 0 56.5 23.5T840-760v120q0 17-11.5 28.5T800-600q-17 0-28.5-11.5T760-640Z"/></svg>';
    var ICON_SEND = '<svg viewBox="0 -960 960 960" width="22" height="22" aria-hidden="true">' +
        '<path fill="currentColor" d="M176-183q-20 8-38-3.5T120-220v-180l320-80-320-80v-180q0-22 18-33.5t38-3.5l616 260q25 11 25 37t-25 37L176-183Z"/></svg>';
    var ICON_CHECK = '<svg viewBox="0 -960 960 960" width="14" height="14" aria-hidden="true">' +
        '<path fill="currentColor" d="m382-354 339-339q12-12 28-12t28 12q12 12 12 28.5T777-636L410-268q-12 12-28 12t-28-12L182-440q-12-12-11.5-28.5T183-497q12-12 28.5-12t28.5 12l142 143Z"/></svg>';
    var ICON_UP = '<svg viewBox="0 -960 960 960" width="14" height="14" aria-hidden="true">' +
        '<path fill="currentColor" d="M440-647 244-451q-12 12-28 11.5T188-452q-11-12-11.5-28t11.5-28l264-264q6-6 13-8.5t15-2.5q8 0 15 2.5t13 8.5l264 264q11 11 11 27.5T772-452q-12 12-28.5 12T715-452L520-647v447q0 17-11.5 28.5T480-160q-17 0-28.5-11.5T440-200v-447Z"/></svg>';

    function iconButton(id, title, html) {
        var b = document.createElement('md-icon-button');
        b.id = id;
        b.className = 'cmc-icon-btn';
        b.title = title;
        b.setAttribute('aria-label', title);
        b.innerHTML = html;
        return b;
    }

    function buildShotLayer() {
        var layer = el('div', 'cmc-shot-layer cmc-shot-empty cmc-hidden');
        layer.id = 'cmc-shot-layer';
        var hint = el('div', 'cmc-shot-hint', '拖动框选截图区域 · Esc 取消');
        hint.id = 'cmc-shot-hint';
        var rectEl = el('div', 'cmc-shot-rect');
        rectEl.id = 'cmc-shot-rect';
        rectEl.style.display = 'none';
        var sizeEl = el('div', 'cmc-shot-size', '');
        sizeEl.id = 'cmc-shot-size';
        sizeEl.style.display = 'none';
        var bar = el('div', 'cmc-shot-bar cmc-hidden');
        bar.id = 'cmc-shot-bar';

        function numField(id, label) {
            var f = document.createElement('md-outlined-text-field');
            f.id = id;
            f.className = 'cmc-crop-field';
            f.label = label;
            f.setAttribute('inputmode', 'numeric');
            return f;
        }
        var cropW = numField('cmc-crop-w', '宽');
        var cropH = numField('cmc-crop-h', '高');
        var cancel = document.createElement('md-text-button');
        cancel.id = 'cmc-crop-cancel';
        cancel.className = 'cmc-crop-cancel';
        cancel.textContent = '取消';
        var ok = document.createElement('md-filled-button');
        ok.id = 'cmc-crop-ok';
        ok.className = 'cmc-crop-ok';
        ok.textContent = '截取';
        bar.appendChild(cropW);
        bar.appendChild(cropH);
        bar.appendChild(cancel);
        bar.appendChild(ok);

        layer.appendChild(hint);
        layer.appendChild(rectEl);
        layer.appendChild(sizeEl);
        layer.appendChild(bar);

        shotNodes = { layer: layer, hint: hint, rect: rectEl, size: sizeEl, bar: bar,
            cropW: cropW, cropH: cropH, cancel: cancel, ok: ok };
        return layer;
    }

    function build() {
        if (document.getElementById('cmc-root')) return;
        if (!document.documentElement) return;

        var root = el('div', 'cmc-root cmc-off');
        root.id = 'cmc-root';

        var panel = el('div', 'cmc-panel cmc-hidden');
        panel.id = 'cmc-panel';

        var head = el('div', 'cmc-head');
        var title = el('div', 'cmc-title');
        var dot = el('span', 'cmc-dot');
        dot.id = 'cmc-dot';
        title.appendChild(dot);
        title.appendChild(el('span', 'cmc-title-txt', 'Kitten4 协作聊天'));
        head.appendChild(title);

        var me = document.createElement('md-assist-chip');
        me.id = 'cmc-me';
        me.className = 'cmc-me';
        me.label = '协作成员';
        me.title = '我的协作身份';
        head.appendChild(me);
        panel.appendChild(head);

        var bar = el('div', 'cmc-bar', '等待协作连接…');
        bar.id = 'cmc-bar';
        panel.appendChild(bar);

        var list = el('div', 'cmc-list');
        list.id = 'cmc-list';
        var empty = el('div', 'cmc-empty');
        empty.id = 'cmc-empty';
        empty.appendChild(el('div', 'cmc-empty-t', '还没有消息'));
        list.appendChild(empty);
        panel.appendChild(list);

        var preview = el('div', 'cmc-preview cmc-hidden');
        preview.id = 'cmc-preview';
        var previewStrip = el('div', 'cmc-preview-strip');
        previewStrip.id = 'cmc-preview-strip';
        var previewMeta = el('div', 'cmc-preview-meta');
        previewMeta.id = 'cmc-preview-meta';
        var previewX = document.createElement('md-text-button');
        previewX.className = 'cmc-preview-x';
        previewX.textContent = '清空';
        previewX.title = '清空待发图片';
        preview.appendChild(previewStrip);
        preview.appendChild(previewMeta);
        preview.appendChild(previewX);
        panel.appendChild(preview);

        var menu = el('div', 'cmc-mention cmc-hidden');
        menu.id = 'cmc-mention';
        panel.appendChild(menu);

        var jump = el('button', 'cmc-jump cmc-hidden');
        jump.id = 'cmc-jump';
        jump.type = 'button';
        jump.title = '跳到被 @ 的那条消息';
        jump.appendChild(el('span', 'cmc-jump-dot'));
        var jumpTxt = el('span', 'cmc-jump-txt', '');
        jumpTxt.id = 'cmc-jump-txt';
        jump.appendChild(jumpTxt);
        var jumpGo = el('span', 'cmc-jump-go');
        jumpGo.innerHTML = ICON_UP;
        jump.appendChild(jumpGo);
        panel.appendChild(jump);

        var inputArea = el('div', 'cmc-input-area');
        var atBtn = iconButton('cmc-at', '提及成员', ICON_AT);
        var imgBtn = iconButton('cmc-img', '发送图片', ICON_IMG);
        var shotBtn = iconButton('cmc-shot', '自定义大小截图', ICON_SHOT);

        var input = document.createElement('md-outlined-text-field');
        input.id = 'cmc-input';
        input.className = 'cmc-input';
        input.placeholder = '发消息';
        input.setAttribute('aria-label', '消息内容');

        var sendBtn = document.createElement('md-filled-icon-button');
        sendBtn.id = 'cmc-send';
        sendBtn.className = 'cmc-send';
        sendBtn.title = '发送';
        sendBtn.setAttribute('aria-label', '发送');
        sendBtn.innerHTML = ICON_SEND;

        inputArea.appendChild(atBtn);
        inputArea.appendChild(imgBtn);
        inputArea.appendChild(shotBtn);
        inputArea.appendChild(input);
        inputArea.appendChild(sendBtn);
        panel.appendChild(inputArea);

        var file = document.createElement('input');
        file.type = 'file';
        file.accept = 'image/png,image/jpeg,image/webp,image/gif';
        file.multiple = true;
        file.id = 'cmc-file';
        file.className = 'cmc-file';
        panel.appendChild(file);

        var fabWrap = el('div', 'cmc-fab-wrap');
        var btn = document.createElement('md-fab');
        btn.id = 'cmc-btn';
        btn.className = 'cmc-btn';
        btn.title = 'Kitten4 协作聊天';
        btn.setAttribute('aria-label', 'Kitten4 协作聊天');
        btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = ICON_CHAT;

        var badge = el('span', 'cmc-badge cmc-hidden');
        badge.id = 'cmc-badge';
        fabWrap.appendChild(btn);
        fabWrap.appendChild(badge);

        var lightbox = el('div', 'cmc-lightbox cmc-hidden');
        lightbox.id = 'cmc-lightbox';
        var bigImg = document.createElement('img');
        bigImg.alt = '图片大图';
        bigImg.id = 'cmc-lightbox-img';
        var bigMeta = el('div', 'cmc-lightbox-meta', '');
        bigMeta.id = 'cmc-lightbox-meta';
        lightbox.appendChild(bigImg);
        lightbox.appendChild(bigMeta);

        var layer = buildShotLayer();

        root.appendChild(panel);
        root.appendChild(fabWrap);
        root.appendChild(lightbox);
        document.documentElement.appendChild(root);
        document.documentElement.appendChild(layer);

        nodes = {
            root: root, panel: panel, list: list, input: input, sendBtn: sendBtn,
            bar: bar, dot: dot, me: me, btn: btn, badge: badge,
            preview: preview, previewStrip: previewStrip, previewMeta: previewMeta, previewX: previewX,
            menu: menu, atBtn: atBtn, imgBtn: imgBtn, shotBtn: shotBtn, file: file,
            empty: empty,
            jump: jump, jumpTxt: jumpTxt,
            lightbox: lightbox, bigImg: bigImg, bigMeta: bigMeta,
            shotLayer: layer, shotHint: shotNodes.hint, shotRect: shotNodes.rect, shotSize: shotNodes.size,
            shotBar: shotNodes.bar, cropW: shotNodes.cropW, cropH: shotNodes.cropH,
            cropCancel: shotNodes.cancel, cropOk: shotNodes.ok
        };
        bind();
        loadPos();
        renderStatus();
        renderList();
        renderIdentity();
    }

    function bind() {
        nodes.btn.addEventListener('click', function () {
            if (suppressClick) { suppressClick = false; return; }   
            var dbg = window.__cmUiDebug;
            if (dbg) { dbg.clicks++; dbg.lastClickConnected = !!st.connected; dbg.lastClickOpen = open; }
            if (!st.connected && !st.collab) return;
            setOpen(!open);
        });
        nodes.btn.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            if (st.connected || st.collab) setOpen(!open);
        });

        
        nodes.btn.addEventListener('pointerdown', onDragStart);
        nodes.btn.addEventListener('pointermove', onDragMove);
        nodes.btn.addEventListener('pointerup', onDragEnd);
        nodes.btn.addEventListener('pointercancel', onDragEnd);

        nodes.jump.addEventListener('click', jumpToAt);


        nodes.input.addEventListener('keydown', onInputKey);
        nodes.input.addEventListener('input', function () { refreshMention(); });
        nodes.sendBtn.addEventListener('click', doSend);

        nodes.atBtn.addEventListener('click', function (e) {
            e.preventDefault();
            insertAt();
        });
        nodes.imgBtn.addEventListener('click', function () { nodes.file.click(); });
        nodes.shotBtn.addEventListener('click', openShotLayer);
        nodes.file.addEventListener('change', function () {
            var picked = nodes.file.files ? Array.prototype.slice.call(nodes.file.files) : [];
            nodes.file.value = '';
            if (picked.length) addImages(picked);
        });
        nodes.previewX.addEventListener('click', clearImage);
        nodes.bigImg.addEventListener('load', updateBigMeta);
        nodes.bigImg.addEventListener('click', function (e) { e.stopPropagation(); });
        nodes.bigMeta.addEventListener('click', function (e) { e.stopPropagation(); });
        nodes.lightbox.addEventListener('click', closeLightbox);
        nodes.lightbox.addEventListener('wheel', onLightboxWheel, { passive: false });
        nodes.bigImg.addEventListener('pointerdown', onPanStart);
        nodes.bigImg.addEventListener('pointermove', onPanMove);
        nodes.bigImg.addEventListener('pointerup', onPanEnd);
        nodes.bigImg.addEventListener('pointercancel', onPanEnd);
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            if (!nodes.lightbox.classList.contains('cmc-hidden')) { closeLightbox(); return; }
            if (shot.active) closeShotLayer();
        });

        nodes.shotLayer.addEventListener('pointerdown', onShotDown);
        nodes.shotLayer.addEventListener('pointermove', onShotMove);
        nodes.shotLayer.addEventListener('pointerup', onShotUp);
        nodes.shotLayer.addEventListener('pointercancel', onShotUp);
        nodes.cropW.addEventListener('input', applyCropFields);
        nodes.cropH.addEventListener('input', applyCropFields);
        nodes.cropCancel.addEventListener('click', closeShotLayer);
        nodes.cropOk.addEventListener('click', confirmShot);

        
        nodes.panel.addEventListener('mousedown', function (e) {
            if (!mention.open) return;
            if (nodes.menu.contains(e.target) || nodes.atBtn.contains(e.target)) return;
            closeMention();
        });

        nodes.list.addEventListener('scroll', function () {
            stickBottom = (nodes.list.scrollHeight - nodes.list.scrollTop - nodes.list.clientHeight) < 28;
            if (scrollRaf) return;
            scrollRaf = requestAnimationFrame(function () { scrollRaf = 0; updateAtJump(); });
        });

        window.addEventListener('resize', function () {
            if (pos) applyPos(pos.x, pos.y, false);
            placePanel();
            updateAtJump();
        });

        window.addEventListener('message', onMessage);
    }

    function viewport() {
        return { w: window.innerWidth || document.documentElement.clientWidth || 360,
                 h: window.innerHeight || document.documentElement.clientHeight || 640 };
    }
    function ballSize() {
        return (nodes.btn && nodes.btn.offsetWidth) || 48;
    }
    function clampPos(x, y) {
        var v = viewport(), s = ballSize(), m = 10;
        return {
            x: Math.min(Math.max(m, x), Math.max(m, v.w - s - m)),
            y: Math.min(Math.max(m, y), Math.max(m, v.h - s - m))
        };
    }

    
    function applyPos(x, y, animate) {
        if (!nodes.root) return;
        pos = clampPos(x, y);
        if (animate) {
            nodes.root.classList.add('cmc-anim');
            clearTimeout(applyPos.t);
            applyPos.t = setTimeout(function () { nodes.root.classList.remove('cmc-anim'); }, 380);
        }
        nodes.root.style.left = Math.round(pos.x) + 'px';
        nodes.root.style.top = Math.round(pos.y) + 'px';
        nodes.root.style.bottom = 'auto';
        placePanel();
    }

    
    function placePanel() {
        if (!nodes.panel) return;
        var v = viewport(), s = ballSize();
        var ph = (nodes.panel.offsetHeight || 440);
        var x = pos ? pos.x : 0, y = pos ? pos.y : 0;

        var toRight = (x + s / 2) > v.w / 2;
        nodes.panel.classList.toggle('cmc-panel-right', toRight);

        var down = (y - ph - 18) < 8;
        nodes.panel.classList.toggle('cmc-panel-down', down);

        var room = down ? (v.h - y - s - 18) : (y - 18);
        nodes.panel.style.maxHeight = Math.max(200, Math.min(412, room)) + 'px';
    }

    function loadPos() {
        var p = null;
        try { p = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch (e) { p = null; }
        var v = viewport(), s = ballSize();
        if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') {
            p = { x: 20, y: v.h - s - 20 };     
        }
        applyPos(p.x, p.y, false);
    }
    function savePos() {
        try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch (e) {}
    }

    function onDragStart(e) {
        if (e.button !== undefined && e.button !== 0) return;
        var r = nodes.btn.getBoundingClientRect();
        dragStart = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, id: e.pointerId };
        dragMoved = 0;
        nodes.root.classList.remove('cmc-anim');   
        nodes.root.classList.add('cmc-dragging');
        try { nodes.btn.setPointerCapture(e.pointerId); } catch (err) {}
    }

    function onDragMove(e) {
        if (!dragStart) return;
        var dx = e.clientX - dragStart.px;
        var dy = e.clientY - dragStart.py;
        dragMoved = Math.max(dragMoved, Math.abs(dx) + Math.abs(dy));
        if (dragMoved < 3) return;
        nodes.btn.classList.add('cmc-drag-on');
        applyPos(dragStart.x + dx, dragStart.y + dy, false);
        if (!dragRaf) dragRaf = requestAnimationFrame(function () { dragRaf = 0; placePanel(); });
    }

    function onDragEnd(e) {
        if (!dragStart) return;
        dragStart = null;
        nodes.root.classList.remove('cmc-dragging');
        nodes.btn.classList.remove('cmc-drag-on');
        try { nodes.btn.releasePointerCapture(e.pointerId); } catch (err) {}

        if (dragMoved > 6) {
            
            suppressClick = true;
            setTimeout(function () { suppressClick = false; }, 400);
            applyPos(pos.x, pos.y, false);
            savePos();
            updateAtJump();
        }
        dragMoved = 0;
    }

    function setOpen(next) {
        if (window.__cmUiDebug) { if (next) window.__cmUiDebug.opens++; else window.__cmUiDebug.closes++; }
        open = next;
        nodes.panel.classList.toggle('cmc-hidden', !open);
        nodes.root.classList.toggle('cmc-open', open);
        nodes.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            nodes.badge.classList.add('cmc-hidden');
            nodes.badge.classList.remove('cmc-badge-at');
            nodes.badge.textContent = '';
            unread = 0;
            atPending = false;
            placePanel();
            ping();
            applyTitle();   
            setTimeout(function () {
                if (!open) return;
                if (stickBottom) nodes.list.scrollTop = nodes.list.scrollHeight;
                try { nodes.input.focus(); } catch (e) {}
                updateAtJump();
            }, 180);
        } else {
            closeMention();
            hideJump();
            try { nodes.input.blur(); } catch (e) {}
            
            if (unread > 0) {
                nodes.badge.textContent = atPending ? '@' : String(unread);
                nodes.badge.classList.toggle('cmc-badge-at', atPending);
                nodes.badge.classList.remove('cmc-hidden');
            }
            applyTitle();
        }
    }

    

    function clearImage() {
        pendingImgs = [];
        renderPreview();
    }

    var zoom = { s: 1, x: 0, y: 0 };
    var pan = null;
    var capturing = false;
    var shotSeq = 0;
    var shotWait = {};

    function resetZoom() {
        zoom.s = 1;
        zoom.x = 0;
        zoom.y = 0;
        pan = null;
        if (!nodes.bigImg) return;
        nodes.bigImg.style.transform = '';
        nodes.bigImg.style.cursor = '';
    }

    function applyZoom() {
        if (!nodes.bigImg) return;
        nodes.bigImg.style.transform = 'translate3d(' + zoom.x.toFixed(2) + 'px,' + zoom.y.toFixed(2) + 'px,0) scale(' + zoom.s.toFixed(4) + ')';
        nodes.bigImg.style.cursor = pan ? 'grabbing' : (zoom.s > 1.001 ? 'grab' : 'zoom-in');
    }

    function clampZoomPan() {
        var img = nodes.bigImg;
        if (!img || !img.offsetWidth || !img.offsetHeight) return;
        var maxX = Math.max(0, (img.offsetWidth * zoom.s - img.offsetWidth) / 2);
        var maxY = Math.max(0, (img.offsetHeight * zoom.s - img.offsetHeight) / 2);
        zoom.x = Math.max(-maxX, Math.min(maxX, zoom.x));
        zoom.y = Math.max(-maxY, Math.min(maxY, zoom.y));
    }

    function updateBigMeta() {
        if (!nodes.bigMeta || !nodes.bigImg) return;
        var w = nodes.bigImg.naturalWidth || 0;
        var h = nodes.bigImg.naturalHeight || 0;
        nodes.bigMeta.textContent = (w && h ? (w + ' × ' + h + ' · ') : '') + '滚轮缩放 · 点击空白处关闭';
    }

    function openLightbox(u) {
        resetZoom();
        nodes.bigImg.src = u;
        updateBigMeta();
        nodes.lightbox.classList.remove('cmc-hidden');
    }

    function closeLightbox() {
        if (!nodes.lightbox) return;
        nodes.lightbox.classList.add('cmc-hidden');
        nodes.bigImg.removeAttribute('src');
        nodes.bigMeta.textContent = '';
        resetZoom();
    }

    function onLightboxWheel(e) {
        if (nodes.lightbox.classList.contains('cmc-hidden')) return;
        e.preventDefault();
        var img = nodes.bigImg;
        var rect = img.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 16;
        else if (e.deltaMode === 2) dy *= rect.height;
        var factor = Math.exp(-dy * 0.0015);
        var ns = Math.max(1, Math.min(8, zoom.s * factor));
        if (Math.abs(ns - zoom.s) < 0.0001) return;
        var ratio = ns / zoom.s;
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        zoom.x += (e.clientX - cx) * (1 - ratio);
        zoom.y += (e.clientY - cy) * (1 - ratio);
        zoom.s = ns;
        if (zoom.s <= 1.0001) { zoom.s = 1; zoom.x = 0; zoom.y = 0; }
        clampZoomPan();
        applyZoom();
    }

    function onPanStart(e) {
        if (zoom.s <= 1) return;
        e.preventDefault();
        pan = { px: e.clientX, py: e.clientY, x: zoom.x, y: zoom.y, id: e.pointerId };
        try { nodes.bigImg.setPointerCapture(e.pointerId); } catch (err) {}
        applyZoom();
    }

    function onPanMove(e) {
        if (!pan) return;
        zoom.x = pan.x + (e.clientX - pan.px);
        zoom.y = pan.y + (e.clientY - pan.py);
        clampZoomPan();
        applyZoom();
    }

    function onPanEnd() {
        if (!pan) return;
        try { nodes.bigImg.releasePointerCapture(pan.id); } catch (err) {}
        pan = null;
        applyZoom();
    }

    function imageFromUrl(url, cb) {
        var img = new Image();
        img.onerror = function () { cb(null, '这张图读不出来'); };
        img.onload = function () {
            var out = encodeImage(img);
            if (!out) { cb(null, '这张图处理失败，换一张试试'); return; }
            cb(out);
        };
        img.src = url;
    }

    function readImage(file, cb) {
        var fr = new FileReader();
        fr.onerror = function () { cb(null, '这张图读不出来'); };
        fr.onload = function () { imageFromUrl(fr.result, cb); };
        fr.readAsDataURL(file);
    }

    function openShotLayer() {
        if (capturing || shot.active || !nodes.shotLayer) return;
        shot.active = true;
        shot.drag = null;
        shot.rect = null;
        nodes.cropW.value = '';
        nodes.cropH.value = '';
        paintCrop(true);
        nodes.shotLayer.classList.remove('cmc-hidden', 'cmc-shot-hide');
        nodes.shotLayer.classList.add('cmc-shot-empty');
        nodes.root.classList.add('cmc-capturing');
    }

    function closeShotLayer() {
        if (!nodes.shotLayer) return;
        shot.active = false;
        shot.drag = null;
        shot.rect = null;
        nodes.shotLayer.classList.add('cmc-hidden');
        nodes.shotLayer.classList.remove('cmc-shot-hide', 'cmc-shot-empty');
        nodes.root.classList.remove('cmc-capturing');
    }

    function clampCrop(r) {
        var v = viewport();
        var x = Math.max(0, Math.min(v.w - 1, Math.round(r.x)));
        var y = Math.max(0, Math.min(v.h - 1, Math.round(r.y)));
        var w = Math.max(1, Math.min(v.w - x, Math.round(r.w)));
        var h = Math.max(1, Math.min(v.h - y, Math.round(r.h)));
        return { x: x, y: y, w: w, h: h };
    }

    function paintCrop(live) {
        var r = shot.rect;
        if (!r) {
            nodes.shotRect.style.display = 'none';
            nodes.shotSize.style.display = 'none';
            nodes.shotBar.classList.add('cmc-hidden');
            if (shot.active) nodes.shotLayer.classList.add('cmc-shot-empty');
            return;
        }
        nodes.shotLayer.classList.remove('cmc-shot-empty');
        nodes.shotRect.style.display = 'block';
        nodes.shotRect.style.left = r.x + 'px';
        nodes.shotRect.style.top = r.y + 'px';
        nodes.shotRect.style.width = r.w + 'px';
        nodes.shotRect.style.height = r.h + 'px';
        nodes.shotSize.style.display = 'block';
        nodes.shotSize.textContent = r.w + ' × ' + r.h;
        var v = viewport();
        var sx = Math.min(v.w - 100, Math.max(4, r.x));
        var sy = r.y + r.h + 8;
        if (sy + 28 > v.h - 12) sy = Math.max(8, r.y - 32);
        nodes.shotSize.style.left = sx + 'px';
        nodes.shotSize.style.top = sy + 'px';
        nodes.shotBar.classList.remove('cmc-hidden');
        if (!live) {
            nodes.cropW.value = String(r.w);
            nodes.cropH.value = String(r.h);
        }
    }

    function shotPoint(e) {
        var v = viewport();
        return {
            x: Math.max(0, Math.min(v.w, e.clientX)),
            y: Math.max(0, Math.min(v.h, e.clientY))
        };
    }

    function onShotDown(e) {
        if (!shot.active) return;
        if (e.button !== undefined && e.button !== 0) return;
        if (nodes.shotBar.contains(e.target)) return;
        e.preventDefault();
        var p = shotPoint(e);
        shot.drag = { x: p.x, y: p.y };
        shot.rect = null;
        paintCrop(true);
        try { nodes.shotLayer.setPointerCapture(e.pointerId); } catch (err) {}
    }

    function onShotMove(e) {
        if (!shot.active || !shot.drag) return;
        var p = shotPoint(e);
        var d = shot.drag;
        if (Math.abs(p.x - d.x) < 2 && Math.abs(p.y - d.y) < 2) return;
        shot.rect = clampCrop({
            x: Math.min(d.x, p.x), y: Math.min(d.y, p.y),
            w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y)
        });
        paintCrop(true);
    }

    function onShotUp(e) {
        if (!shot.active || !shot.drag) return;
        shot.drag = null;
        try { nodes.shotLayer.releasePointerCapture(e.pointerId); } catch (err) {}
        if (!shot.rect || shot.rect.w < 8 || shot.rect.h < 8) {
            shot.rect = null;
            paintCrop(false);
            return;
        }
        paintCrop(false);
    }

    function applyCropFields() {
        if (!shot.active || !shot.rect) return;
        var v = viewport();
        var rawW = parseInt(String(nodes.cropW.value || '').replace(/[^\d]/g, ''), 10);
        var rawH = parseInt(String(nodes.cropH.value || '').replace(/[^\d]/g, ''), 10);
        if (!(rawW > 0) && !(rawH > 0)) return;
        var w = rawW > 0 ? rawW : shot.rect.w;
        var h = rawH > 0 ? rawH : shot.rect.h;
        var maxW = v.w - shot.rect.x, maxH = v.h - shot.rect.y;
        if (w > maxW) { w = maxW; nodes.cropW.value = String(w); }
        if (h > maxH) { h = maxH; nodes.cropH.value = String(h); }
        w = Math.max(16, w);
        h = Math.max(16, h);
        shot.rect = { x: shot.rect.x, y: shot.rect.y, w: Math.round(w), h: Math.round(h) };
        paintCrop(true);
        nodes.shotSize.textContent = shot.rect.w + ' × ' + shot.rect.h;
    }

    function cropShotData(dataUrl, r, cb) {
        var img = new Image();
        img.onerror = function () { cb(null, '截图处理失败'); };
        img.onload = function () {
            try {
                var v = viewport();
                var kx = img.naturalWidth / Math.max(1, v.w);
                var ky = img.naturalHeight / Math.max(1, v.h);
                var sx = Math.max(0, Math.round(r.x * kx));
                var sy = Math.max(0, Math.round(r.y * ky));
                var sw = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(r.w * kx)));
                var sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(r.h * ky)));
                var cv = document.createElement('canvas');
                cv.width = sw;
                cv.height = sh;
                cv.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
                imageFromUrl(cv.toDataURL('image/png'), cb);
            } catch (e) {
                cb(null, '截图处理失败');
            }
        };
        img.src = dataUrl;
    }

    function confirmShot() {
        if (!shot.active || capturing || !shot.rect) return;
        var r = { x: shot.rect.x, y: shot.rect.y, w: shot.rect.w, h: shot.rect.h };
        if (r.w < 8 || r.h < 8) return;
        shot.active = false;
        shot.drag = null;
        capturing = true;
        nodes.shotLayer.classList.add('cmc-shot-hide');
        var finished = false;
        var finish = function (res, errText) {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            capturing = false;
            nodes.shotLayer.classList.add('cmc-hidden');
            nodes.shotLayer.classList.remove('cmc-shot-hide', 'cmc-shot-empty');
            nodes.root.classList.remove('cmc-capturing');
            if (errText || !res || !res.ok || !res.dataUrl) {
                sys(errText || (res && res.error) || '截图失败', 'bad');
                return;
            }
            if (pendingImgs.length >= MAX_IMGS) {
                sys('一次最多 ' + MAX_IMGS + ' 张，先发掉一些吧', 'bad');
                return;
            }
            cropShotData(res.dataUrl, r, function (item, why) {
                if (!item) { sys(why || '截图处理失败', 'bad'); return; }
                pendingImgs.push(item);
                window.__cmUiDebug.lastShot = { w: item.w, h: item.h };
                renderPreview(true);
                if (open) nodes.list.scrollTop = nodes.list.scrollHeight;
            });
        };
        var id = ++shotSeq;
        shotWait[id] = finish;
        var timer = setTimeout(function () { delete shotWait[id]; finish(null, '截图超时，请重试'); }, 6000);
        setTimeout(function () {
            if (!shotWait[id]) return;
            try {
                window.postMessage({ type: 'CM_SHOT_REQ', id: id }, '*');
            } catch (e) {
                delete shotWait[id];
                finish(null, '截图失败：' + (e.message || e));
            }
        }, 100);
    }

    var IMG_MAX_W = 1920;
    var IMG_MAX_H = 1080;
    var IMG_JPEG_Q = 0.92;

    function hasAlpha(cv) {
        try {
            var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
            for (var i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
            return false;
        } catch (e) { return false; }
    }

    function encodeImage(img) {
        var w = img.width, h = img.height;
        if (!w || !h) return null;
        try {
            var scale = Math.min(1, IMG_MAX_W / w, IMG_MAX_H / h);
            var cw = Math.max(1, Math.round(w * scale));
            var ch = Math.max(1, Math.round(h * scale));
            var cv = document.createElement('canvas');
            cv.width = cw;
            cv.height = ch;
            cv.getContext('2d').drawImage(img, 0, 0, cw, ch);
            var alpha = hasAlpha(cv);
            var url = alpha ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', IMG_JPEG_Q);
            if (!url) return null;
            return { url: url, w: cw, h: ch, alpha: alpha,
                kb: Math.max(1, Math.round(url.length / 1024)) };
        } catch (e) {
            return null;
        }
    }

    function renderPreview(stickEnd) {
        if (!nodes.previewStrip) return;
        var keepLeft = nodes.previewStrip.scrollLeft;
        while (nodes.previewStrip.firstChild) nodes.previewStrip.removeChild(nodes.previewStrip.firstChild);

        if (!pendingImgs.length) {
            nodes.preview.classList.add('cmc-hidden');
            nodes.previewMeta.textContent = '';
            updateAtJump();
            return;
        }
        hideJump();   

        pendingImgs.forEach(function (it) {
            var box = el('div', 'cmc-thumb');
            var im = document.createElement('img');
            im.src = it.url;
            im.alt = '';
            box.appendChild(im);
            nodes.previewStrip.appendChild(box);
        });

        var kb = pendingImgs.reduce(function (a, b) { return a + b.kb; }, 0);
        var tr = pendingImgs.filter(function (x) { return x.alpha; }).length;
        nodes.previewMeta.textContent = pendingImgs.length + ' 张 · ' + kb + 'KB' + (tr ? ' · 透明 ' + tr : '');
        nodes.preview.classList.remove('cmc-hidden');
        
        nodes.previewStrip.scrollLeft = stickEnd ? nodes.previewStrip.scrollWidth : keepLeft;
    }

    
    function addImages(files) {
        var list = Array.prototype.slice.call(files || []).filter(function (f) {
            return /^image\//.test(f.type || '');
        });
        if (!list.length) { sys('只能发图片', 'bad'); return; }

        var room = MAX_IMGS - pendingImgs.length;
        if (room <= 0) { sys('一次最多 ' + MAX_IMGS + ' 张，先发掉一些吧', 'bad'); return; }
        if (list.length > room) {
            sys('一次最多 ' + MAX_IMGS + ' 张，多出的 ' + (list.length - room) + ' 张没有加进来');
            list = list.slice(0, room);
        }

        var slots = new Array(list.length);
        var done = 0, failed = 0;
        list.forEach(function (f, i) {
            readImage(f, function (item, why) {
                if (item) slots[i] = item; else { failed++; if (why) sys(why, 'bad'); }
                if (++done < list.length) return;
                slots.forEach(function (it) { if (it) pendingImgs.push(it); });
                renderPreview(list.length === 1);
                if (pendingImgs.length) nodes.list.scrollTop = nodes.list.scrollHeight;
                if (failed && !pendingImgs.length) sys('图片没能加进来', 'bad');
            });
        });
    }

    

    function insertAt() {
        var input = nodes.input;
        var v = input.value;
        var pos = input.selectionStart === null ? v.length : input.selectionStart;
        var needSpace = pos > 0 && !/\s$/.test(v.slice(0, pos));
        var text = (needSpace ? ' ' : '') + '@';
        input.value = v.slice(0, pos) + text + v.slice(pos);
        var caret = pos + text.length;
        input.setSelectionRange(caret, caret);
        input.focus();
        refreshMention();
    }

    
    function currentMentionQuery() {
        var input = nodes.input;
        var pos = input.selectionStart === null ? input.value.length : input.selectionStart;
        var before = input.value.slice(0, pos);
        var m = /(^|\s)@([^\s@]{0,12})$/.exec(before);
        if (!m) return null;
        return { q: m[2] || '', start: m.index + m[1].length, end: pos };
    }

    function refreshMention() {
        var ctx = currentMentionQuery();
        if (!ctx) { closeMention(); return; }
        var q = ctx.q.toLowerCase();
        mention.items = users.filter(function (u) {
            if (myId && Number(u.id) === Number(myId)) return false;
            if (!q) return true;
            return String(u.n || '').toLowerCase().indexOf(q) >= 0 || String(u.id).indexOf(q) >= 0;
        }).slice(0, 6);
        mention.index = 0;
        mention.open = true;
        renderMention();
    }

    function renderMention() {
        if (!mention.open) { nodes.menu.classList.add('cmc-hidden'); return; }
        nodes.menu.classList.remove('cmc-hidden');
        nodes.menu.textContent = '';
        if (!mention.items.length) {
            nodes.menu.appendChild(el('div', 'cmc-mention-empty',
                users.length > 1 ? '没有匹配的成员' : '还没有其他成员在线'));
            return;
        }
        mention.items.forEach(function (u, i) {
            var row = el('div', 'cmc-mention-item' + (i === mention.index ? ' cmc-mention-on' : ''));
            row.appendChild(avatarNode(u.n, u.id, u.a, true));
            var box = el('div', 'cmc-mention-txt');
            box.appendChild(el('span', 'cmc-mention-name', u.n));
            box.appendChild(el('span', 'cmc-mention-id', '#' + u.id));
            row.appendChild(box);
            row.addEventListener('mousedown', function (e) {
                e.preventDefault();
                pickMention(u);
            });
            nodes.menu.appendChild(row);
        });
    }

    function closeMention() {
        mention.open = false;
        mention.items = [];
        if (nodes.menu) nodes.menu.classList.add('cmc-hidden');
    }

    function pickMention(u) {
        var input = nodes.input;
        var ctx = currentMentionQuery();
        if (!ctx) { closeMention(); return; }
        var v = input.value;
        var insert = '@' + (u.n || String(u.id)) + ' ';
        input.value = v.slice(0, ctx.start) + insert + v.slice(ctx.end);
        var caret = ctx.start + insert.length;
        input.setSelectionRange(caret, caret);
        input.focus();
        closeMention();
    }

    function onInputKey(e) {
        if (mention.open) {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                mention.index = (mention.index + 1) % Math.max(1, mention.items.length);
                renderMention();
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                mention.index = (mention.index - 1 + mention.items.length) % Math.max(1, mention.items.length);
                renderMention();
                return;
            }
            if (e.key === 'Enter' && mention.items[mention.index]) {
                e.preventDefault();
                pickMention(mention.items[mention.index]);
                return;
            }
            if (e.key === 'Escape') { e.preventDefault(); closeMention(); return; }
        }
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); doSend(); }
    }

    function collectMentions(text) {
        var ids = [];
        users.forEach(function (u) {
            if (!u.n || !u.id) return;
            if (text.indexOf('@' + u.n) >= 0) ids.push(Number(u.id));
        });
        return ids;
    }

    

    function sys(text, level) {
        msgs.push({ sys: true, text: text, level: level || 'info', ts: Date.now() });
        renderList();
    }

    


    function newMsg(text, imgs, mentions, group) {
        var reqId = 'r' + (++reqSeq);
        var m = {
            id: 'me_' + reqId, text: text, nickname: myName, uid: myId, avatar: myAvatar,
            img: imgs && imgs.length ? imgs[0] : '',
            imgs: imgs ? imgs.slice() : [],
            mentions: mentions || [], ts: Date.now(), self: true, state: 'sending',
            group: group || '', frames: 1, sentN: 0, ackN: 0, failN: 0
        };
        msgs.push(m);
        renderList();
        return m;
    }

    function sendFrame(m, text, img, mentions, group, gi, gt) {
        var reqId = 'r' + (++reqSeq);
        m.frames = Math.max(1, gt || 1);
        pendingSend[reqId] = m;
        window.postMessage({
            type: 'CM_SEND', text: text, nickname: myName, reqId: reqId,
            img: img, mentions: mentions || [],
            gid: group || '', gi: gi || 0, gt: gt || 1
        }, '*');
    }

    
    function syncMsgState(m) {
        var f = m.frames || 1;
        if ((m.failN || 0) > 0) { m.state = 'failed'; return; }
        if ((m.ackN || 0) >= f) { m.state = 'ack'; return; }
        if ((m.sentN || 0) >= f) { m.state = 'sent'; return; }
        m.state = 'sending';
    }

    function doSend() {
        var text = nodes.input.value.trim();
        if (!text && !pendingImgs.length) return;
        if (!st.connected) { sys('还没连上协作频道，进入多人编辑后会自动连上'); return; }

        var imgs = pendingImgs.slice();
        var mentions = text ? collectMentions(text) : [];

        nodes.input.value = '';
        clearImage();
        closeMention();

        if (!imgs.length) {
            var one = newMsg(text, [], mentions);
            sendFrame(one, text, '', mentions, '', 0, 1);
            return;
        }

        if (imgs.length === 1) {
            var single = newMsg(text, [imgs[0].url], mentions);
            sendFrame(single, text, imgs[0].url, mentions, '', 0, 1);
            return;
        }

        
        var gid = 'g' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
        var group = newMsg(text, imgs.map(function (x) { return x.url; }), mentions, gid);
        var i = 0;
        (function step() {
            if (i >= imgs.length) return;
            var first = i === 0;
            
            sendFrame(group, first ? text : '', imgs[i].url, first ? mentions : [], gid, i, imgs.length);
            i++;
            if (i < imgs.length) setTimeout(step, SEND_GAP);
        })();
    }

    

    function onMessage(ev) {
        if (ev.source && ev.source !== window) return;
        var d = ev.data;
        if (!d || typeof d !== 'object') return;

        if (d.type === 'CM_STATUS') {
            st = d.s || st;
            renderStatus();
            return;
        }
        if (d.type === 'CM_IDENTITY') {
            
            var idSig = [d.userId || 0, d.name || '',
                (d.users || []).map(function (u) { return (u.id || 0) + ':' + (u.n || '') + ':' + (u.a || ''); }).join(',')
            ].join('|');
            if (idSig === lastIdSig) return;
            lastIdSig = idSig;

            if (d.userId) myId = d.userId;
            if (d.name) myName = d.name;
            if (Array.isArray(d.users)) users = d.users;
            var selfUser = findUser(myId);
            myAvatar = (selfUser && selfUser.a) || '';
            renderIdentity();
            renderList();
            if (mention.open) refreshMention();
            return;
        }
        if (d.type === 'CM_SHOT_RES') {
            var done = shotWait[d.id];
            if (!done) return;
            delete shotWait[d.id];
            done(d, '');
            return;
        }
        if (d.type === 'CM_SENT') {
            var m = pendingSend[d.reqId];
            if (!m) return;
            delete pendingSend[d.reqId];
            if (d.ok) {
                m.sentN = (m.sentN || 0) + 1;
                if (ackCredit > 0) {
                    
                    ackCredit--;
                    m.ackN = (m.ackN || 0) + 1;
                } else {
                    waitingAck.push(m);
                    if (waitingAck.length > 60) waitingAck.shift();
                }
                syncMsgState(m);
                if ((m.sentN || 0) >= (m.frames || 1) && !m.lateTimer) {
                    m.lateTimer = setTimeout(function () {
                        if (m.state === 'sent') { m.state = 'sent-nolog'; renderList(); }
                    }, 3000);
                }
                renderList();
            } else {
                m.failN = (m.failN || 0) + 1;
                m.state = 'failed';
                m.error = d.error;
                renderList();
                sys(d.error || '发送失败', 'bad');
            }
            return;
        }
        if (d.type === 'CM_ACK') {
            if (d.code === 1) {
                if (waitingAck.length) {
                    var t = waitingAck.shift();
                    t.ackN = (t.ackN || 0) + 1;
                    syncMsgState(t);
                } else {
                    if (ackCredit < 12) ackCredit++;
                }
                renderList();
            } else if (d.code !== 1) {
                sys('服务器拒绝了这条消息（code=' + d.code + '）', 'bad');
            }
            return;
        }
        if (d.type === 'CM_RECEIVE') {
            var mm = d.m || {};
            if (mm.id && msgs.some(function (x) { return x.id === mm.id; })) return;

            
            var gid = (typeof mm.gid === 'string' && mm.gid) ? mm.gid : '';
            if (gid) {
                var host = null;
                for (var gi2 = msgs.length - 1; gi2 >= 0; gi2--) {
                    if (msgs[gi2].group === gid) { host = msgs[gi2]; break; }
                }
                if (host) {
                    var parts = host._parts || (host.img ? [{ i: 0, u: host.img }] : []);
                    if (mm.img) parts.push({ i: mm.gi || 0, u: mm.img });
                    parts.sort(function (a, b) { return a.i - b.i; });
                    host._parts = parts;
                    host.imgs = parts.map(function (x) { return x.u; }).filter(Boolean);
                    if (!host.img) host.img = mm.img || '';
                    if (!host.text && mm.text) host.text = mm.text;
                    if (!(host.mentions || []).length && mm.mentions && mm.mentions.length) {
                        host.mentions = mm.mentions;
                    }
                    renderList();
                    if (!open && isMentionMe(host)) notifyAt();
                    return;
                }
            }

            var rec = {
                id: mm.id, text: mm.text, nickname: mm.nickname, uid: mm.uid || 0,
                avatar: mm.avatar || '', img: mm.img || '',
                imgs: mm.img ? [mm.img] : [], group: gid,
                _parts: mm.img ? [{ i: mm.gi || 0, u: mm.img }] : [],
                mentions: Array.isArray(mm.mentions) ? mm.mentions : [],
                ts: mm.ts, self: false, state: 'ack'
            };
            msgs.push(rec);
            renderList();
            
            if (shouldCountUnread()) {
                if (isMentionMe(rec)) notifyAt();
                else {
                    unread++;
                    if (!atPending && !open) {
                        nodes.badge.classList.remove('cmc-badge-at');
                        nodes.badge.textContent = String(unread);
                        nodes.badge.classList.remove('cmc-hidden');
                    }
                }
                if (!open) {
                    nodes.root.classList.add('cmc-flash');
                    setTimeout(function () { nodes.root.classList.remove('cmc-flash'); }, 1600);
                }
                applyTitle();
            }
        }
    }

    
    function isMentionMe(m) {
        if (!m || m.self || m.sys || !myId) return false;
        if (!Array.isArray(m.mentions) || !m.mentions.length) return false;
        return m.mentions.some(function (id) { return Number(id) === Number(myId); });
    }

    
    function notifyAt() {
        unread++;
        atPending = true;
        if (!open) {
            nodes.badge.textContent = '@';
            nodes.badge.classList.add('cmc-badge-at');
            nodes.badge.classList.remove('cmc-hidden');
        }
        applyTitle();
    }

    
    
    function attended() {
        if (document.hidden || document.visibilityState === 'hidden') return false;
        return pageFocused;
    }

    
    function shouldCountUnread() {
        return !open || !attended();
    }

    
    function onBackToPage() {
        if (!attended()) return;
        if (open && unread > 0) {
            unread = 0;
            atPending = false;
            applyTitle();
        }
    }

    function watchPage() {
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) onBackToPage();
        });
        window.addEventListener('focus', function () { pageFocused = true; onBackToPage(); });
        window.addEventListener('blur', function () { pageFocused = false; });
    }

    
    


    function siteTitle() {
        var t = String(document.title || '');
        return t.replace(TITLE_RE, '') || TITLE_BASE_DEFAULT;
    }

    function applyTitle() {
        var base = siteTitle();
        var want = (unread > 0)
            ? ('（你有' + unread + '条消息未读）' + base)
            : base;
        if (document.title !== want) document.title = want;
    }

    function watchTitle() {
        try {
            var t = document.querySelector('title');
            if (!t || !window.MutationObserver) return;
            new MutationObserver(function () { applyTitle(); }).observe(t, {
                childList: true, characterData: true, subtree: true
            });
        } catch (e) {}
    }

    

    
    
    var themeKey = '';

    function readTint() {
        var probe = [document.documentElement, document.body];
        for (var i = 0; i < probe.length; i++) {
            if (!probe[i]) continue;
            try {
                var v = getComputedStyle(probe[i]).getPropertyValue('--theme-color-0').trim();
                var m = /(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(v);
                if (m) return [+m[1], +m[2], +m[3]];
            } catch (e) {}
        }
        
        try {
            var h = document.querySelector('header[class*=header], div[class*=header--], div[class*=header]');
            if (h) {
                var m2 = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(h).backgroundColor);
                if (m2 && !(+m2[1] === 255 && +m2[2] === 255 && +m2[3] === 255)) return [+m2[1], +m2[2], +m2[3]];
            }
        } catch (e) {}
        return null;
    }

    function clampColor(c) {
        return c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v))); });
    }

    function mixRgb(a, b, k) {
        return clampColor(a.map(function (v, i) { return v + (b[i] - v) * k; }));
    }

    function rgbCss(c) { return 'rgb(' + c[0] + ' ' + c[1] + ' ' + c[2] + ')'; }

    function lumOf(c) { return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }

    function pageDark() {
        try {
            var probes = [document.body, document.documentElement, document.querySelector('#app, #root, main')];
            for (var i = 0; i < probes.length; i++) {
                if (!probes[i]) continue;
                var bg = getComputedStyle(probes[i]).backgroundColor || '';
                var m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/.exec(bg);
                if (m && (m[4] === undefined || Number(m[4]) > 0.5)) {
                    return lumOf([+m[1], +m[2], +m[3]]) < 0.42;
                }
            }
        } catch (e) {}
        return false;
    }

    function mdScheme(t, dark) {
        var W = [255, 255, 255], K = [0, 0, 0], s = {};
        if (!dark) {
            s['primary'] = rgbCss(t);
            s['on-primary'] = rgbCss(lumOf(t) > 0.62 ? [24, 18, 14] : W);
            s['primary-container'] = rgbCss(mixRgb(t, W, 0.8));
            s['on-primary-container'] = rgbCss(mixRgb(t, K, 0.55));
            s['secondary'] = rgbCss(mixRgb(t, [112, 100, 94], 0.78));
            s['on-secondary'] = rgbCss(W);
            s['secondary-container'] = rgbCss(mixRgb(t, W, 0.88));
            s['on-secondary-container'] = rgbCss(mixRgb(t, [52, 42, 37], 0.8));
            s['tertiary'] = s['secondary'];
            s['on-tertiary'] = s['on-secondary'];
            s['tertiary-container'] = rgbCss(mixRgb(t, W, 0.84));
            s['on-tertiary-container'] = rgbCss(mixRgb(t, [40, 34, 30], 0.82));
            s['surface'] = rgbCss(mixRgb(t, W, 0.975));
            s['on-surface'] = rgbCss(mixRgb(t, [22, 19, 17], 0.93));
            s['surface-container-lowest'] = rgbCss(W);
            s['surface-container-low'] = rgbCss(mixRgb(t, W, 0.956));
            s['surface-container'] = rgbCss(mixRgb(t, W, 0.936));
            s['surface-container-high'] = rgbCss(mixRgb(t, W, 0.906));
            s['surface-container-highest'] = rgbCss(mixRgb(t, W, 0.876));
            s['on-surface-variant'] = rgbCss(mixRgb(t, [96, 88, 84], 0.88));
            s['outline'] = rgbCss(mixRgb(t, [124, 116, 112], 0.82));
            s['outline-variant'] = rgbCss(mixRgb(t, [204, 196, 192], 0.86));
            s['error'] = '#b3261e';
            s['on-error'] = '#ffffff';
            s['error-container'] = '#f9dedc';
            s['on-error-container'] = '#410e0b';
            s['inverse-surface'] = '#303033';
            s['inverse-on-surface'] = '#f2f0f4';
            s['scrim'] = '#000000';
            s['shadow'] = '#000000';
        } else {
            s['primary'] = rgbCss(mixRgb(t, W, 0.38));
            s['on-primary'] = rgbCss(mixRgb(t, K, 0.74));
            s['primary-container'] = rgbCss(mixRgb(t, K, 0.52));
            s['on-primary-container'] = rgbCss(mixRgb(t, W, 0.88));
            s['secondary'] = rgbCss(mixRgb(t, [204, 194, 188], 0.72));
            s['on-secondary'] = rgbCss(mixRgb(t, K, 0.7));
            s['secondary-container'] = rgbCss(mixRgb(t, [70, 56, 48], 0.66));
            s['on-secondary-container'] = rgbCss(mixRgb(t, W, 0.88));
            s['tertiary'] = s['secondary'];
            s['on-tertiary'] = s['on-secondary'];
            s['tertiary-container'] = rgbCss(mixRgb(t, [60, 46, 40], 0.66));
            s['on-tertiary-container'] = rgbCss(mixRgb(t, W, 0.88));
            s['surface'] = rgbCss(mixRgb(t, [18, 16, 15], 0.94));
            s['on-surface'] = rgbCss(mixRgb(t, [238, 232, 228], 0.93));
            s['surface-container-lowest'] = rgbCss(mixRgb(t, [10, 9, 9], 0.95));
            s['surface-container-low'] = rgbCss(mixRgb(t, [24, 22, 21], 0.94));
            s['surface-container'] = rgbCss(mixRgb(t, [30, 28, 27], 0.94));
            s['surface-container-high'] = rgbCss(mixRgb(t, [38, 36, 35], 0.94));
            s['surface-container-highest'] = rgbCss(mixRgb(t, [46, 44, 43], 0.94));
            s['on-surface-variant'] = rgbCss(mixRgb(t, [204, 196, 192], 0.86));
            s['outline'] = rgbCss(mixRgb(t, [150, 142, 138], 0.82));
            s['outline-variant'] = rgbCss(mixRgb(t, [78, 70, 66], 0.82));
            s['error'] = '#f2b8b5';
            s['on-error'] = '#601410';
            s['error-container'] = '#8c1d18';
            s['on-error-container'] = '#f9dedc';
            s['inverse-surface'] = '#e6e0e9';
            s['inverse-on-surface'] = '#303033';
            s['scrim'] = '#000000';
            s['shadow'] = '#000000';
        }
        return s;
    }

    function applyTheme() {
        if (!nodes.root) return;
        var rgb = readTint() || [255, 120, 41];
        var dark = pageDark();
        var key = rgb.join(',') + (dark ? 'd' : 'l');
        if (key === themeKey) return;
        themeKey = key;
        var sch = mdScheme(rgb, dark);
        [nodes.root, nodes.shotLayer].forEach(function (host) {
            if (!host) return;
            Object.keys(sch).forEach(function (name) {
                host.style.setProperty('--md-sys-color-' + name, sch[name]);
            });
            host.style.colorScheme = dark ? 'dark' : 'light';
        });
    }

    var themeTimer = 0;
    function scheduleTheme() {
        if (themeTimer) return;
        themeTimer = setTimeout(function () { themeTimer = 0; applyTheme(); }, 40);
    }

    function watchTheme() {
        if (!window.MutationObserver) return;
        var mo = new MutationObserver(scheduleTheme);
        try {
            mo.observe(document.documentElement, {
                subtree: true, attributes: true, attributeFilter: ['style', 'class']
            });
            mo.observe(document.head, {
                subtree: true, childList: true, characterData: true,
                attributes: true, attributeFilter: ['href', 'rel', 'media']
            });
        } catch (e) {}
        document.addEventListener('click', scheduleTheme, true);
        document.addEventListener('visibilitychange', scheduleTheme, true);
        [0, 120, 400, 1000].forEach(function (t) { setTimeout(applyTheme, t); });
    }

    
    function readWorkName() {
        try {
            var inp = document.querySelector('input[placeholder="作品名称不能为空"]');
            if (inp && typeof inp.value === 'string') {
                var v = inp.value.trim();
                if (v) return v;
            }
            
            var top = document.querySelectorAll('input.CUI-input-common-input');
            for (var i = 0; i < top.length; i++) {
                var r = top[i].getBoundingClientRect();
                if (r.top > 60 || r.width < 60) continue;
                if (/作品名称|名称/.test(top[i].placeholder || '') && top[i].value.trim()) return top[i].value.trim();
            }
        } catch (e) {}
        return '';
    }

    function renderStatus() {
        if (!nodes.root) return;
        var s, cls;
        var workName = readWorkName() || st.projectName || '';
        if (st.connected && st.actorId) {
            
            var rid = st.roomId ? String(st.roomId) : '';
            var rname = workName || '房间';
            s = '已连接 · ' + rname + (rid ? '（' + rid + '）' : '');
            cls = 'cmc-dot cmc-dot-on';
        } else if (st.connected) {
            s = '正在同步房间信息…';
            cls = 'cmc-dot cmc-dot-wait';
        } else {
            s = '等待协作连接…';
            cls = 'cmc-dot';
        }
        nodes.bar.textContent = s;
        nodes.dot.className = cls;
        nodes.bar.title =
            (st.roomId ? '房间号 ' + st.roomId : '') +
            (workName ? ' · 作品：' + workName : '') +
            '\n收发 ' + st.msgOut + '/' + st.msgIn + ' · 回执 ' + st.acks +
            ' · rev ' + st.revision + (st.lastError ? ' · 错误 ' + st.lastError : '');

        if (st.connected || st.collab) nodes.root.classList.remove('cmc-off');
        else nodes.root.classList.add('cmc-off');
    }

    function shortLabel(name, id) {
        var n = String(name || '协作成员');
        if (n.length > 8) n = n.slice(0, 8) + '…';
        return id ? n + ' #' + id : n;
    }

    function renderIdentity() {
        if (!nodes.me) return;
        nodes.me.label = shortLabel(myName || '协作成员', myId);
        nodes.me.title = myId ? ('协作 id：' + myId + (myName ? ' · ' + myName : '')) : '正在获取协作身份…';
    }

    






    var lastIdSig = '';
    var rowMap = {};           
    var rowSig = {};           

    function keyOf(m, i) {
        if (m.sys) return 'sys#' + i;
        return 'm#' + (m.id || ('i' + i + '_' + m.ts));
    }

    function sigOf(m) {
        var urls = m.imgs && m.imgs.length ? m.imgs : (m.img ? [m.img] : []);
        return [
            m.self ? 1 : 0, m.state || '', m.text || '', urls.length,
            urls.length ? urls[0].length + ':' + (urls[urls.length - 1] || '').slice(-24) : '',
            (m.mentions || []).join(','), m.nickname || '', m.uid || 0, m.ts || 0,
            m.self ? (myAvatar || '') : (m.avatar || ''), myId || 0
        ].join('|');
    }

    function buildRow(m, atMe) {
        if (m.sys) return el('div', 'cmc-sys' + (m.level === 'bad' ? ' cmc-sys-bad' : ''), m.text);

        var row = el('div', 'cmc-row ' + (m.self ? 'cmc-row-self' : 'cmc-row-other'));
        var avaUrl = m.self ? myAvatar : (m.avatar || '');
        row.appendChild(avatarNode(m.self ? myName : m.nickname, m.self ? myId : m.uid, avaUrl));

        var wrap = el('div', 'cmc-msg ' + (m.self ? 'cmc-self' : 'cmc-other') + (atMe ? ' cmc-at' : ''));

        var meta = el('div', 'cmc-meta');
        meta.appendChild(m.self ? nameWithId('我', myId) : nameWithId(m.nickname, m.uid));
        meta.appendChild(el('span', 'cmc-time', hhmmss(m.ts)));
        if (atMe) meta.appendChild(el('span', 'cmc-atme', '@我'));
        if (m.self && m.state === 'ack') {
            var tick = el('span', 'cmc-tick');
            tick.innerHTML = ICON_CHECK;
            tick.title = '服务器已接收（operation_ack code=1）';
            meta.appendChild(tick);
        }
        wrap.appendChild(meta);

        
        var urls = m.imgs && m.imgs.length ? m.imgs : (m.img ? [m.img] : []);
        if (urls.length) {
            var n = urls.length;
            var box = el('div', 'cmc-imgs' + (n >= 5 ? ' cmc-imgs-3' : '') + (n === 1 ? ' cmc-imgs-1' : ''));
            urls.forEach(function (u) {
                if (!u) return;
                var im = document.createElement('img');
                im.className = 'cmc-img';
                im.alt = '图片';
                im.src = u;
                im.addEventListener('click', function () { openLightbox(u); });
                
                im.addEventListener('load', function () {
                    if (stickBottom && nodes.list) nodes.list.scrollTop = nodes.list.scrollHeight;
                });
                box.appendChild(im);
            });
            wrap.appendChild(box);
        }
        if (m.text) wrap.appendChild(el('div', 'cmc-text', m.text));

        if (m.state === 'sending') wrap.appendChild(el('div', 'cmc-flag', '发送中…'));
        if (m.state === 'sent-nolog') wrap.appendChild(el('div', 'cmc-flag', '已发出（未收到回执）'));
        if (m.state === 'failed') wrap.appendChild(el('div', 'cmc-flag cmc-flag-bad', '发送失败'));

        row.appendChild(wrap);
        return row;
    }

    function renderList() {
        if (!nodes.list) return;

        var slice = msgs.slice(-200);
        var base = msgs.length - slice.length;
        var list = nodes.list;
        var h0 = list.scrollHeight;

        
        var wanted = {};
        var i, m, key;
        for (i = 0; i < slice.length; i++) wanted[keyOf(slice[i], base + i)] = 1;
        Object.keys(rowMap).forEach(function (k) {
            if (!wanted[k]) {
                if (rowMap[k].parentNode === nodes.list) nodes.list.removeChild(rowMap[k]);
                delete rowMap[k];
                delete rowSig[k];
            }
        });

        
        var appended = false, mineAppended = false;
        for (i = 0; i < slice.length; i++) {
            m = slice[i];
            key = keyOf(m, base + i);
            var atMe = !m.sys && !m.self && Array.isArray(m.mentions) && myId &&
                m.mentions.some(function (id) { return Number(id) === Number(myId); });
            var sig = sigOf(m);

            if (!rowMap[key]) {
                var node = buildRow(m, atMe);
                node.setAttribute('data-key', key);
                if (!m.sys) node.classList.add('cmc-row-in');    
                nodes.list.appendChild(node);
                rowMap[key] = node;
                rowSig[key] = sig;
                appended = true;
                if (!m.sys && m.self) mineAppended = true;
            } else if (rowSig[key] !== sig) {
                var fresh = buildRow(m, atMe);                  
                fresh.setAttribute('data-key', key);
                nodes.list.replaceChild(fresh, rowMap[key]);
                rowMap[key] = fresh;
                rowSig[key] = sig;
            }
        }

        
        var grew = list.scrollHeight !== h0;
        if ((stickBottom && (appended || grew)) || mineAppended) {
            nodes.list.scrollTop = nodes.list.scrollHeight;
            stickBottom = true;
        }
        if (appended || grew) updateAtJump();

        if (nodes.empty) {
            var real = 0;
            for (i = 0; i < msgs.length; i++) if (!msgs[i].sys) { real++; break; }
            nodes.empty.classList.toggle('cmc-hidden', real > 0);
        }
    }

    

    function atList() {
        var out = [];
        for (var i = 0; i < msgs.length; i++) {
            var m = msgs[i];
            if (!isMentionMe(m)) continue;
            out.push({ key: keyOf(m, i), name: m.nickname || '有人' });
        }
        return out;
    }

    function hideJump() {
        jumpKey = '';
        if (nodes.jump) nodes.jump.classList.add('cmc-hidden');
        if (nodes.panel) nodes.panel.classList.remove('cmc-jump-on');
    }

    
    function updateAtJump() {
        if (!nodes.jump) return;
        if (!open || !nodes.list || !myId || pendingImgs.length) { hideJump(); return; }

        var target = null;
        var items = atList();
        for (var i = items.length - 1; i >= 0; i--) {
            if (!rowMap[items[i].key]) continue;
            target = items[i];
            break;
        }
        if (!target) { hideJump(); return; }

        var node = rowMap[target.key];
        var lr = nodes.list.getBoundingClientRect();
        var nr = node.getBoundingClientRect();
        var hidden = nr.bottom < lr.top + 4 || nr.top > lr.bottom - 4;

        if (!hidden || atSeen[target.key]) { hideJump(); return; }

        jumpKey = target.key;
        nodes.jump.setAttribute('data-key', target.key);
        nodes.jumpTxt.textContent = target.name + ' @ 了你';
        nodes.jump.classList.toggle('cmc-jump-down', nr.top > lr.bottom - 4);
        nodes.jump.classList.remove('cmc-hidden');
        
        nodes.panel.classList.add('cmc-jump-on');
        if (stickBottom) nodes.list.scrollTop = nodes.list.scrollHeight;
    }

    function jumpToAt() {
        if (window.__cmUiDebug) window.__cmUiDebug.jumpClicks = (window.__cmUiDebug.jumpClicks || 0) + 1;
        var key = nodes.jump.getAttribute('data-key') || jumpKey;
        var node = key && rowMap[key];
        if (!node) { updateAtJump(); return; }
        atSeen[key] = 1;

        var lr = nodes.list.getBoundingClientRect();
        var nr = node.getBoundingClientRect();
        var top = nodes.list.scrollTop + (nr.top - lr.top) - Math.max(0, (lr.height - nr.height) / 2);
        
        stickBottom = false;
        if (window.__cmUiDebug) window.__cmUiDebug.lastJump = { key: key, from: nodes.list.scrollTop, to: top, h: nr.height };
        try { nodes.list.scrollTo({ top: top, behavior: 'smooth' }); }
        catch (e) { nodes.list.scrollTop = top; }
        
        clearTimeout(jumpFallbackT);
        jumpFallbackT = setTimeout(function () {
            if (Math.abs(nodes.list.scrollTop - top) > 4) nodes.list.scrollTop = top;
        }, 420);

        node.classList.remove('cmc-hit');
        void node.offsetWidth;
        node.classList.add('cmc-hit');
        setTimeout(function () { node.classList.remove('cmc-hit'); }, 1700);

        hideJump();
    }

    function ping() { window.postMessage({ type: 'CM_PING' }, '*'); }

    function start() {
        build();
        applyTheme();
        watchTheme();
        watchTitle();
        watchPage();
        ping();
        setTimeout(ping, 400);
        setInterval(ping, 5000);

        var lastWork = readWorkName();
        setInterval(function () {
            var now = readWorkName();
            if (now && now !== lastWork) { lastWork = now; renderStatus(); }
        }, 3000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
    setTimeout(function () {
        if (document.getElementById('cmc-root')) return;
        build();
        applyTheme();
    }, 1500);
})();
