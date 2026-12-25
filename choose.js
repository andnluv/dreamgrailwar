// 상태창의 선택지를 눌러서 고른다. 한 번 누르면 번호가 입력칸에 들어가고, 같은 선택지를 한 번 더 누르면 보낸다.
// 스크롤하다 잘못 눌러 시간이 흐르지 않게 두 번에 나눈다. 번호를 직접 적어 보내는 방식은 그대로다.
const ROW = ':is(.gw-choice,.custom-gw-choice)';
const PICKED = 'gw-picked';
let put = ''; // 입력칸 앞에 넣어 둔 번호. 다른 선택지를 누르면 이것만 바꾸고 적던 글은 남긴다

const input = () => document.getElementById('send_textarea');
/** 넣어 둔 번호가 입력칸 앞에 그대로 있는가. 뒤에 숫자를 붙여 다른 번호가 되었으면 아니다 */
const kept = () => put && input().value.startsWith(put) && !(/\d$/.test(put) && /^\d/.test(input().value.slice(put.length)));
const clear = () => document.querySelectorAll('.' + PICKED).forEach(x => x.classList.remove(PICKED));

/** 입력칸의 글을 바꾼다. 실리태번이 칸의 높이와 초안을 맞추도록 알린다 */
export function fillInput(text, focus = false) {
    const box = input();
    if (!box) return;
    box.value = text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    if (focus) { box.focus(); box.setSelectionRange(text.length, text.length); }
}

/** getMenu: 지금 고를 수 있는 행동 목록을 돌려준다. 고를 때가 아니면 null */
export function watchChoices(getMenu) {
    const chat = globalThis.document?.getElementById?.('chat');
    if (!chat?.addEventListener) return;
    chat.addEventListener('click', e => {
        const row = e.target.closest?.(ROW);
        // 다른 확장이 메시지를 지우면 last_mes 표시가 없을 수 있어 순서로 본다.
        if (!row || row.closest('.mes') !== [...chat.querySelectorAll('.mes')].at(-1)) return;
        const id = Number(row.querySelector(':is(.gw-number,.custom-gw-number)')?.textContent);
        const pick = getMenu()?.find(m => m.id === id), box = input();
        if (!pick || !box) return;
        e.stopPropagation(); // 실리태번의 '눌러서 편집' 설정이 메시지 편집을 열지 않게 한다
        if (pick.disabled) return void toastr.info('지금은 고를 수 없는 행동입니다.');
        if (row.classList.contains(PICKED) && kept()) {
            clear();
            if (box.value === put) box.value = String(id);
            put = '';
            return document.getElementById('send_but')?.click();
        }
        const own = kept() ? box.value.slice(put.length) : box.value;
        clear();
        if (pick.type === 'free') { put = id + ' '; return fillInput(put + own.trimStart(), true); }
        row.classList.add(PICKED);
        put = id + '. '; // 바로 이어 적은 대사가 번호와 붙지 않게 한다
        fillInput(put + own.trimStart());
    });
    // 번호를 지우거나 고쳐 적으면 표시를 거둔다.
    input()?.addEventListener('input', () => { if (put && !kept()) { put = ''; clear(); } });
}
