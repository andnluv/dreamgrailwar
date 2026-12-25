// 설정 창. 요술봉 메뉴와 확장 메뉴의 버튼으로 열며, 실리태번 화면 위에 뜬다.
// 창은 처음에 한 번만 만들고 여닫을 때는 보이기만 바꾼다. 적던 내용이 닫아도 남고, id로 칸을 찾는 코드가 창이 닫혀 있어도 동작한다.
const WIN = 'gw_window';
const MENU = 'gw_wand_item';

/**
 * tabs: [{ id, label, icon, hint, body, foot? }]. foot은 스크롤과 관계없이 창 아래에 남는다. top은 탭 목록 아래에 늘 보인다.
 * PC에서는 탭이 왼쪽 목록이 되고, 휴대폰에서는 위쪽 탭이 된다.
 */
export function windowHtml(tabs, top = '') {
    return `
<div id="${WIN}" class="gw-win" hidden>
  <div class="gw-win-card" role="dialog" aria-modal="true" aria-labelledby="gw_win_title" tabindex="-1">
    <div class="gw-win-rail">
      <div class="gw-win-head"><i class="fa-solid fa-trophy" aria-hidden="true"></i><div><b id="gw_win_title">꿈의 성배전쟁</b><small>DREAM GRAIL WAR <span class="gw-version"></span></small></div></div>
      <div class="gw-win-tabs" role="tablist">${tabs.map(t => `<button id="gw_tab_${t.id}" type="button" role="tab" data-tab="${t.id}" aria-controls="gw_pane_${t.id}"><i class="fa-solid ${t.icon}" aria-hidden="true"></i>${t.label}</button>`).join('')}</div>${top}
    </div>
    <div class="gw-win-main">
      ${tabs.map(t => `<div class="gw-win-top" data-pane="${t.id}"><b>${t.label}</b><small>${t.hint}</small></div>`).join('')}
      <div class="gw-win-body">${tabs.map(t => `<div id="gw_pane_${t.id}" class="gw-box gw-win-pane" role="tabpanel" aria-labelledby="gw_tab_${t.id}" data-pane="${t.id}">${t.body}</div>`).join('')}</div>
      ${tabs.filter(t => t.foot).map(t => `<div class="gw-win-foot" data-pane="${t.id}">${t.foot}</div>`).join('')}
    </div>
    <button id="gw_win_close" type="button" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>
  </div>
</div>`;
}

// ---------- 창 안의 칸 ----------
/** 제목 있는 묶음. 관련 있는 줄을 카드 하나에 모은다 */
export const group = (title, hint, body, attr = '') => `<section class="gw-sec"${attr}><div class="gw-sec-head"><h3>${title}</h3>${hint ? `<small>${hint}</small>` : ''}</div><div class="gw-sec-card">${body}</div></section>`;
/** 카드 안의 한 줄. 왼쪽에 이름과 설명, 오른쪽에 칸을 둔다. wide면 칸이 다음 줄에서 폭을 모두 쓴다 */
export const row = ({ id = '', label, note = '', noteId = '', body, attr = '', wide = false }) => `<div class="gw-opt${wide ? ' gw-opt-wide' : ''}"${attr}><div class="gw-opt-name">${id ? `<label for="${id}">${label}</label>` : `<b>${label}</b>`}${note || noteId ? `<small${noteId ? ` id="${noteId}"` : ''}>${note}</small>` : ''}</div><div class="gw-opt-body">${body}</div></div>`;
/** 켜고 끄는 줄. 줄 전체를 눌러도 바뀐다 */
export const toggle = (id, label, note, attr = '') => `<label class="gw-opt gw-opt-switch"${attr}><span class="gw-opt-name"><b>${label}</b><small>${note}</small></span><input id="${id}" type="checkbox" role="switch"></label>`;

/** 창을 여닫는 동작을 붙인다. onOpen은 보이기 직전에 부르며, 탭 이름을 돌려주면 그 탭으로 연다 */
export function bindWindow({ onOpen } = {}) {
    const root = globalThis.document?.getElementById?.(WIN);
    if (!root) return { open() {}, close() {}, show() {} };
    const card = root.querySelector('.gw-win-card'), body = root.querySelector('.gw-win-body'), tabs = [...root.querySelectorAll('[data-tab]')];
    const view = globalThis.visualViewport, tops = {};
    let tab = tabs[0].dataset.tab, opener = null, pressed = false;

    const show = id => {
        tops[tab] = body.scrollTop;
        tab = id;
        for (const b of tabs) { const on = b.dataset.tab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
        for (const p of root.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== id;
        body.scrollTop = tops[id] ?? 0;
    };
    // 휴대폰에서 주소창과 키보드를 뺀, 실제로 보이는 영역에 맞춘다.
    const fit = () => {
        root.style.setProperty('--gw-vt', Math.round(view?.offsetTop ?? 0) + 'px');
        root.style.setProperty('--gw-vh', Math.round(view?.height ?? innerHeight) + 'px');
    };
    const onKey = e => {
        // 실리태번 팝업이 위에 떠 있거나 한글을 조합하는 중이면 그쪽이 먼저다.
        if (e.isComposing || document.querySelector('dialog[open]')) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
        if (e.key !== 'Tab') return;
        const items = [...card.querySelectorAll('button,input,select,textarea,summary')].filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length);
        const first = items[0], last = items.at(-1), at = document.activeElement;
        const to = !card.contains(at) ? first : e.shiftKey && (at === first || at === card) ? last : !e.shiftKey && at === last ? first : null;
        if (to) { e.preventDefault(); to.focus(); }
    };
    function open() {
        if (!root.hidden) return;
        const want = onOpen?.();
        opener = document.activeElement;
        fit();
        root.hidden = false;
        show(want ?? tab);
        document.addEventListener('keydown', onKey, true);
        for (const t of ['resize', 'scroll']) view?.addEventListener(t, fit);
        card.focus({ preventScroll: true });
    }
    function close() {
        if (root.hidden) return;
        tops[tab] = body.scrollTop;
        root.hidden = true;
        document.removeEventListener('keydown', onKey, true);
        for (const t of ['resize', 'scroll']) view?.removeEventListener(t, fit);
        if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    }

    tabs.forEach((b, i) => {
        b.addEventListener('click', () => show(b.dataset.tab));
        b.addEventListener('keydown', e => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            const to = tabs[(i + step + tabs.length) % tabs.length];
            show(to.dataset.tab); to.focus();
        });
    });
    root.querySelector('#gw_win_close').addEventListener('click', close);
    // 칸에서 글을 끌어 고르다가 창 밖에서 떼면 닫히지 않게, 누를 때와 뗄 때가 모두 바깥이어야 닫는다.
    root.addEventListener('pointerdown', e => { pressed = e.target === root; });
    root.addEventListener('click', e => { if (pressed && e.target === root) close(); });
    show(tab);
    addMenuItem(open);
    return { open, close, show };
}

/** 요술봉 메뉴는 실리태번이 나중에 만들 수 있어 잠시 기다린다 */
function addMenuItem(open, tries = 0) {
    if (document.getElementById(MENU)) return;
    const menu = document.getElementById('extensionsMenu');
    if (!menu) { if (tries < 40) setTimeout(() => addMenuItem(open, tries + 1), 500); return; }
    const box = document.createElement('div');
    box.className = 'extension_container interactable';
    box.innerHTML = `<div id="${MENU}" class="list-group-item flex-container flexGap5 interactable" tabindex="0"><div class="fa-solid fa-trophy extensionsMenuExtensionButton"></div><span>꿈의 성배전쟁</span></div>`;
    const item = box.firstElementChild;
    item.addEventListener('click', open);
    item.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.click(); } });
    menu.append(box);
}
