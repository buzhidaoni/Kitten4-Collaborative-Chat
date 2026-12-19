const path = require('path');
const { Browser, sleep } = require('../tools/br');

const PREFIX = '#%^&114514*/n';
let passed = 0, failed = 0;
function ok(name, cond, extra) {
    if (cond) { passed++; console.log('  PASS ' + name); }
    else { failed++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}
function flatten(op) {
    const out = [];
    (function walk(n) {
        if (!Array.isArray(n)) return;
        if (typeof n[0] === 'string') { out.push(n); return; }
        n.forEach(walk);
    })(op);
    return out;
}
function parseFrame(frame) {
    const arr = JSON.parse(frame.slice(2));
    return { name: arr[0], payload: arr[1] };
}

(async function main() {
    const fileUrl = 'file:///' + path.join(__dirname, 'ui.test.html').replace(/\\/g, '/');
    const br = new Browser({ width: 1280, height: 900 });
    await br.start();
    const page = await br.newPage(fileUrl);
    try {
        console.log('== 进入页面立刻连接 ==');
        await page.waitFor(`!!document.getElementById('cmc-root')`, 3000, 30);
        await page.waitFor(`!!document.querySelector('#cmc-dot.cmc-dot-on')`, 1500, 30);
        const bar = await page.ev(`document.getElementById('cmc-bar').textContent`);
        ok('页面就绪后立刻显示已连接（没有 700ms 延迟）', bar.indexOf('已连接') === 0 && bar.indexOf('测试作品') >= 0 && bar.indexOf('777') >= 0, bar);
        ok('连接的是屏幕1背景 sceneA（不是当前 sceneB）', await page.ev(`window.__cmChatDebug.chatSceneId === 'sceneA' && window.__cmChatDebug.actorId === 'sceneA'`) === true);

        await page.ev(`document.getElementById('cmc-btn').click()`);
        await page.waitFor(`!document.getElementById('cmc-panel').classList.contains('cmc-hidden')`, 2000, 40);
        ok('点悬浮球展开聊天面板', true);

        console.log('== 发送文字 -> 屏幕1背景注释 -> 回执后立即删 ==');
        const sent0 = await page.ev(`window.__wsSent.length`);
        await page.ev(`(function(){
            var i=document.getElementById('cmc-input');
            i.value='你好';
            i.dispatchEvent(new Event('input',{bubbles:true}));
            document.getElementById('cmc-send').click();
        })()`);
        await sleep(120);
        const frames1 = await page.ev(`window.__wsSent.slice()`);
        ok('点击发送发出一条协作帧', frames1.length === sent0 + 1, frames1.length - sent0);
        const p1 = parseFrame(frames1[sent0]);
        const cmd1 = flatten(p1.payload.op)[0];
        ok('帧路径落在 theatre/scenes/sceneA/block_data_json/comments', p1.name === 'operation' && cmd1[0] === 'theatre' && cmd1[1] === 'scenes' && cmd1[2] === 'sceneA' && cmd1[3] === 'block_data_json' && cmd1[4] === 'comments' && String(cmd1[5]).indexOf('chat_') === 0, cmd1 && cmd1.slice(0, 6));
        ok('注释坐标为 9999,9999', cmd1[6].i.location.join(',') === '9999,9999', cmd1[6].i.location);
        const body1 = JSON.parse(cmd1[6].i.text.slice(PREFIX.length));
        ok('正文正确', body1.t === '你好');
        await page.ev(`window.__testWs.emit('42' + JSON.stringify(['operation_ack', { code: 1, user_id: 99 }]))`);
        await sleep(100);
        const frames2 = await page.ev(`window.__wsSent.slice()`);
        ok('回执 code=1 后立刻追加删除帧', frames2.length === sent0 + 2, frames2.length - sent0);
        const cmdDel = flatten(parseFrame(frames2[sent0 + 1]).payload.op)[0];
        ok('删除帧指向同一注释且 r=true', cmdDel[1] === 'scenes' && cmdDel[2] === 'sceneA' && cmdDel[5] === cmd1[5] && cmdDel[6].r === true, cmdDel);
        ok('自己的消息显示已送达勾', await page.ev(`!!document.querySelector('.cmc-row-self .cmc-tick')`) === true);

        console.log('== 接收他人消息 ==');
        const remoteBody = { v: 1, id: 'chat_other', u: 42, n: '小明', t: '收到啦', ts: Date.now() };
        const relayFrame = '42' + JSON.stringify(['operation_relay', {
            op: [[['theatre', 'scenes', 'sceneA', 'block_data_json', 'comments', 'chat_other', {
                i: { id: 'chat_other', parent_id: null, text: PREFIX + JSON.stringify(remoteBody), pinned: false, size: [140, 48], location: [9999, 9999], auto_layout: false, color_theme: 'BLUE' }
            }]]]
        }]);
        const blocked = await page.ev(`window.__testWs.emit(${JSON.stringify(relayFrame)})`);
        await sleep(80);
        ok('屏幕1背景的对方消息能接收并上屏', blocked === true && await page.ev(`Array.from(document.querySelectorAll('.cmc-row-other .cmc-text')).some(function(x){return x.textContent==='收到啦'})`) === true);
        const relayBad = '42' + JSON.stringify(['operation_relay', {
            op: [[['theatre', 'actors', 'actor1', 'block_data_json', 'comments', 'chat_bad', {
                i: { id: 'chat_bad', parent_id: null, text: PREFIX + JSON.stringify({ v: 1, id: 'chat_bad', t: '不该出现', u: 43, n: '路人' }), pinned: false, size: [140, 48], location: [9999, 9999], auto_layout: false, color_theme: 'BLUE' }
            }]]]
        }]);
        const blockedBad = await page.ev(`window.__testWs.emit(${JSON.stringify(relayBad)})`);
        await sleep(60);
        ok('角色里的暗号注释被拦且不显示', blockedBad === true && await page.ev(`!document.body.textContent.includes('不该出现')`) === true);

        console.log('== 截屏键：自定义选区大小 ==');
        const shotLen = await page.ev(`(function(){ window.__shotDataUrl = window.__makeShot(1180, 680); return window.__shotDataUrl.length; })()`);
        ok('测试截图数据大于旧上限', shotLen > 200000, shotLen);
        await page.ev(`document.getElementById('cmc-shot').click()`);
        await page.waitFor(`!document.getElementById('cmc-shot-layer').classList.contains('cmc-hidden')`, 2000, 30);
        ok('点截屏键只进入选区模式，不立刻截图', await page.ev(`window.__captureCalls.length === 0`) === true);
        ok('选区模式下聊天 UI 已隐藏', await page.ev(`document.getElementById('cmc-root').classList.contains('cmc-capturing') && getComputedStyle(document.getElementById('cmc-root')).visibility === 'hidden'`) === true);
        await page.ev(`(function(){
            var l=document.getElementById('cmc-shot-layer');
            function pe(t,x,y){ l.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true})); }
            pe('pointerdown',150,120); pe('pointermove',300,220); pe('pointermove',450,320); pe('pointerup',450,320);
        })()`);
        await sleep(60);
        ok('拖动框选 300×200 区域', await page.ev(`document.getElementById('cmc-shot-size').textContent === '300 × 200' && document.getElementById('cmc-crop-w').value === '300' && document.getElementById('cmc-crop-h').value === '200'`) === true);
        await page.ev(`(function(){
            var w=document.getElementById('cmc-crop-w'); w.value='360'; w.dispatchEvent(new Event('input',{bubbles:true}));
            var h=document.getElementById('cmc-crop-h'); h.value='180'; h.dispatchEvent(new Event('input',{bubbles:true}));
        })()`);
        await sleep(60);
        ok('输入宽高自定义截图大小 360×180', await page.ev(`document.getElementById('cmc-shot-size').textContent === '360 × 180' && document.getElementById('cmc-shot-rect').style.width === '360px' && document.getElementById('cmc-shot-rect').style.height === '180px' && document.getElementById('cmc-shot-bar').classList.contains('cmc-hidden') === false`) === true);
        await page.ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
        await sleep(60);
        ok('Esc 取消选区并恢复 UI', await page.ev(`document.getElementById('cmc-shot-layer').classList.contains('cmc-hidden') && !document.getElementById('cmc-root').classList.contains('cmc-capturing') && window.__captureCalls.length === 0`) === true);

        await page.ev(`document.getElementById('cmc-shot').click()`);
        await page.waitFor(`!document.getElementById('cmc-shot-layer').classList.contains('cmc-hidden')`, 1500, 30);
        await page.ev(`(function(){
            var l=document.getElementById('cmc-shot-layer');
            function pe(t,x,y){ l.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true})); }
            pe('pointerdown',120,100); pe('pointermove',260,220); pe('pointermove',420,400); pe('pointerup',420,400);
        })()`);
        await sleep(50);
        const btnBox = await page.ev(`(function(){
            var okBtn = document.getElementById('cmc-crop-ok');
            var cancelBtn = document.getElementById('cmc-crop-cancel');
            return {
                okW: okBtn.getBoundingClientRect().width,
                cancelW: cancelBtn.getBoundingClientRect().width,
                padL: parseFloat(getComputedStyle(okBtn).paddingLeft),
                cancelPadL: parseFloat(getComputedStyle(cancelBtn).paddingLeft)
            };
        })()`);
        ok('截取/取消按钮保持 MD3 内边距（不被页面全局重置清零）', btnBox.okW >= 60 && btnBox.cancelW >= 46 && btnBox.padL >= 16 && btnBox.cancelPadL >= 10, btnBox);
        const expSize = await page.ev(`(function(){
            var x=120,y=100,w=300,h=300;
            var kx=1180/window.innerWidth, ky=680/window.innerHeight;
            return { w: Math.max(1, Math.min(1180-Math.round(x*kx), Math.round(w*kx))),
                     h: Math.max(1, Math.min(680-Math.round(y*ky), Math.round(h*ky))) };
        })()`);
        const beforeCalls = await page.ev(`window.__captureCalls.length`);
        await page.ev(`document.getElementById('cmc-crop-ok').click()`);
        await page.waitFor(`window.__captureCalls.length > ${beforeCalls}`, 2500, 30);
        const call = await page.ev(`window.__captureCalls[window.__captureCalls.length - 1]`);
        ok('点截取后向后台发 CM_CAPTURE', call.type === 'CM_CAPTURE', call);
        ok('截图时聊天 UI 已隐藏（不会拍进截图）', call.hidden === true && call.visibility === 'hidden', call);
        await page.waitFor(`!document.getElementById('cmc-preview').classList.contains('cmc-hidden') && document.querySelectorAll('#cmc-preview-strip .cmc-thumb img').length === 1`, 4000, 50);
        const lastShot = await page.ev(`window.__cmUiDebug.lastShot`);
        ok('按选区实际像素输出截图（300×300 区域）', !!lastShot && Math.abs(lastShot.w - expSize.w) <= 1 && Math.abs(lastShot.h - expSize.h) <= 1, { lastShot, expSize });
        const previewMeta = await page.ev(`document.getElementById('cmc-preview-meta').textContent`);
        const kbM = /(\d+)KB/.exec(previewMeta);
        ok('截图出现在输入框预览里', previewMeta.indexOf('1 张') === 0 && !!kbM && Number(kbM[1]) > 0, previewMeta);
        ok('截图返回后选区层关闭、UI 恢复显示', await page.ev(`document.getElementById('cmc-shot-layer').classList.contains('cmc-hidden') && !document.getElementById('cmc-root').classList.contains('cmc-capturing') && getComputedStyle(document.getElementById('cmc-root')).visibility === 'visible'`) === true);
        ok('缩略图右上角没有关闭按钮', await page.ev(`document.querySelectorAll('.cmc-thumb-x, .cmc-thumb button').length === 0 && document.querySelectorAll('#cmc-preview-strip .cmc-thumb').length === 1`) === true);

        const beforeShotSend = await page.ev(`window.__wsSent.length`);
        await page.ev(`document.getElementById('cmc-send').click()`);
        await sleep(150);
        const frames3 = await page.ev(`window.__wsSent.slice()`);
        ok('截图作为图片消息发出', frames3.length === beforeShotSend + 1, frames3.length - beforeShotSend);
        const shotCmd = flatten(parseFrame(frames3[beforeShotSend]).payload.op)[0];
        const shotBody = JSON.parse(shotCmd[6].i.text.slice(PREFIX.length));
        ok('发出的截图完整保留（无字节上限压缩）', typeof shotBody.img === 'string' && shotBody.img.length > 50000, shotBody.img && shotBody.img.length);
        ok('输入框预览已清空', await page.ev(`document.getElementById('cmc-preview').classList.contains('cmc-hidden')`) === true);
        await page.ev(`window.__testWs.emit('42' + JSON.stringify(['operation_ack', { code: 1, user_id: 99 }]))`);
        await sleep(120);
        ok('图片消息上屏并带缩略图', await page.ev(`document.querySelectorAll('.cmc-row-self .cmc-img').length >= 1`) === true);
        ok('没有出现旧版「图片太大」错误', await page.ev(`!document.body.textContent.includes('图片太大') && !document.body.textContent.includes('太长')`) === true);

        console.log('== 点击图片放大 + 滚轮缩放 + 无右上角关闭按钮 ==');
        await page.ev(`document.querySelector('.cmc-row-self .cmc-img').click()`);
        await page.waitFor(`!document.getElementById('cmc-lightbox').classList.contains('cmc-hidden')`, 2000, 30);
        await page.waitFor(`document.getElementById('cmc-lightbox-img').naturalWidth > 0`, 3000, 40);
        ok('点击图片打开全屏大图', true);
        ok('大图没有右上角关闭按钮', await page.ev(`!document.getElementById('cmc-lightbox-close') && document.querySelectorAll('.cmc-lightbox-close').length === 0`) === true);
        const meta = await page.ev(`document.getElementById('cmc-lightbox-meta').textContent`);
        ok('大图标注尺寸并提示滚轮缩放', /\d+ × \d+/.test(meta) && meta.indexOf('滚轮缩放') >= 0, meta);

        const rectInfo = await page.ev(`(function(){ var r=document.getElementById('cmc-lightbox-img').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}; })()`);
        ok('大图正常显示', rectInfo.w > 100 && rectInfo.h > 100, rectInfo);
        await page.ev(`(function(){
            var lb=document.getElementById('cmc-lightbox');
            lb.dispatchEvent(new WheelEvent('wheel',{deltaY:-420,clientX:${rectInfo.x},clientY:${rectInfo.y},bubbles:true,cancelable:true}));
        })()`);
        await sleep(80);
        const tr1 = await page.ev(`document.getElementById('cmc-lightbox-img').style.transform`);
        const scale1 = Number((/scale\(([\d.]+)\)/.exec(tr1) || [0, 0])[1]);
        ok('滚轮向上放大', scale1 > 1.3, { tr1, scale1 });
        await page.ev(`(function(){
            var lb=document.getElementById('cmc-lightbox');
            for (var i=0;i<12;i++) lb.dispatchEvent(new WheelEvent('wheel',{deltaY:600,clientX:${rectInfo.x},clientY:${rectInfo.y},bubbles:true,cancelable:true}));
        })()`);
        await sleep(80);
        const tr2 = await page.ev(`document.getElementById('cmc-lightbox-img').style.transform`);
        const scale2 = Number((/scale\(([\d.]+)\)/.exec(tr2) || [0, 9])[1]);
        ok('滚轮向下缩小并最小回到 1 倍', Math.abs(scale2 - 1) < 0.01, { tr2, scale2 });
        await page.ev(`(function(){
            var lb=document.getElementById('cmc-lightbox');
            lb.dispatchEvent(new WheelEvent('wheel',{deltaY:-420,clientX:${rectInfo.x},clientY:${rectInfo.y},bubbles:true,cancelable:true}));
        })()`);
        await sleep(60);
        await page.ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
        await sleep(80);
        ok('Esc 关闭大图', await page.ev(`document.getElementById('cmc-lightbox').classList.contains('cmc-hidden')`) === true);
        await page.ev(`document.querySelector('.cmc-row-self .cmc-img').click()`);
        await page.waitFor(`!document.getElementById('cmc-lightbox').classList.contains('cmc-hidden')`, 2000, 30);
        ok('重新打开大图时缩放已复位', await page.ev(`!document.getElementById('cmc-lightbox-img').style.transform || document.getElementById('cmc-lightbox-img').style.transform.indexOf('scale(1)') >= 0 || document.getElementById('cmc-lightbox-img').style.transform.indexOf('scale(1.0000)') >= 0`) === true);
        await page.ev(`document.getElementById('cmc-lightbox').click()`);
        await sleep(60);
        ok('点空白处关闭大图', await page.ev(`document.getElementById('cmc-lightbox').classList.contains('cmc-hidden')`) === true);

        console.log('== 输入框全部取消仍可用 ==');
        await page.ev(`document.getElementById('cmc-shot').click()`);
        await page.waitFor(`!document.getElementById('cmc-shot-layer').classList.contains('cmc-hidden')`, 1500, 30);
        await page.ev(`(function(){
            var l=document.getElementById('cmc-shot-layer');
            function pe(t,x,y){ l.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true})); }
            pe('pointerdown',200,200); pe('pointermove',280,250); pe('pointerup',360,300);
        })()`);
        await sleep(50);
        await page.ev(`document.getElementById('cmc-crop-ok').click()`);
        await page.waitFor(`!document.getElementById('cmc-preview').classList.contains('cmc-hidden') && document.querySelectorAll('#cmc-preview-strip .cmc-thumb').length === 1`, 4000, 50);
        ok('再次截图进入预览', await page.ev(`document.querySelectorAll('#cmc-preview-strip .cmc-thumb').length === 1`) === true);
        await page.ev(`document.querySelector('.cmc-preview-x').click()`);
        await sleep(80);
        ok('点右侧 × 可全部取消预览', await page.ev(`document.getElementById('cmc-preview').classList.contains('cmc-hidden') && document.querySelectorAll('#cmc-preview-strip .cmc-thumb').length === 0`) === true);

        console.log('== 仅在协作作品中显示悬浮球 ==');
        await page.navigate(fileUrl + '?offline=1');
        await page.waitFor(`!!document.getElementById('cmc-btn') && !!document.getElementById('cmc-btn').shadowRoot`, 6000, 40);
        await sleep(1600);
        ok('普通作品（没有协作连接）不显示悬浮球', await page.ev(`document.getElementById('cmc-root').classList.contains('cmc-off') && getComputedStyle(document.getElementById('cmc-root')).visibility === 'hidden'`) === true);

        await page.navigate(fileUrl + '?pending=1');
        await page.waitFor(`!!document.getElementById('cmc-btn') && !!document.getElementById('cmc-btn').shadowRoot && !!window.__testWs`, 6000, 40);
        await sleep(900);
        ok('协作作品尚未连上时悬浮球也立刻显示', await page.ev(`(function(){
            var r = document.getElementById('cmc-root');
            var cs = getComputedStyle(r);
            return !r.classList.contains('cmc-off') && cs.visibility === 'visible' && window.__testWs.readyState === 0 && window.__cmChatDebug.connected === false;
        })()`) === true);
        await page.ev(`document.getElementById('cmc-btn').click()`);
        await sleep(300);
        ok('等待连接时点悬浮球也能展开面板', await page.ev(`!document.getElementById('cmc-panel').classList.contains('cmc-hidden') && document.getElementById('cmc-bar').textContent.indexOf('等待协作连接') === 0`) === true);
        await page.ev(`(function(){
            var i = document.getElementById('cmc-input');
            i.value = 'hi';
            i.dispatchEvent(new Event('input', { bubbles: true }));
            document.getElementById('cmc-send').click();
        })()`);
        await sleep(150);
        ok('未连上时发消息给出明确提示', await page.ev(`document.getElementById('cmc-list').textContent.indexOf('还没连上协作频道') >= 0`) === true);
        const errs = await page.ev(`window.__errors.slice()`);
        ok('测试过程中没有页面脚本异常', errs.length === 0, errs);
    } catch (e) {
        failed++;
        console.log('  FAIL 执行中断: ' + e.message);
    } finally {
        try { page.close(); } catch (e) {}
        br.cleanup();
    }
    console.log('\nUI 测试结果: ' + passed + '/' + (passed + failed) + ' 通过');
    process.exit(failed ? 1 : 0);
})();
