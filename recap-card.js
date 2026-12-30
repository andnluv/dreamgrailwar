// 전쟁 결산 카드 화면. 금빛 성배와 흑성배 상태창의 색과 구조를 그대로 쓴다.
// 카드는 HTML 하나로 그린다. 게시판 코드는 그 HTML이고, 그림은 같은 HTML을 캔버스에 옮긴 것이다. 밖으로 보내는 것은 없다.
import { safePicture } from './bot-source.js';
import { buildRecap, hasSecrets, playerName, sawBlack, NO_NAME } from './recap.js';
import { loadPanelStyle, ringSvg } from './display.js';
import { sealSvg } from './seals.js';

const TINT = { // style.css의 gw-gold, gw-black과 같은 색
    gold: { paper: '#211b14', ink: '#fff9e6', dim: '#d7c6a6', key: '#ffda7b', tile: '#342b20', edge: '#685538', ring: '#897445', red: '#ff908c' },
    black: { paper: '#160e19', ink: '#fff1f6', dim: '#d6b9cf', key: '#ff709b', tile: '#311629', edge: '#65304e', ring: '#94506f', red: '#ff8d86' },
};
const SANS = "Pretendard,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
const TITLE = "MaruBuri,'Noto Serif KR',AppleMyungjo,Batang,serif";
const NUMBER = `Cinzel,${TITLE}`;
const WIDTH = 540, SCALE = 2;

const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const svgUrl = svg => 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg width="200" height="200" ')); // 크기가 없으면 캔버스에 그리지 못하는 브라우저가 있다
const SHADE = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="#8b909b" fill-opacity=".45"><circle cx="20" cy="16" r="7.5"/><path d="M5 40Q6 26 20 26T35 40Z"/></svg>');
const asset = (folder, id) => new URL(`${folder}/${id}.webp`, import.meta.url).href;

/**
 * 남은 획은 또렷하고 쓴 획은 흐린 영주 문양. 게시판 코드에는 주소 없는 SVG를 그대로 넣는다.
 * SVG를 지우는 게시판에서는 바탕색 사각형으로 가려 둔 막대 세 개가 대신 보인다.
 */
function sealMark(id, left, c, image) {
    const size = 60, known = /^[a-z0-9_]+$/i.test(id || '');
    const svg = known ? sealSvg(id, left, .28).replace('#ba122b', c.red) : '';
    const place = `width:${size}px;height:${size}px;`;
    if (known && image) return `<img src="${svgUrl(svg)}" alt="" style="display:block;${place}margin:0 auto 4px">`;
    const bars = [0, 1, 2].map(i => `<div style="margin:0;padding:0;width:8px;height:36px;background:${i < left ? c.red : c.edge}"></div>`).join('');
    return `<div style="display:flex;justify-content:center;align-items:center;gap:7px;${place}margin:0 auto 4px;padding:0">${bars}</div>`
        + (known ? svg.replace(/<svg xmlns="[^"]*" /, `<svg style="display:block;${place}max-width:none;margin:-${size + 4}px auto 4px;padding:0;fill:${c.red}" `).replace('>', `><path style="fill:${c.tile}" d="M0 0H100V100H0Z"/>`) : '');
}

/**
 * 카드 HTML. pics가 없으면 게시판용으로 글자와 영주 문양만 쓴다. 그림 주소를 넣으면 저장소 주인이 드러나기 때문이다.
 * 게시판의 다른 글이 쓰는 스타일이 섞이지 않게 클래스 없이 모든 요소에 스타일을 직접 적는다.
 */
export function cardHtml(r, pics = null) {
    const c = TINT[r.tint];
    const RESET = 'margin:0;padding:0;font:inherit;text-align:inherit;letter-spacing:normal;';
    const box = (style, ...inner) => `<div style="${RESET}${style}">${inner.join('')}</div>`;
    const text = (style, s) => `<span style="letter-spacing:normal;${style}">${esc(s)}</span>`;
    const pic = (src, size, more) => `<img src="${esc(src)}" alt="" data-spare="${SHADE}"${more} style="display:block;flex:none;box-sizing:border-box;width:${size}px;height:${size}px;border:1px solid ${c.edge};background:${c.tile}">`;
    const face = (who, size, gone) => {
        if (!pics) return '';
        const mine = who?.pic === 'player', src = mine ? pics.player : who?.pic === 'bot' ? pics.bot : who?.pic && asset('portraits', who.pic);
        return pic(src || SHADE, size, (gone && src ? ' data-gone' : '') + (mine ? ' data-y="10"' : '')); // 페르소나 그림은 세로로 길어 얼굴이 위쪽에 있다
    };
    const serif = (px, color, more = '') => `font:700 ${px}px/1.4 ${TITLE};color:${color};${more}`;
    const sans = (px, color, more = '') => `font:400 ${px}px/1.5 ${SANS};color:${color};${more}`;
    const head = s => box(serif(17, c.key, 'padding:0 0 8px'), esc(s));

    const top = box(`display:flex;align-items:center;gap:16px;padding:0 0 16px;border-bottom:1px solid ${c.edge}`,
        pics ? `<img src="${svgUrl(ringSvg(c.ring, c.paper, c.key))}" alt="" style="display:block;flex:none;width:92px;height:92px">` : '',
        box('flex:1;min-width:0',
            box(sans(14, c.dim), esc('성배전쟁 결산')),
            box(serif(38, c.key, 'line-height:1.25;padding:2px 0 4px'), esc(r.title)),
            box(sans(14, c.dim), esc(r.meta.join(' · ')))));
    const note = r.note ? box(serif(17, c.ink, 'padding:14px 0 0;line-height:1.6'), esc(r.note)) : '';

    const L = r.lead;
    const scene = pics && L?.scene ? `<img src="${esc(asset('cuts', L.scene.id))}" alt="" data-x="${L.scene.x}" data-y="30" data-optional style="display:block;box-sizing:border-box;width:100%;height:270px;margin:16px 0 0;border:1px solid ${c.ring}">` : '';
    const person = (who, label, me) => box(`flex:1 1 ${pics ? 170 : 120}px;min-width:0;display:flex;align-items:center;gap:12px`,
        face(who, 68), box('min-width:0',
            box(sans(14, c.key), esc(label + (me ? ' · 나' : ''))),
            box(serif(who?.name.length > 7 ? 17 : 20, c.ink, 'line-height:1.35'), esc(who?.name.replace(/(\S)\(/, '$1 (') ?? '정체 불명'))));
    const seals = Number.isInteger(L?.seals) && L.me ? box(`flex:none;text-align:center;${sans(14, c.red)}`,
        sealMark(L.emblem, Math.min(3, Math.max(0, L.seals)), c, !!pics), esc(`영주 ${L.seals}획 남음`)) : '';
    const pair = L ? [person(L.master, '마스터', L.me === 'master'), person(L.servant, L.cls, L.me === 'servant')] : [];
    const lead = L ? scene + box(`display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;margin:16px 0 0;padding:14px;background:${c.tile}`,
        ...(L.me === 'servant' ? pair.reverse() : pair), seals) : '';

    const stats = box(`display:flex;flex-wrap:wrap;margin:16px 0 0;border-top:1px solid ${c.edge};border-bottom:1px solid ${c.edge}`,
        ...r.stats.map(([n, label]) => box('flex:1 1 76px;padding:12px 2px;text-align:center',
            box(`font:700 30px/1.2 ${NUMBER};color:${c.key}`, esc(n)), box(sans(13, c.dim, 'padding:4px 0 0'), esc(label)))));
    const facts = r.facts.map(([k, v]) => box(`display:flex;gap:14px;padding:10px 0;border-bottom:1px solid ${c.edge}`,
        box(sans(14, c.dim, 'flex:none;width:96px;line-height:1.6'), esc(k)), box(sans(15, c.ink, 'flex:1;min-width:0'), esc(v)))).join('');

    const masters = r.rows.some(x => !x.me && x.master); // 다른 진영의 마스터를 하나도 모르면 빈자리를 늘어놓지 않는다
    const rows = r.rows.map(x => {
        const gone = x.tone === 'dead' || x.tone === 'none', name = x.servant?.name;
        const sub = [x.master && '마스터 ' + x.master.name, x.tag].filter(Boolean).join(' · ') || (x.servant ? '' : '정체를 밝히지 못함');
        return box(`display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:6px 0 0;padding:8px 12px 8px 10px;background:${c.tile};border-left:3px solid ${x.tone === 'win' || x.me ? c.key : c.edge}`,
            pics ? box('flex:none;display:flex;gap:4px', face(x.servant, 46, gone), !masters ? '' : x.tag === '중립 심판' ? box('width:46px') : face(x.master, 46, gone)) : '',
            box('flex:1 1 150px;min-width:0',
                box('', text(serif(16, x.tone === 'dead' ? c.dim : c.ink), x.cls + (name ? ' ' : '')), name ? text(serif(16, c.ink), name) : '', x.me ? text(sans(13, c.key), ' 나') : ''),
                sub ? box(sans(13, c.dim), esc(sub)) : ''),
            box('flex:0 1 auto;max-width:210px;text-align:right',
                x.at ? box(sans(13, c.dim), esc(x.at)) : '',
                box(sans(14, x.mine || x.tone === 'win' ? c.key : x.tone === 'live' ? c.ink : c.dim, x.mine || x.tone === 'win' ? 'font-weight:700' : ''), esc(x.text))));
    }).join('');

    return box(`box-sizing:border-box;width:100%;max-width:${WIDTH}px;margin:0 auto;padding:22px 20px 18px;background:${c.paper};border:1px solid ${c.ring};text-align:left;word-break:keep-all;overflow-wrap:anywhere;word-spacing:normal;text-transform:none;text-indent:0;text-shadow:none;white-space:normal;-webkit-text-size-adjust:100%;${sans(15, c.ink)}`,
        top, note, lead, stats, facts, box('padding:20px 0 0', head('진영 기록'), rows),
        box(sans(13, c.dim, 'padding:16px 0 0;text-align:center'), esc('꿈의 성배전쟁 · Fate 시리즈 기반 비공식 팬 창작')));
}

// ---------- HTML → 그림 ----------
const within = (promise, ms) => Promise.race([promise, new Promise(ok => setTimeout(ok, ms))]);

/** 글자를 화면에 놓인 줄 그대로 옮긴다 */
function drawText(g, node) {
    const cs = getComputedStyle(node.parentElement), range = document.createRange(), lines = [];
    let at = 0;
    for (const ch of node.data) {
        range.setStart(node, at);
        range.setEnd(node, at += ch.length);
        const r = range.getClientRects()[0];
        if (!r?.width) continue;
        const line = lines.at(-1);
        if (line && Math.abs(line.top - r.top) < 2) line.s += ch;
        else lines.push({ s: ch, left: r.left, top: r.top, height: r.height });
    }
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    g.fillStyle = cs.color;
    for (const { s, left, top, height } of lines) {
        const m = g.measureText(s), up = m.fontBoundingBoxAscent ?? height * .8, down = m.fontBoundingBoxDescent ?? height * .2;
        g.fillText(s, left, top + (height - up - down) / 2 + up);
    }
}
function drawImage(g, img, r) {
    // 비율이 다르면 넘치는 쪽을 자른다. data-x는 가운데에 둘 얼굴의 위치, data-y는 위에서부터 잘라 낼 비율이다.
    const { naturalWidth: w, naturalHeight: h } = img, k = Math.max(r.width / w, r.height / h), sw = r.width / k, sh = r.height / k;
    const x = Math.min(w - sw, Math.max(0, w * (img.dataset.x ?? 50) / 100 - sw / 2));
    g.drawImage(img, x, (h - sh) * (img.dataset.y ?? 50) / 100, sw, sh, r.left, r.top, r.width, r.height);
    if (!('gone' in img.dataset)) return;
    g.save(); // 쓰러진 인물은 색을 빼고 어둡게 한다. 캔버스 필터를 모르는 브라우저에서도 된다
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = '#808080';
    g.fillRect(r.left, r.top, r.width, r.height);
    g.restore();
    g.fillStyle = 'rgb(0 0 0 / .4)';
    g.fillRect(r.left, r.top, r.width, r.height);
}
function draw(g, el) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (el.tagName !== 'SPAN') {
        g.fillStyle = cs.backgroundColor;
        g.fillRect(r.left, r.top, r.width, r.height);
    }
    if (el.tagName === 'IMG' && el.naturalWidth) drawImage(g, el, r);
    for (const [side, x, y, w, h] of [['Top', 0, 0, 1, 0], ['Bottom', 0, 1, 1, 0], ['Left', 0, 0, 0, 1], ['Right', 1, 0, 0, 1]]) {
        const n = parseFloat(cs[`border${side}Width`]);
        if (!n) continue;
        g.fillStyle = cs[`border${side}Color`];
        g.fillRect(r.left + x * (r.width - n), r.top + y * (r.height - n), w ? r.width : n, h ? r.height : n);
    }
    for (const node of el.childNodes) node.nodeType === 3 ? drawText(g, node) : draw(g, node);
}
async function fontsReady() {
    loadPanelStyle('dark'); // 제목과 숫자 글꼴. 상태창 테마는 바뀌지 않는다
    const link = document.getElementById('gw-font-dark');
    if (link && !link.sheet) await within(new Promise(ok => ['load', 'error'].forEach(e => link.addEventListener(e, ok, { once: true }))), 3000);
}
/** 카드 HTML → PNG */
export async function cardImage(html) {
    await fontsReady();
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;left:-9999px;top:0;width:${WIDTH}px`;
    host.attachShadow({ mode: 'open' }).innerHTML = html;
    document.body.append(host);
    try {
        const card = host.shadowRoot.firstElementChild;
        await within(Promise.all([...card.querySelectorAll('img')].map(img => img.decode().catch(() => {
            if ('optional' in img.dataset) return img.remove();
            img.src = img.dataset.spare ?? SHADE;
            return img.decode().catch(() => {});
        }))), 15000);
        card.getBoundingClientRect(); // 배치를 끝내야 필요한 글꼴을 받기 시작한다
        await within(document.fonts.ready, 5000);
        const r = card.getBoundingClientRect(), canvas = document.createElement('canvas');
        canvas.width = Math.round(r.width * SCALE);
        canvas.height = Math.round(r.height * SCALE);
        const g = canvas.getContext('2d');
        g.scale(SCALE, SCALE);
        g.translate(-r.left, -r.top);
        draw(g, card);
        const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
        if (!blob) throw new Error('이 브라우저에서 그림을 만들지 못했습니다.');
        return blob;
    } finally { host.remove(); }
}

// ---------- 결산 창 ----------
async function copyText(area) {
    try { await navigator.clipboard.writeText(area.value); return true; }
    catch { area.focus(); area.select(); return document.execCommand('copy'); }
}

/** 결산 창을 연다. player는 내 캐릭터 그림 주소이고 없으면 실루엣이 나온다 */
export function openRecap(st, byNo, { player = null } = {}) {
    document.querySelector('.gw-recap')?.close();
    const name = playerName(st), secrets = hasSecrets(st), black = sawBlack(st);
    const dlg = document.createElement('dialog');
    dlg.className = 'gw-recap';
    dlg.setAttribute('aria-label', '전쟁 결산 카드');
    const check = (key, label, hint) => `<label class="gw-recap-check"><input type="checkbox" data-k="${key}"><span>${label}<small>${hint}</small></span></label>`;
    dlg.innerHTML = `
        <div class="gw-recap-bar"><b>전쟁 결산 카드</b><button type="button" class="menu_button" data-k="close">닫기</button></div>
        <div class="gw-recap-body">
            <div class="gw-recap-form">
                ${name == null ? '' : `<label class="gw-recap-name"><span>카드에 쓸 이름</span><input type="text" class="text_pole" data-k="name" maxlength="80" placeholder="${NO_NAME}"><small>이 카드에서만 바뀝니다. 전쟁 기록과 페르소나는 그대로입니다.</small></label>`}
                ${st.bot ? check('bot', '저장 이미지에 파트너 이름과 초상화 표시', '게시판 코드에는 반영하지 않습니다.') : ''}
                ${secrets ? check('open', '밝히지 못한 정체도 공개', '다른 진영의 진명과 마스터를 모두 보여 줍니다.') : ''}
                ${black ? check('hide', '숨은 결말 가리기', '이 결말을 모르는 사람에게 카드를 보여 줄 때 켜세요.') : ''}
            </div>
            <div class="gw-recap-tabs"><button type="button" class="menu_button" data-tab="image">이미지</button><button type="button" class="menu_button" data-tab="code">게시판 코드</button></div>
            <div class="gw-recap-view" data-k="image"><img alt="전쟁 결산 카드 미리 보기"></div>
            <div class="gw-recap-view" data-k="code"><div data-k="preview"></div><textarea class="text_pole" rows="4" readonly aria-label="게시판 코드"></textarea></div>
        </div>
        <div class="gw-recap-foot"><button type="button" class="menu_button" data-k="go"></button><small data-k="note" aria-live="polite"></small></div>`;
    const $ = k => dlg.querySelector(`[data-k="${k}"]`);
    const img = dlg.querySelector('img'), area = dlg.querySelector('textarea'), board = $('preview').attachShadow({ mode: 'open' });
    const HINT = { image: '저장되지 않으면 그림을 길게 눌러 저장하세요.', code: '게시판의 HTML 편집 칸에 붙여 넣으세요. 캐릭터 그림은 들어가지 않습니다.' };
    let tab = 'image', url = null, run = 0, timer;
    const say = text => { $('note').textContent = text; };
    const drop = () => { if (url) URL.revokeObjectURL(url); url = null; };

    async function render() {
        const id = ++run;
        $('go').disabled = true;
        const r = buildRecap(st, byNo, { name: $('name')?.value ?? name, open: !!$('open')?.checked, hide: !!$('hide')?.checked });
        area.value = board.innerHTML = cardHtml(r);
        if (tab === 'code') $('go').disabled = false;
        try {
            const show = $('bot')?.checked;
            const imageRecap = show ? buildRecap(st, byNo, { name:$('name')?.value ?? name, open:!!$('open')?.checked, hide:!!$('hide')?.checked, showBot:true }) : r;
            const blob = await cardImage(cardHtml(imageRecap, { player, bot:show && safePicture(st.bot?.picture) }));
            if (id !== run || !dlg.isConnected) return;
            drop();
            img.src = url = URL.createObjectURL(blob);
        } catch (err) { if (id === run) { drop(); say('그림을 만들지 못했습니다. ' + err.message); } }
        if (id === run) $('go').disabled = tab === 'image' && !url;
    }
    function show(next) {
        tab = next;
        dlg.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
        $('image').hidden = tab !== 'image';
        $('code').hidden = tab !== 'code';
        $('go').textContent = tab === 'image' ? '이미지 저장' : '코드 복사';
        $('go').disabled = tab === 'image' && !url;
        say(HINT[tab]);
    }
    async function go() {
        if (tab === 'code') return say(await copyText(area) ? '코드를 복사했습니다.' : '복사하지 못했습니다. 위 코드를 길게 눌러 직접 복사하세요.');
        const a = document.createElement('a');
        a.href = url;
        a.download = 'grail-war-recap.png'; // 한글 이름을 버리는 환경이 있다
        dlg.append(a);
        a.click();
        a.remove();
        say('이미지를 저장했습니다. ' + HINT.image);
    }
    if ($('name')) {
        $('name').value = name;
        $('name').addEventListener('input', () => { $('go').disabled = true; clearTimeout(timer); timer = setTimeout(render, 300); });
    }
    for (const k of ['open', 'hide', 'bot']) $(k)?.addEventListener('change', render);
    dlg.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
    $('go').addEventListener('click', go);
    $('close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => { run++; clearTimeout(timer); drop(); dlg.remove(); });
    // 실리태번의 단축키와 바깥 누르기 처리가 이 창의 입력에 반응하지 않게 한다.
    for (const e of ['keydown', 'mousedown', 'touchstart', 'click']) dlg.addEventListener(e, ev => ev.stopPropagation(), { passive: true });
    document.body.append(dlg);
    dlg.showModal();
    show('image');
    render();
}

/** 종료 상태창이 붙은 마지막 메시지 아래에 결산 버튼을 둔다. 메시지와 상태창의 내용은 건드리지 않는다. 버튼을 다시 맞추는 함수를 돌려준다 */
export function watchRecapButton(ended, open) {
    const chat = globalThis.document?.getElementById?.('chat');
    if (!chat || typeof MutationObserver === 'undefined') return () => {};
    let timer = null;
    const place = () => {
        timer = null;
        const end = ended() && [...chat.querySelectorAll('.mes_text :is(.gw-end,.custom-gw-end)')].at(-1), text = end && end.closest('.mes_text');
        const old = chat.querySelector('.gw-recap-open');
        if (old && old.previousElementSibling === text) return;
        old?.remove();
        if (!text) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'menu_button gw-recap-open';
        b.textContent = '전쟁 결산 카드 만들기';
        b.addEventListener('click', open);
        text.after(b);
    };
    const refresh = () => { timer ??= setTimeout(place, 50); };
    new MutationObserver(refresh).observe(chat, { childList: true, subtree: true });
    refresh();
    return refresh;
}
