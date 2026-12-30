// 화면 표시 전용. 판정용 난수와 별개로 문양을 정하고 전쟁 상태에 보존한다.
import { assignSeals, canonIds, originals, playerOnly, sealSvg } from './seals.js';
import { PORTRAITS, CUTS } from './portraits.js';
import { REGULAR, EXTRA } from './pool.js';

export function bindEmblems(st, preferences, personaKey) {
    if (!st.camps?.length || st.camps.every(c => c.master.emblem)) return;
    if (st.camps.some(c => 'emblem' in c.master)) return fillEmblems(st);
    const masters = st.camps.map(c => ({ ...c.master, personaId: personaKey }));
    const hasPlayer = masters.some(m => m.kind === 'player');
    const saved = hasPlayer ? preferences.sealChoices ?? {} : {};
    // 다른 전쟁에만 등장하는 프로필이 현재 NPC의 배정을 막지 않게 한다.
    const known = saved[personaKey];
    const available = originals.filter(id => !Object.values(saved).includes(id));
    const chosen = hasPlayer && (known ?? available[Math.floor(Math.random() * available.length)]);
    const seen = new Set();
    const eligible = masters.map(m => {
        if (m.kind === 'player' && !chosen) return {kind:'unknown'};
        if (m.kind === 'bot') return { kind:'npc' };
        if (m.kind !== 'canon') return m;
        if (!canonIds.includes(m.key) || seen.has(m.key)) return {kind:'unknown'};
        seen.add(m.key);
        return m;
    });
    const { ids } = assignSeals(eligible, chosen ? { [personaKey]: chosen } : {});
    st.camps.forEach((c,i) => { c.master.emblem = ids[i]; });
    fillEmblems(st);
    if (hasPlayer && !known && chosen) {
        preferences.sealChoices = { ...saved, [personaKey]: chosen };
        return true;
    }
    return false;
}

/** 문양이 빈 마스터를 채운다. 예전 전쟁에는 문양이 없던 인물이 있고, 고유 키가 없거나 도안이 소진된 경우도 있다 */
function fillEmblems(st) {
    const used = new Set(st.camps.map(c => c.master.emblem));
    for (const { master } of st.camps) {
        if (master.emblem) continue;
        const own = master.kind === 'canon' && canonIds.includes(master.key) && !used.has(master.key);
        master.emblem = own ? master.key : originals.find(id => !playerOnly.includes(id) && !used.has(id)) ?? null;
        used.add(master.emblem);
    }
}

const css = {
    pre: 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard-dynamic-subset.css',
    book: 'https://cdn.jsdelivr.net/gh/adrinerDP/font-kopubworld@28997aceeb0fa6322357b03b63aaf292e74868f4/css/batang.css',
    line: 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@700&display=swap',
    dark: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@700&display=swap',
    light: 'https://fonts.googleapis.com/css2?family=Rajdhani:wght@700&display=swap',
};
const faces = {
    dark: ['MaruBuri',700,'https://hangeul.pstatic.net/hangeul_static/webfont/MaruBuri/MaruBuri-Bold.woff2'],
    line: ['BookkMyungjo',400,'https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2302@1.0/BookkMyungjo-Lt.woff2'],
};

const WINDOW_FONT = 'https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@700&family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap';
const WINDOW_FONT_COPY = ['gowun-batang@5/700', ...[400, 500, 600, 700].map(w => 'ibm-plex-sans-kr@5/' + w)].map(x => `https://cdn.jsdelivr.net/npm/@fontsource/${x}.css`);
/** 설정 창의 글꼴. 창을 처음 열 때 받고, Google Fonts가 막히면 jsDelivr의 같은 글꼴을 받는다 */
export function loadWindowFonts() {
    if (!globalThis.document?.head || document.getElementById('gw-font-window')) return;
    const add = (href, id = '') => {
        const link = Object.assign(document.createElement('link'), { id, rel: 'stylesheet', href, crossOrigin: 'anonymous' });
        document.head.append(link);
        return link;
    };
    add(WINDOW_FONT, 'gw-font-window').onerror = () => WINDOW_FONT_COPY.forEach(x => add(x));
}

export function loadPanelStyle(theme) {
    if (!globalThis.document?.head) return;
    for (const key of ['pre', theme, ...(theme === 'line' ? ['book'] : [])]) {
        if (document.getElementById('gw-font-' + key)) continue;
        const link = document.createElement('link');
        link.id = 'gw-font-' + key;
        link.rel = 'stylesheet';
        link.href = css[key];
        link.crossOrigin = 'anonymous';
        link.onerror = () => link.remove();
        document.head.append(link);
    }
    if (faces[theme] && !document.getElementById('gw-face-' + theme)) {
        const [name,weight,url] = faces[theme];
        const style = document.createElement('style');
        style.id = 'gw-face-' + theme;
        style.textContent = `@font-face{font-family:'${name}';src:url('${url}') format('woff2');font-weight:${weight};font-display:swap}`;
        document.head.append(style);
    }
    // 채팅에는 도안 식별자와 남은 획수만 남겨 SVG가 필터링되어도 표시한다.
    if (document.getElementById('gw-seal-styles')) return;
    const rules = [`.gw-panel,.custom-gw-panel {
        --gw-cup:${ring('#897445','#0c1026','#ecd194')};
        --gw-blue:${ring('#71b2d3','#f8fcff')};
        --gw-gold-ring:${ring('#85775f','#181e3c')};
        --gw-black-cup:${ring('#94506f','#160e19','#ff709b')};
        --gw-black-ring:${ring('#94506f','#160e19')};
    }`];
    for (const id of [...canonIds, ...originals]) {
        for (let n = 0; n <= 3; n++) {
            const cls = 'gw-mark-' + id + '-' + n;
            const src = encodeURIComponent(sealSvg(id,n));
            rules.push(`.${cls},.custom-${cls}{--gw-mark:url("data:image/svg+xml,${src}")}`);
        }
    }
    const picture = (kind, folder, id, extra = '') => rules.push(`.gw-${kind}-${id},.custom-gw-${kind}-${id}{--gw-${kind}:url("${new URL(folder + '/' + id + '.webp', import.meta.url).href}")${extra}}`);
    for (const id of PORTRAITS) picture('face', 'portraits', id);
    for (const id of [...REGULAR, ...EXTRA, 'unknown']) picture('fig', 'classes', id);
    // 정사각형으로 자를 때 얼굴이 가운데에 오도록 배경 위치를 구한다.
    for (const [id, face] of Object.entries(CUTS)) {
        const x = Math.round(Math.min(100, Math.max(0, (face * 19 / 13 - 50) / (19 / 13 - 1))));
        picture('cut', 'cuts', id, `;--gw-cut-x:${x}%;--gw-cut-show:flex`);
    }
    const style = document.createElement('style');
    style.id = 'gw-seal-styles';
    style.textContent = rules.join('\n');
    document.head.append(style);
}

// 머리글과 영주에 공통으로 쓰는 관측환
const ring = (...colors) => `url("data:image/svg+xml,${encodeURIComponent(ringSvg(...colors))}")`;
export function ringSvg(color, paper, cup = '') {
    const ticks = Array.from({length:48}, (_, i) =>
        `<path transform="rotate(${i * 7.5})" d="M0 -38V-${i%4 ? 36 : 32}"/>`).join('');
    const stars = Array.from({length:7}, (_, i) =>
        `<g transform="rotate(${i*360/7})"><circle cy="-29" r="1.6"/><path d="M0 -29L28.27 6.45"/></g>`).join('');
    const icon = cup ? `<path fill="${cup}" d="M-12 -11H12L8 0 1 5V10L9 13H-9L-1 10V5L-8 0Z"/><path stroke="${cup}" d="M-9 -8H-16Q-15 1 -6 1 M9 -8H16Q15 1 6 1"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -40 80 80" stroke="${color}" fill="none" stroke-width=".8"><circle r="39"/><circle r="35"/><circle r="29"/>${ticks}${stars}<circle r="${cup?22:27}" fill="${paper}"/>${icon}</svg>`;
}

// 번역 과정에서 태그가 바뀌어도 같은 메시지의 원문에 렌더링된 판정만 표시한다.
// 원문과 번역문 저장 데이터는 건드리지 않는다.
const panelSelector = ':is(.gw-panel,.custom-gw-panel)';
export function syncTranslatedPanel(message) {
    const original = message.querySelector('.mes_text > ' + panelSelector);
    const translated = message.querySelector('.ttk-tr-text');
    if (!original || !translated || translated.closest('[mesid]') !== message) return;
    const target = translated.querySelector(panelSelector);
    if (!target || target.isEqualNode(original)) return;
    target.replaceWith(original.cloneNode(true));
}

export function watchTranslatedPanels(isActive) {
    const chat = globalThis.document?.getElementById?.('chat');
    if (!chat || typeof MutationObserver === 'undefined') return;
    const refresh = () => {
        if (!isActive()) return;
        for (const message of chat.querySelectorAll('[mesid]')) syncTranslatedPanel(message);
    };
    const observer = new MutationObserver(records => {
        if (!isActive()) return;
        const changed = new Set();
        for (const record of records) {
            for (const node of record.addedNodes) {
                if (node.nodeType !== 1) continue;
                if (!node.matches(panelSelector) && !node.querySelector(panelSelector)) continue;
                const message = node.closest('[mesid]');
                if (message) changed.add(message);
                else for (const child of node.querySelectorAll('[mesid]')) changed.add(child);
            }
        }
        for (const message of changed) syncTranslatedPanel(message);
    });
    observer.observe(chat, {childList:true, subtree:true});
    refresh();
}
