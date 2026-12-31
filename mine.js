// 상태창에 나오는 플레이어 본인의 그림. 실리태번 페르소나 그림을 쓰고, 페르소나마다 다른 그림을 고를 수 있다.
// 채팅에는 자리만 남기고 주소는 여기서 넣는다. 쓸 그림이 없으면 style.css가 자리를 감춘다.

const SIZE = 384;                     // 다른 캐릭터 그림과 같은 크기
const FOLDER = 'grailwar';            // 고른 그림을 두는 실리태번 사용자 이미지 폴더
const SAVED = /^\/?user\/images\/grailwar\/[^/\\]+$/;
const BLANKS = ['img/user-default.png', 'img/ai4.png']; // 그림을 넣지 않은 페르소나에 실리태번이 붙이는 그림

const ctx = () => SillyTavern.getContext();
let conf = null;      // { settings, save }
let switched = false; // 이 채팅을 연 뒤에 페르소나를 바꾸거나 입력했는가
let shown = null;     // 지금 상태창에 나오는 그림의 주소
let turn = 0;

/** 실리태번 내부 모듈은 버전마다 위치가 달라 있는 것만 읽는다 */
let modules = null;
export async function currentAvatar() {
    modules ??= Promise.all(['../../../personas.js', '../../../../script.js'].map(x => import(x).catch(() => null)));
    return (await modules).find(m => m?.user_avatar)?.user_avatar ?? null;
}
/** 메시지에 남은 페르소나 그림 주소 → 파일 이름 */
export function avatarOf(src) {
    const s = String(src ?? ''), m = s.match(/[?&]type=persona&file=([^&]+)/) ?? s.match(/User(?: |%20)Avatars\/([^?]+)/);
    try { return m ? decodeURIComponent(m[1]) : null; } catch { return null; }
}
/** 이 채팅의 내 페르소나. 예전 채팅을 다른 페르소나로 열어도 마지막으로 입력한 사람의 그림을 쓴다 */
async function myAvatar() {
    const last = switched ? null : ctx().chat?.findLast?.(m => m.is_user);
    return avatarOf(last?.force_avatar) ?? await currentAvatar();
}

const absolute = path => new URL(path, document.baseURI).href;
const load = src => new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error('그림을 열 수 없습니다.'));
    img.src = src;
});
function pixels(img, w, h) {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
}
/** 그림을 넣지 않은 페르소나인가 */
async function isBlank(img) {
    const a = pixels(img, 16, 24);
    for (const src of BLANKS) {
        const b = await load(absolute(src)).then(x => pixels(x, 16, 24), () => null);
        if (b && a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length < 3) return true;
    }
    return false;
}

/** 쓸 그림을 찾는다. 직접 고른 그림이 지워졌으면 페르소나 그림으로 돌아간다 */
async function find() {
    const avatar = await myAvatar();
    if (!avatar) return { avatar };
    const own = conf.settings().playerPictures?.[avatar];
    if (own) try { const url = absolute(own); await load(url); return { avatar, url, own: true }; } catch { /* 페르소나 그림을 쓴다 */ }
    try {
        const url = absolute('User%20Avatars/' + encodeURIComponent(avatar));
        return await isBlank(await load(url)) ? { avatar } : { avatar, url };
    } catch { return { avatar }; }
}

/** 상태창에 나오는 내 그림의 주소. 없으면 null */
export const myPicture = () => shown;

export async function refreshMine() {
    if (!globalThis.document?.head) return;
    const mine = ++turn, r = await find();
    if (mine !== turn) return; // 그사이 채팅이나 페르소나가 바뀌었다
    shown = r.url ?? null;
    let style = document.getElementById('gw-my-face');
    if (!style) document.head.append(style = Object.assign(document.createElement('style'), { id: 'gw-my-face' }));
    // 페르소나 그림은 세로가 길고 얼굴이 위쪽에 있다.
    style.textContent = shown ? `.gw-face-me,.custom-gw-face-me{--gw-face:url(${JSON.stringify(shown)});--gw-face-at:50% 10%}` : '';
    document.documentElement.toggleAttribute('data-gw-me', !!shown);
    $('#gw_me_pic').css('background-image', shown ? `url(${JSON.stringify(shown)})` : '').toggle(!!shown);
    $('#gw_me_note').text(r.own ? '직접 고른 그림을 쓰고 있습니다.' : shown ? '실리태번 페르소나 그림을 쓰고 있습니다.' :
        '페르소나에 그림이 없습니다. 페르소나 관리에서 넣거나 여기서 고르세요.');
    $('#gw_me_crop').toggle(!!shown && !r.own);
    $('#gw_me_reset').toggle(!!r.own);
}

// ---------- 직접 고르기 ----------
/** 설정 창의 '상태창의 내 그림' 구역에 들어간다 */
export const MINE_HTML = `
    <div class="gw-opt gw-opt-wide"><div class="gw-row"><i id="gw_me_pic"></i><small id="gw_me_note" aria-live="polite"></small></div>
    <div class="gw-row"><input id="gw_me_pick" class="menu_button" type="button" value="다른 그림 고르기"><input id="gw_me_crop" class="menu_button" type="button" value="얼굴 부분만 쓰기"><input id="gw_me_reset" class="menu_button" type="button" value="페르소나 그림으로 되돌리기"><input id="gw_me_file" type="file" accept="image/*" hidden></div></div>`;

async function request(path, body) {
    const r = await fetch(path, { method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify(body) });
    if (!r.ok) throw new Error('실리태번이 그림을 저장하지 못했습니다.');
    return r;
}
/** 설정에는 경로만 둔다. 전에 고른 그림 파일은 다른 페르소나가 쓰지 않으면 지운다 */
function remember(avatar, path) {
    const s = conf.settings(), old = s.playerPictures?.[avatar], next = { ...s.playerPictures };
    if (path) next[avatar] = path; else delete next[avatar];
    s.playerPictures = next;
    conf.save();
    if (old && old !== path && SAVED.test(old) && !Object.values(next).includes(old)) request('/api/images/delete', { path: old }).catch(() => {});
}
/** 정사각형으로 자를 곳을 고르게 한 뒤 작은 그림으로 줄여 저장한다 */
async function use(src) {
    const c = ctx(), avatar = await myAvatar();
    if (!avatar) throw new Error('지금 쓰는 페르소나를 찾지 못했습니다.');
    await load(src);
    const cut = await c.callGenericPopup('상태창에 보일 부분을 고르세요.', c.POPUP_TYPE.CROP, '', { cropImage: src, cropAspect: 1, okButton: '이 부분 쓰기', cancelButton: '취소' });
    if (!cut) return;
    const img = await load(String(cut)), canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    canvas.getContext('2d').drawImage(img, 0, 0, SIZE, SIZE);
    // WebP로 저장하지 못하는 브라우저는 PNG를 돌려주므로 JPEG로 바꾼다.
    let data = canvas.toDataURL('image/webp', .9);
    if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', .9);
    const r = await request('/api/images/upload', { image: data.split(',')[1], format: data.startsWith('data:image/webp') ? 'webp' : 'jpg', ch_name: FOLDER, filename: 'me-' + Date.now() });
    remember(avatar, (await r.json()).path);
    await refreshMine();
    toastr.success('상태창의 내 그림을 바꿨습니다.');
}
const guard = fn => async e => { try { await fn(e); } catch (err) { toastr.warning(err.message); } };

export function startMine(o) {
    conf = o;
    $('#gw_me_pick').on('click', () => $('#gw_me_file').trigger('click'));
    $('#gw_me_file').on('change', guard(async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        const src = URL.createObjectURL(file);
        try { await use(src); } finally { URL.revokeObjectURL(src); e.target.value = ''; }
    }));
    $('#gw_me_crop').on('click', guard(() => shown && use(shown)));
    $('#gw_me_reset').on('click', guard(async () => { remember(await myAvatar(), null); await refreshMine(); }));
    const { eventSource, eventTypes: t } = ctx();
    const on = (names, now) => names.forEach(n => t[n] && eventSource.on(t[n], () => { switched = now ?? switched; refreshMine(); }));
    on(['CHAT_CHANGED'], false);
    on(['PERSONA_CHANGED', 'MESSAGE_SENT'], true);
    on(['PERSONA_UPDATED']);
    return refreshMine();
}
