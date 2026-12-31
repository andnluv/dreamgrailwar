// 꿈의 성배전쟁 — 설정과 실리태번 연결 (SillyTavern third-party extension)
// 풀 데이터는 이 확장이 소유한다. 로어북에는 이번 전쟁 참가자만 프롬프트로 주입한다.
import { buildPack, candidates, classCounts, fetchDetail, poolFailure, REGULAR, OUTSIDER } from './pool.js';
import { buildPrompt, className, dname, PRESETS } from './roster.js';
import { MASTERS, MASTER_POLICIES } from './masters.js';
import { SERVANT_KO_SUPP, SERVANT_KO_EST } from './names_ko.js';
import { validateServantPersona, uniqueWeaknesses, nameOf, ko as clsKo } from './engine.js';
import { WAR_TYPES, isOutsider } from './special.js';
import { KEYWORDS, prepare, prepareWarnings, resummon, start, servantPool } from './summon.js';
import { parseChoice, processInput, undoTurn, upgrade } from './loop.js';
import { buildPanel, epiloguePrompt, stripNotes, GW_OPEN, PANEL_RE, SCENES_RE } from './panel.js';
import { CLASS_HELP, MAX_SKILLS, STATS, STORY, draftPersona, personaSource, MODES, modeHelp, modeName, friendlyError, putSummary, recommendedStats, storyOf } from './persona.js';

import { bindEmblems, loadPanelStyle, loadWindowFonts, watchTranslatedPanels } from './display.js';
import { MINE_HTML, currentAvatar, myPicture, startMine } from './mine.js';
import { openRecap, watchRecapButton } from './recap-card.js';
import { bindWindow, group, row, toggle, windowHtml } from './window.js';
import { modelName, diagnostic } from './draft-response.js';
import { campDetails } from './camp-details.js';
import { partnerEditor } from './partner-ui.js';
import { displayPicture } from './bot-source.js';
import { fillInput, watchChoices } from './choose.js';

const MODULE = 'grailwar';
const API = 'https://api.atlasacademy.io';
const LS_PACK = 'grailwar_pool_pack_v1';
const PROMPT_KEY = 'grailwar_roster';
const RESULT_KEY = 'grailwar_result';

const DEFAULTS = { panelTheme:'line', useAI:true, method:'none', summonClass:'saber', catalyst:'', eventServants: false, size: 7, mode: 'random', preset: 'fuyuki5', extraClasses: false, masterPolicy: 'random', playerRole: 'none', persona: null, classTendency: true, warType: 'standard', irregularSelf: true, summonExtra: 'avenger' };

const ctx = () => SillyTavern.getContext();
const settings = () => {
    const s = ctx().extensionSettings;
    if (!s[MODULE]) s[MODULE] = {};
    // 같은 객체를 계속 돌려준다 (매번 새 객체를 만들면 UI 핸들러가 바꾼 값이 사라진다)
    for (const k of Object.keys(DEFAULTS)) if (!(k in s[MODULE])) s[MODULE][k] = DEFAULTS[k];
    return s[MODULE];
};
const save = () => ctx().saveSettingsDebounced();

/** 이 봇 카드에서만 활성: 카드 extensions.grailwar === true 이거나 이름에 '성배전쟁'/'Grail War' 포함 */
function isActiveCard() {
    const c = ctx();
    const ch = c.characters?.[c.characterId];
    if (!ch) return false;
    return ch.data?.extensions?.grailwar === true || /성배전쟁|grail\s*war/i.test(ch.name || '');
}

// ---------- 풀 저장소 ----------
let pack = null, editor = null;
function loadPack() {
    try { pack = JSON.parse(localStorage.getItem(LS_PACK) || 'null'); } catch { pack = null; }
    return pack;
}
function savePack(p) {
    localStorage.setItem(LS_PACK, JSON.stringify(p));
    pack = p;
}
const byNo = () => new Map((getState()?.entries || pack?.servants || []).map(s => [s.no, s]));

async function fetchJson(path) {
    const r = await fetch(API + path);
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    return r.json();
}

/** FGO(JP) 최신 서번트 풀로 갱신. 게임 데이터 해시가 같으면 force 없이는 건너뜀 */
async function updatePool({ force = false } = {}) {
    const info = (await fetchJson('/info')).JP;
    if (!force && pack?.meta?.hash === info.hash) {
        return { updated: false, reason: '이미 최신 (hash 동일)' };
    }
    const list = await fetchJson('/export/JP/nice_servant_lang_en.json');
    // 한글명: FGO 한국 서버 데이터(공식 번역). 실패해도 보충 사전만으로 진행
    const byId = {};
    try { (await fetchJson('/export/KR/basic_servant.json')).forEach(s => { if (s.name) byId[s.id] = s.name; }); } catch { /* 보충 사전 사용 */ }
    savePack(buildPack(list, info, { byId, supp: SERVANT_KO_SUPP, est: SERVANT_KO_EST }));
    return { updated: true };
}

/** 로스터에 뽑힌 서번트의 상세(패러미터·스킬 등)를 조회해 풀에 캐시한다 (이미 있으면 건너뜀). 실패해도 진행한다. */
async function ensureDetail(roster, source) {
    const failed = [];
    await Promise.all(roster.map(async entry => {
        if (entry.detail) return;
        try { const d = await fetchDetail(API, entry.id); entry.stats = d.stats; entry.detail = d; } catch (e) { failed.push(entry.name); }
    }));
    if (source === pack) {
        try { savePack(pack); } catch { toastr.warning('브라우저 저장 공간이 부족해 이번 전쟁에만 상세 정보를 적용합니다.'); }
    }
    return failed;
}

// ---------- 상태 (채팅 메타데이터) ----------
function getState() { return ctx().chatMetadata?.[MODULE] ?? null; }
function attachEmblems(st) {
    const key = 'profile:' + (ctx().userAvatar || st.persona?.name || ctx().name1 || 'default');
    if (bindEmblems(st, settings(), key)) save();
}
async function setState(st) {
    ctx().chatMetadata[MODULE] = st;
    await ctx().saveMetadata();
    syncPrompt();
}

/** 저장한 번호의 내 입력을 찾는다. 앞의 메시지를 지워 번호가 밀렸으면 같은 문장을 위로 거슬러 찾고, 없으면 -1 */
function findInput(id, text) {
    const { chat } = ctx();
    // 번역 기능은 보낸 뒤에 본문을 번역문으로 바꾸고 원문을 extra에 남긴다.
    const same = m => [m.mes, m.extra?.display_text, m.extra?.ttk_input?.original].includes(text);
    for (let i = Math.min(id ?? -1, chat.length - 1); i >= 0; i--) if (chat[i].is_user && (text == null || same(chat[i]))) return i;
    return -1;
}
/** 엔딩을 서술한 뒤에 플레이어가 대화를 이어 갔는가. until까지의 메시지만 본다 */
function afterEnding(st, until = Infinity) {
    if (!st?.war?.ended || st.sentId == null) return false;
    const at = findInput(st.sentId, st.sentText);
    return ctx().chat.slice((at < 0 ? st.sentId : at) + 2, until).some(m => m.is_user);
}

function syncPrompt() {
    const c = ctx();
    const active = isActiveCard();
    if (active) loadPanelStyle(settings().panelTheme);
    if (active && (pack || getState()?.entries)) upgrade(getState(), byNo());
    displayPicture(active ? getState()?.bot : null);
    const text = active ? buildPrompt(getState(), byNo()) : '';
    // position 1 = IN_CHAT, depth 2
    c.setExtensionPrompt(PROMPT_KEY, text, 1, 2, false, 0);
    const st = getState();
    const result = afterEnding(st) ? epiloguePrompt(st) : st?.resultPrompt;
    c.setExtensionPrompt(RESULT_KEY, active && result ? result : '', 1, 0, false, 0);
}

// ---------- UI ----------
const esc = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

let poolJob = null; // 풀 받기의 상태: { busy } 또는 실패한 까닭 { why, todo }
function renderStatus() {
    const el = $('#gw_status'), failed = !!poolJob?.why;
    $('#gw_btn_update, #gw_btn_force, #gw_btn_retry').prop('disabled', !!poolJob?.busy);
    $('#gw_btn_update').val(poolJob?.busy ? '받는 중…' : 'FGO 최신 풀 받기');
    $('#gw_pool_fail').toggle(failed);
    $('#gw_pool_why').text(failed ? poolJob.why : '');
    $('#gw_pool_todo').text(failed ? poolJob.todo + (pack ? ' 전에 받은 풀은 그대로여서 전쟁은 시작할 수 있습니다.' : '') : '');
    renderSteps();
    if (!pack) { el.html(failed ? '' : `<span class="gw-warn">${poolJob?.busy ? '풀을 받고 있습니다. 데이터가 커서 휴대폰에서는 시간이 걸릴 수 있습니다.' : '풀이 비어 있습니다. [FGO 최신 풀 받기]를 눌러주세요.'}</span>`); return; }
    const m = pack.meta;
    const usable = candidates(pack.servants, settings()), cc = classCounts(usable);
    el.html(
        `출처 ${esc(m.source)} (${esc(m.region)}) · 스냅샷 ${esc(m.snapshotDate)} · hash ${esc(m.hash)}<br>` +
        `받은 서번트 ${m.count}기 / 정규 클래스 후보 ${usable.filter(s => s.regular).length}기 / 한글명 ${m.koCount ?? 0}기<br>` +
        REGULAR.map(c => `${className(c)} ${cc[c] ?? 0}`).join(' · '),
    );
}

let syncRecapButton = () => {}; // 엔딩 메시지 아래의 결산 버튼
const ROLE_KO = { master: '마스터', servant: '서번트', supervisor: '감독관' };
/** 저장해 둔 페르소나 가운데 이 역할의 것 */
const savedPersona = role => settings().personas?.[role] ?? null;
/** 새 전쟁을 시작하는 순서. 전쟁이 진행 중인 채팅에서는 숨긴다 */
function renderSteps() {
    const st = isActiveCard() ? getState() : null, role = ROLE_KO[settings().playerRole] ? settings().playerRole : null;
    const mine = savedPersona(role)?.name, done = [!!pack, !!role, false], now = done.indexOf(false);
    $('#gw_steps').toggle(!st);
    ['pool', 'role', 'war'].forEach((id, i) => $('#gw_step_' + id).toggleClass('gw-step-ok', done[i]).toggleClass('gw-step-now', i === now));
    $('#gw_step_pool small').text(pack ? '받음' : poolJob?.busy ? '받는 중' : '아직 안 받음');
    $('#gw_step_role small').text(!role ? '역할 고르기' : ROLE_KO[role] + (role === 'supervisor' ? '' : mine ? ' · ' + mine : ' · 페르소나 없음'));
    $('#gw_step_war small').text(now === 2 ? '아래 버튼 누르기' : '앞 단계 먼저');
}

function renderRoster() {
    const st = isActiveCard() ? getState() : null;
    renderSteps();
    const el = $('#gw_roster');
    $('#gw_camp').html(campDetails(st));
    $('#gw_war_btns').toggle(!!st);
    $('#gw_btn_recap').toggle(!!st?.war?.ended);
    syncRecapButton();
    if (st?.setup) {
        const bot = st.setup.bot;
        el.text((bot ? '계약 예정 · ' + bot.profile.name + ' (' + (bot.keep ? '기존 관계' : '초면') + ') · ' : '') + '첫 입력으로 소환을 시작하세요.');
        return;
    }
    if (!st?.camps?.length) { el.html('<i>아직 로스터(참가자 명단)가 없습니다.</i>'); return; }
    const map = byNo();
    const rows = [...st.camps, ...(st.ruler ? [st.ruler] : [])].map(c => {
        const s = map.get(c.servantNo);
        const m = c.master;
        const own = c.id === st.player.campId;
        const mt = c === st.ruler ? '없음(중립)' : !own && !c.masterKnown ? '미상' : m?.kind === 'player' ? '플레이어' : m?.kind === 'bot' ? m.name + ' (파트너)' : m?.kind === 'canon' ? `${m.name}${m.est ? '*' : ''} (원작)` : (m?.name ? `${m.name} (NPC)` : '-');
        const sv = c.servantPlayer ? '플레이어' : own || c.trueNameLevel >= 3 ? dname(s) : '미상';
        return `<tr><td>${esc(own ? className(c.cls) : nameOf(c))}</td><td>${esc(sv)}</td><td>${esc(mt)}</td><td>${own ? '-' : c.trueNameLevel + '/3'}</td><td>${c.dormant ? '미현계' : c.alive ? '생존' : '탈락'}</td></tr>`;
    }).join('');
    el.html(`<table class="gw-roster"><tr><th>클래스</th><th>서번트</th><th>마스터</th><th>정보</th><th>상태</th></tr>${rows}</table><small>정보는 상대를 알아낸 정도입니다. 0은 모름, 1은 성향, 2는 보구, 3은 진명까지 안다는 뜻입니다. * 표시는 추정한 한글 이름입니다.</small>`);
}

function renderSelects() {
    if (!pack) return;
    const conf = settings();
    const list = servantPool(pack.servants, { ...conf, method:'none' });
    $('#gw_catalyst').html('<option value="">촉매 대상 선택</option>' + list.map(e =>
        `<option value="${e.no}">${className(e.cls)} · ${esc(dname(e))}</option>`).join('')).val(list.some(e => String(e.no) === String(conf.catalyst)) ? conf.catalyst : '');
    for (const cls of REGULAR) {
        const sel = $(`#gw_pick_${cls}`);
        const cur = sel.val();
        const opts = candidates(pack.servants, conf)
            .filter(s => s.cls === cls)
            .map(s => `<option value="${s.no}">${esc(dname(s))} (★${s.rarity})</option>`).join('');
        sel.html('<option value="">(랜덤)</option>' + opts).val(cur);
        if (sel.val() == null) sel.val('');
    }
}

const TYPE_NOTE = {
    standard: '일곱 기 일곱 조가 겨루는 기본 구성입니다.',
    irregular: '정규 일곱 조가 겨루는 도중에 이레귤러 한 조가 나타납니다.',
    outsider: '정규 일곱 조 사이에 내가 여덟 번째로 끼어듭니다. 마스터는 엑스트라 클래스와 계약하고, 서번트는 정규 클래스로도 참전할 수 있습니다. 참가자를 직접 쓰러뜨려야 성배가 인정하며, 교회는 보호해 주지 않습니다.',
    ruler: '일곱 조가 겨루고 중립 룰러가 심판을 봅니다. 은닉 위반이 쌓이면 경고, 공격 금지, 토벌 선언으로 제재합니다.',
};
const METHOD_NOTE = {
    bot:'실리태번에 등록된 한 명을 이 전쟁의 파트너로 지정합니다.',
    none: '성향과 기질이 나와 비슷한 서번트가 올 확률이 높습니다. 누가 올지는 정할 수 없습니다.',
    class: '클래스만 정하고, 그 안에서 나와 어울리는 서번트가 옵니다.',
    catalyst: '촉매는 부르고 싶은 영웅과 인연이 있는 물건입니다. 고른 서번트가 반드시 옵니다.',
};
const POLICY_NOTE = {
    random: '다른 진영은 원작 마스터가 짝과 상관없이 서번트와 계약합니다. 후유키 4차와 5차 구성은 원작대로 계약합니다.',
    canon: '원작 마스터는 원작에서 계약한 서번트만 맡습니다. 짝이 없는 서번트는 NPC 마스터와 계약합니다.',
    'npc-only': '모든 마스터를 NPC로 만듭니다.',
};
function togglePickRows() {
    const s = settings(), outsider = isOutsider(s), standard = s.warType === 'standard';
    $('#gw_summon').toggle(s.playerRole === 'master');
    editor?.sync();
    const method = $('#gw_method').val();
    $('#gw_method_note').text(METHOD_NOTE[method]);
    $('#gw_catalyst').toggle(method === 'catalyst');
    $('#gw_summon_cls').toggle(method === 'class' && !outsider);
    $('#gw_summon_extra').toggle(method === 'class' && outsider);
    $('#gw_outsider_row').toggle(s.warType === 'irregular' && ['master', 'servant'].includes(s.playerRole));
    $('#gw_size_row').toggle(standard);
    $('#gw_extra_row').toggle(standard);
    $('#gw_wtype_note').text(TYPE_NOTE[outsider ? 'outsider' : s.warType]);
    $('#gw_mpolicy_note').text(POLICY_NOTE[s.masterPolicy]);
    $('#gw_picks').toggle(settings().mode === 'select');
    $('#gw_manual_row').toggle(settings().mode !== 'fixed');
}

const sameChat = (c, state) => {
    const now = ctx();
    return now.chat === c.chat && now.characterId === c.characterId && now.chatId === c.chatId &&
        isActiveCard() && getState() === state;
};
// 실리태번은 채팅을 옮겨도 같은 메시지 배열을 다시 쓰므로 카드와 채팅 이름으로 구분한다.
const busy = new Set();
const chatKey = c => [c.groupId, c.characters?.[c.characterId]?.avatar ?? c.characterId, c.chatId].join('|');
const WAIT = '앞의 요청을 처리하고 있습니다. 끝난 뒤 다시 시도해 주세요.';
async function onGenerate() {
    if (!pack) { win?.show('base'); return toastr.warning('먼저 풀을 받아주세요.'); }
    if (!isActiveCard()) return toastr.warning('꿈의 성배전쟁 카드에서만 시작할 수 있습니다.');
    const c = ctx(), previous = getState(), key = chatKey(c);
    if (busy.has(key)) return toastr.info(WAIT);
    if (!c.chat.length || c.chat.at(-1)?.is_user) return toastr.warning('첫 인사가 표시된 채팅에서 시작하세요.');
    if (previous && !confirm('현재 채팅의 전쟁을 새로 시작할까요?')) return;
    const o = structuredClone(settings());
    try {
        const chosen = editor?.selected();
        if (chosen) { o.bot = chosen; o.method = 'bot'; }
    } catch (error) { return toastr.warning(error.message); }
    delete o.sealChoices;
    delete o.playerPictures;
    delete o.personas;
    o.persona = structuredClone(savedPersona(o.playerRole));
    o.size = Math.min(14, Math.max(7, Math.trunc(o.size) || 7));
    if (!['master','servant','supervisor'].includes(o.playerRole)) { win?.show('war'); $('#gw_prole').trigger('focus'); return toastr.warning('내 역할을 선택하세요.'); }
    o.picks = o.mode === 'select' ? Object.fromEntries(REGULAR.map(k => [k, $('#gw_pick_' + k).val()]).filter(([,v]) => v)) : {};
    if (o.playerRole !== 'supervisor' && !o.persona) toastr.info(`저장한 ${ROLE_KO[o.playerRole]} 페르소나가 없어 기본값으로 시작합니다.`);
    busy.add(key);
    try {
        const source = pack;
        const ready = o.playerRole !== 'supervisor' && prepare(o, source.servants);
        const { st, warnings } = o.playerRole === 'supervisor' ?
            await start(o, source.servants, '', null, list => ensureDetail(list, source)) :
            { st: ready, warnings: prepareWarnings(ready, source.servants) };
        if (!sameChat(c, previous)) return;
        if (st.war) {
            st.war.poolHash = source.meta.hash;
            attachEmblems(st);
        }
        await setState(st);
        if (!sameChat(c, st)) return;
        renderRoster();
        await ensureGreetingPanel(true);
        warnings.forEach(w => toastr.warning(w));
        toastr.success(st.setup ? '소환 준비 완료' : '전쟁 시작');
        win?.close(); // 다음에 할 일은 채팅 입력이다
    } catch (err) { toastr.error(err.message); }
    finally { busy.delete(key); }
}

function attach(m, st, id) {
    if (afterEnding(st, Number(id))) return; // 종료 상태창은 엔딩에만 붙인다
    let panel = st.lastPanel ?? buildPanel(st, byNo());
    // 소환과 소멸 장면은 그 입력에 대한 답에만 붙인다. 전쟁이 끝난 뒤의 답에 되풀이하지 않는다.
    if (Number(id) !== st.sentId + 1) panel = panel.replace(SCENES_RE, '');
    m.mes = String(m.mes).replace(PANEL_RE, '').trimEnd() + '\n\n' + panel;
    if (m.swipes && m.swipe_id != null) m.swipes[m.swipe_id] = m.mes;
}

async function ensureGreetingPanel(force = false) {
    const c = ctx(), st = getState();
    if (!st || !isActiveCard() || !c.chat?.length) return;
    const i = c.chat.length - 1, m = c.chat[i];
    // 로드만으로 과거 메시지를 덮어쓰지 않는다.
    if (m.is_user || m.is_system || (!force && (i > 0 || m.mes.includes(GW_OPEN)))) return;
    if (i && st.sentId != null && i !== st.sentId + 1) return;
    // 되돌린 뒤에 넘긴 스와이프는 이미 붙은 장면을 잃지 않게 그대로 둔다.
    if (i === st.sentId + 1 && SCENES_RE.test(m.mes) && !SCENES_RE.test(st.lastPanel ?? '')) return;
    attach(m, st, i);
    c.updateMessageBlock?.(i, m);
    await c.saveChat?.();
}

// 고를 수 없는 번호를 적은 입력. 이 입력에는 AI 답변을 만들지 않는다.
let refused = null;
const BARE = /^[\[(]?\s*[\d０-９]+\s*번?\s*[\])]?[.!]?$/;
/** 실리태번이 답변을 만들기 직전에 부른다(manifest의 generate_interceptor) */
globalThis.grailwarIntercept = async (chat, size, abort, type) => {
    const c = ctx(), hit = refused;
    refused = null;
    if (!hit || type === 'quiet' || c.chat.at(-1) !== hit.m) return;
    abort(true);
    // 고르지 못한 번호가 대화에 남지 않게 지운다. 함께 적은 글이 있으면 입력칸에 돌려준다.
    await c.deleteLastMessage();
    // 실리태번은 지운 뒤 마지막 메시지 표시를 옮기지 않는다. 그대로 두면 선택지와 넘기기 화살표가 사라진다.
    $('#chat .mes').removeClass('last_mes').last().addClass('last_mes');
    c.swipe?.refresh?.();
    await c.saveChat();
    fillInput(hit.text, !!hit.text);
};
async function onMessageSent(id) {
    refused = null;
    if (!isActiveCard()) return;
    const c = ctx(), current = getState(), m = c.chat[id], key = chatKey(c);
    if (!current || !m?.is_user) return;
    if (busy.has(key)) return toastr.info(WAIT);
    if (current.war?.ended) return syncPrompt();
    if (!pack && !current.entries) return toastr.warning('기존 전쟁을 이어가려면 먼저 풀을 받으세요.');
    if (current.sentId === Number(id) && current.sentText === m.mes) return;
    busy.add(key);
    const text = m.mes;
    const generate = settings().useAI && c.generateRaw ? opts => c.generateRaw(opts) : null;
    try {
        let st, stopped = false, moved = false;
        if (current.setup) {
            const source = pack;
            if (!source) return toastr.warning('풀을 먼저 받아 주세요.');
            const result = await start(current.setup, source.servants, text, generate, list => ensureDetail(list, source));
            st = result.st;
            st.war.poolHash = source.meta.hash;
            result.warnings.forEach(w => toastr.warning(w));
        } else {
            st = structuredClone(current);
            attachEmblems(st);
            if (!c.chat.slice(0, id).some(x => x.is_user) && parseChoice(text) == null && resummon(st, text)) {
                toastr.info('이미 계약한 파트너로 소환 장면을 다시 씁니다. 다른 서번트를 부르려면 로스터를 다시 생성하세요.');
            } else {
                const r = await processInput(st, text, byNo(), generate);
                if (!r.handled) return;
                if (r.retry) {
                    if (!sameChat(c, current) || c.chat[id] !== m || m.mes !== text) return;
                    const free = current.pending.menu.find(x => x.type === 'free')?.id;
                    refused = { m, text: !BARE.test(text.trim()) ? text : Number(text.replace(/\D/g, '')) === free ? free + ' ' : '' };
                    return toastr.warning(r.error, '', { timeOut: 8000 });
                }
                if (r.error) toastr.warning(r.error);
                if (r.notice) toastr.info(r.notice);
                stopped = !!r.stopped;
                moved = !!r.res;
            }
        }
        if (!sameChat(c, current)) return toastr.info('다른 채팅으로 옮겨 앞의 입력을 처리하지 않았습니다. 그 채팅에서 다시 보내 주세요.');
        if (c.chat[id] !== m || m.mes !== text) return;
        if (current.setup) {
            attachEmblems(st);
            st.lastPanel = buildPanel(st, new Map(st.entries.map(s => [s.no,s])), { summoned: true });
        }
        st.sentId = Number(id);
        st.sentText = stopped ? null : text; // 멈춘 입력은 같은 문장으로 다시 보낼 수 있다
        if (moved) Object.assign(st, { turnId: Number(id), turnText: text }); // 되돌릴 때 어디부터 지울지 알려 준다
        await setState(st);
        renderRoster();
    } catch (err) { err.stopped ? toastr.info(err.message) : toastr.error('성배전쟁 진행 오류 · ' + err.message); }
    finally { busy.delete(key); }
}

function onMessageReceived(id, type) {
    if (!isActiveCard() || ['quiet','impersonate'].includes(type)) return;
    const c = ctx(), st = getState(), m = c.chat[id];
    if (!st || !m || m.is_user || m.is_system) return;
    m.mes = stripNotes(m.mes);
    if (m.swipes && m.swipe_id != null) m.swipes[m.swipe_id] = m.mes;
    attach(m, st, id);
    // 스트리밍 응답은 이 이벤트 전에 이미 그려져 있어 다시 그려야 상태창이 보인다.
    if (globalThis.document?.querySelector?.(`#chat .mes[mesid="${id}"]`)) c.updateMessageBlock?.(id, m);
}

/** 정규식 스크립트가 없어도 프롬프트에는 패널이 들어가지 않게 한다 (Chat Completion) */
function onPromptReady(data) {
    if (!data?.chat || !isActiveCard()) return;
    for (const msg of data.chat) {
        if (Array.isArray(msg.content)) for (const part of msg.content) {
            if (typeof part?.text === 'string') part.text = part.text.replace(PANEL_RE, '');
        }
        if (typeof msg.content === 'string') msg.content = msg.content.replace(PANEL_RE, '');
    }
}

async function onUndo() {
    const c = ctx(), st = getState();
    if (!isActiveCard() || !st || busy.has(chatKey(c))) return;
    const prev = undoTurn(st, byNo());
    if (!prev) return st.prevSnap ? toastr.warning('되돌리기 기록이 손상되어 되돌릴 수 없습니다. 전쟁은 지금 상태에서 이어 할 수 있습니다.') : toastr.info('되돌릴 구간이 없습니다.');
    // 취소한 구간 뒤에 대화를 더 했을 수 있으므로 그 구간의 입력부터 지우게 한다.
    const at = st.turnText == null ? -1 : findInput(st.turnId, st.turnText), sent = c.chat[at];
    await setState(prev);
    renderRoster();
    const input = sent && String(sent.mes).replace(/[<>&\s]+/g, ' ').trim();
    toastr.success('직전 구간을 취소했습니다. ' + (sent ? `내 입력 "${input.length > 20 ? input.slice(0, 20) + '…' : input}"(${at}번 메시지)부터 끝까지 ${c.chat.length - at}개를 지우고 다시 선택하세요.` :
        '취소한 구간의 메시지를 지우고 다시 선택하세요.'), '', { timeOut: 15000 });
}

async function onReset() {
    if (!isActiveCard() || !getState() || busy.has(chatKey(ctx()))) return;
    if (!confirm('현재 채팅의 전쟁 상태를 삭제합니다. 계속할까요?')) return;
    const origin = ctx();
    delete origin.chatMetadata[MODULE];
    await ctx().saveMetadata();
    if (!sameChat(origin, null)) return;
    syncPrompt(); renderRoster();
    const c = ctx(), i = c.chat.length - 1, m = c.chat[i];
    if (m && !m.is_user && m.mes.includes(GW_OPEN)) {
        m.mes = m.mes.replace(PANEL_RE,'').trimEnd();
        if (m.swipes && m.swipe_id != null) m.swipes[m.swipe_id] = m.mes;
        c.updateMessageBlock?.(i, m);
        await c.saveChat?.();
    }
}

function onRecap() {
    const st = isActiveCard() ? getState() : null;
    if (!st?.war?.ended) return toastr.info('전쟁이 끝나면 결산 카드를 만들 수 있습니다.');
    attachEmblems(st); // 문양이 비어 있던 예전 전쟁
    openRecap(st, byNo(), { player: myPicture() });
}

// ---------- 페르소나 도우미 ----------
const RANK_OPTS = [['6', 'EX'], ['5', 'A'], ['4', 'B'], ['3', 'C'], ['2', 'D'], ['1', 'E']];
const CLS_ORDER = ['saber', 'lancer', 'archer', 'rider', 'caster', 'assassin', 'berserker'];
const NPRANK = ['EX', 'A', 'B', 'C', 'D', 'E'];
const RANGE_OPTS = [['person', '대인'], ['army', '대군'], ['fortress', '대성'], ['nation', '대국'], ['world', '대계']];
const RANGE_HELP = { person: '한 명', army: '여러 명', fortress: '성이나 건물', nation: '나라 규모', world: '세계 규모' };
const SKILL_ROWS = Array.from({ length: MAX_SKILLS }, (_, i) => i);
// 이야기용 칸. 두 종류가 함께 쓰는 칸은 한 번만 만든다
const STORY_KEYS = [...new Set(Object.values(STORY).flat().map(x => x[0]))];
const AI_HINT = '지금 연결된 AI가 아래 칸을 모두 채웁니다. 원전과 전쟁용 각색을 저장 전에 확인하세요.';

function readPersona() {
    const type = $('#gw_p_type').val();
    const text = id => String($('#' + id).val() || '').trim();
    const common = { type, name: text('gw_p_name'), align:[$('#gw_order').val(), $('#gw_moral').val()],
        keywords:$('#gw_keys input:checked').map((_, x) => x.value).get() };
    const gender = $('#gw_p_sex').val() === 'etc' ? text('gw_p_sext') : $('#gw_p_sex').val();
    if (gender) common.gender = gender;
    const story = (STORY[type] ?? []).map(([k]) => [k, text('gw_p_st_' + k)]).filter(x => x[1]);
    if (story.length) common.story = Object.fromEntries(story);
    if (type === 'master') return { ...common, circuits: $('#gw_p_circ').val(), specialty: text('gw_p_spec'), wish: text('gw_p_wish') };
    return {
        ...common, cls: $('#gw_p_cls').val(),
        stats: Object.fromEntries(STATS.map(([k]) => [k, +$('#gw_p_' + k).val()])),
        nps: [{ name: text('gw_p_npn') || '이름 없는 보구', rank: $('#gw_p_npr').val(), range: $('#gw_p_npg').val() }],
        // 스킬은 서술용이다. 판정에는 쓰지 않는다.
        skills: SKILL_ROWS.map(i => ({ name: text('gw_p_skn' + i), rank: $('#gw_p_skr' + i).val(), effect: text('gw_p_ske' + i) }))
            .filter(x => x.name || x.effect).map(x => ({ ...x, name: x.name || '이름 없는 스킬' })),
        weaknesses: uniqueWeaknesses(text('gw_p_weak').split('\n')),
    };
}

/** 저장된 페르소나나 AI 초안을 입력칸에 채운다. 스킬이 생기기 전에 저장한 페르소나도 읽는다 */
function fillPersona(p) {
    if (p.align) { $('#gw_order').val(p.align[0]); $('#gw_moral').val(p.align[1]); }
    $('#gw_keys input').val(p.keywords || []);
    $('#gw_p_type').val(p.type); $('#gw_p_name').val(p.name || '');
    const known = ['', '여성', '남성'].includes(p.gender || '');
    $('#gw_p_sex').val(known ? p.gender || '' : 'etc'); $('#gw_p_sext').val(known ? '' : p.gender);
    STORY_KEYS.forEach(k => $('#gw_p_st_' + k).val(p.story?.[k] || ''));
    if (p.type === 'master') { $('#gw_p_circ').val(p.circuits); $('#gw_p_spec').val(p.specialty); $('#gw_p_wish').val(p.wish); return; }
    $('#gw_p_cls').val(p.cls);
    fillStats(p.stats);
    $('#gw_p_npn').val(p.nps[0].name); $('#gw_p_npr').val(p.nps[0].rank); $('#gw_p_npg').val(p.nps[0].range === 'fort' ? 'fortress' : p.nps[0].range);
    SKILL_ROWS.forEach(i => {
        const x = p.skills?.[i];
        $('#gw_p_skn' + i).val(x?.name || ''); $('#gw_p_skr' + i).val(x?.rank || 'C'); $('#gw_p_ske' + i).val(x?.effect || '');
    });
    $('#gw_p_weak').val((p.weaknesses || []).join('\n'));
}
const fillStats = stats => STATS.forEach(([k]) => $('#gw_p_' + k).val(stats[k]));

function checkPersona() {
    const p = readPersona();
    $('#gw_p_stn').text(`${Object.keys(p.story ?? {}).length}/${STORY[p.type]?.length ?? 0}칸 채움`);
    $('#gw_p_sext').toggle($('#gw_p_sex').val() === 'etc');
    const show = (ok, html) => { if (!undoClear) $('#gw_p_state').text(ok ? '저장할 수 있음' : '고칠 곳 있음'); $('#gw_p_budget').toggleClass('gw-p-bad', !ok).html(html); return { ok, p }; };
    if (p.type === 'servant') $('#gw_p_clshelp').text(CLASS_HELP[p.cls] ?? '');
    if (p.keywords.length > 3) return show(false, '기질은 최대 3개까지 선택하세요.');
    if (p.type === 'master') return show(true, '저장할 수 있습니다. 마스터는 능력치 점수 제한이 없습니다.');
    const v = validateServantPersona(p, 'std');
    return show(v.ok, `<b>능력치 점수 ${v.total} / ${v.budget}</b> ` + (v.ok ? '저장할 수 있습니다.' : '<br>' + v.errs.map(e => esc(friendlyError(e, p.weaknesses.length))).join('<br>') +
        (p.weaknesses.length ? '<br>[이 클래스의 추천 능력치 넣기]를 누르면 한 번에 맞출 수 있습니다.' : '')) +
        (v.ok && p.skills.length < 2 ? '<br>스킬은 2~3개를 권합니다. 비워 두어도 저장됩니다.' : ''));
}

function togglePersonaType() {
    const m = $('#gw_p_type').val() === 'master';
    $('#gw_p_ai_class').closest('label').toggle(!m);
    $('#gw_p_servant').toggle(!m); $('#gw_p_master').toggle(m);
    const cells = STORY[m ? 'master' : 'servant'];
    STORY_KEYS.forEach(k => {
        const cell = cells.find(x => x[0] === k);
        $('#gw_p_stc_' + k).toggle(!!cell);
        if (cell) $('#gw_p_sth_' + k).text(cell[2]);
    });
    $('#gw_p_concept').attr('placeholder', `한 줄만 적어도 되고, 써 둔 설정을 통째로 붙여 넣어도 됩니다.\n예: ${m ? '가문을 되살리려는 소심한 마술사' : '불을 다루는 떠돌이 기사'}`);
}

function personaText(p) {
    const a = {Lawful:'질서',Neutral:'중립',Chaotic:'혼돈',Good:'선',Balanced:'중립',Evil:'악'};
    return '성향 ' + p.align.map(x => a[x]).join('·') + ' / 기질 ' + (p.keywords.join(', ') || '미정') + '\n' + personaBase(p) +
        storyOf(p).map(([k, label, v]) => `\n${label}${k === 'clue' ? '(다른 진영은 모름)' : ''}: ${v}`).join('');
}
function personaBase(p) {
    const name = `이름: ${p.name || '(미정)'}${p.gender ? '\n성별: ' + p.gender : ''}`;
    if (p.type === 'master') return `${name}\n역할: 마스터 (마술 회로 ${p.circuits})\n특기: ${p.specialty || '-'}\n소원: ${p.wish || '-'}`;
    const s = p.stats; const R = n => ({ 6: 'EX', 5: 'A', 4: 'B', 3: 'C', 2: 'D', 1: 'E' }[n]);
    const skills = p.skills?.length ? '\n스킬(서술용): ' + p.skills.map(x => `${x.name} (${x.rank})${x.effect ? ' — ' + x.effect : ''}`).join(' / ') : '';
    return `${name}\n역할: ${clsKo(p.cls)} 서번트 (오리지널)\n근력 ${R(s.str)} / 내구 ${R(s.end)} / 민첩 ${R(s.agi)} / 마력 ${R(s.mag)} / 행운 ${R(s.luk)}\n보구: ${p.nps[0].name} (${p.nps[0].rank}, ${RANGE_OPTS.find(r => r[0] === p.nps[0].range)?.[1]})${skills}\n약점: ${p.weaknesses.join(' / ')}`;
}

function mountPersona() {
    const sel = (id, opts, cur, label) => `<select id="${id}" class="text_pole" aria-label="${label}">${opts.map(([v, l]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    const ranks = NPRANK.map(r => [r, r]);
    const sec = (label, note, body, wide = false) => row({ label, note, body, wide });
    return `
    <div id="gw_persona" class="gw-persona">
    <details class="gw-fold"><summary>Fate를 처음 접한다면</summary>
      <dl>
        <dt>성배전쟁</dt><dd>소원을 이루어 주는 성배를 두고 여러 조가 겨루는 싸움입니다. 마지막까지 남은 조가 이깁니다.</dd>
        <dt>마스터</dt><dd>서번트를 불러내 함께 싸우는 마술사입니다.</dd>
        <dt>서번트</dt><dd>마스터의 부름에 응해 나타난 영웅의 혼입니다. 직접 싸우는 쪽입니다.</dd>
        <dt>랭크</dt><dd>A가 가장 높고 E가 가장 낮습니다. C가 보통입니다. EX는 등급으로 잴 수 없을 만큼 뛰어나다는 뜻입니다.</dd>
      </dl></details>
    ${group('내 캐릭터', '아래를 직접 적거나 AI에게 맡깁니다', `
      ${row({ id: 'gw_p_type', label: '종류', note: '전쟁 탭의 내 역할과 함께 바뀝니다. 적던 내용은 종류마다 그대로 남습니다.',
        body: '<select id="gw_p_type" class="text_pole"><option value="servant">서번트 · 직접 싸우는 영웅</option><option value="master">마스터 · 서번트를 부리는 마술사</option></select>' })}
      <div class="gw-opt gw-opt-wide">
        <label>AI 변환 방식${sel('gw_p_mode', MODES, 'preserve', 'AI 변환 방식')}</label>
        <label>AI 클래스${sel('gw_p_ai_class',[['','자동 판정'],...[...REGULAR,...OUTSIDER].map(k=>[k,clsKo(k)])],'','AI 클래스')}</label>
        <small>${modeHelp} 현재 페르소나와 아래 직접 입력에 적용됩니다.</small>
        <div class="gw-active-persona"><img alt="" hidden><div><small>현재 SillyTavern 페르소나</small><b></b></div></div>
        <div class="gw-p-line"><button id="gw_p_current" type="button" class="menu_button">현재 페르소나로 AI 변환</button></div>
        <small>현재 이름과 설명을 연결된 모델에 보냅니다. 기존 성배전쟁 설정 블록은 제외하며 결과는 편집기에만 채웁니다.</small>
      </div>
      <div class="gw-opt gw-opt-wide gw-p-ai">
        <label for="gw_p_concept"><b>한 줄 콘셉트나 긴 설정으로 AI가 채우기</b></label>
        <label>입력 종류${sel('gw_p_input_kind',[['auto','자동 구분'],['profile','기존 설정 변환'],['create','신규 창작']],'auto','입력 종류')}</label>
        <textarea id="gw_p_concept" class="text_pole" rows="3"></textarea>
        <div class="gw-p-line"><button id="gw_p_draft" type="button" class="menu_button"><i class="fa-solid fa-wand-magic-sparkles"></i> <span>채우기</span></button><button id="gw_p_undo" type="button" class="menu_button" style="display:none">채우기 전으로 되돌리기</button><small id="gw_p_len"></small></div>
        <small id="gw_p_ainote" aria-live="polite">${AI_HINT}</small>
        <div id="gw_p_people" class="gw-p-people"></div>
      </div>`)}
    ${group('기본 정보', '마스터와 서번트가 함께 쓰는 칸', `
      ${sec('이름', '', '<input id="gw_p_name" class="text_pole" maxlength="80" placeholder="이름" aria-label="이름">')}
      ${sec('성별', '장면 묘사와 호칭에 쓰입니다. 판정은 바꾸지 않습니다.',
        `${sel('gw_p_sex',[['','정하지 않음'],['여성','여성'],['남성','남성'],['etc','직접 적기']],'','성별')}<input id="gw_p_sext" class="text_pole" maxlength="20" placeholder="예: 무성, 비밀" aria-label="성별 직접 적기" style="display:none">`)}
      ${sec('성향', '앞은 규칙을 대하는 태도, 뒤는 선악입니다. 비슷한 파트너와 만날 확률이 오릅니다.',
        `<div class="gw-p-two">${sel('gw_order',[['Lawful','질서'],['Neutral','중립'],['Chaotic','혼돈']],'Neutral','규칙을 대하는 태도')}${sel('gw_moral',[['Good','선'],['Balanced','중립'],['Evil','악']],'Balanced','선악')}</div>`)}
      ${sec('기질', '무엇을 중요하게 여기는지 최대 3개까지 고릅니다.',
        `<div class="gw-p-keys" id="gw_keys">${KEYWORDS.map(k => `<label><input type="checkbox" value="${k}"> ${k}</label>`).join('')}</div>`, true)}`)}
    <div id="gw_p_servant">
      ${group('클래스와 능력치', '서번트의 싸움 방식과 강함', `
        ${row({ id: 'gw_p_cls', label: '클래스', note: '서번트의 싸움 방식을 정하는 직업입니다.',
          body: `<select id="gw_p_cls" class="text_pole">${[['정규', CLS_ORDER], ['이레귤러 참전용', OUTSIDER]].map(([l, items]) => `<optgroup label="${l}">${items.map(c => `<option value="${c}">${clsKo(c)}</option>`).join('')}</optgroup>`).join('')}</select><small id="gw_p_clshelp"></small>` })}
        ${sec('능력치', 'A는 5점, E는 1점이고 EX는 8점입니다. 합계가 클래스마다 정해진 점수를 넘을 수 없습니다.',
          `<div class="gw-p-stats">${STATS.map(([k, label, hint]) => `<div><label for="gw_p_${k}"><b>${label}</b><small>${hint}</small></label>${sel('gw_p_' + k, RANK_OPTS, 3, label)}</div>`).join('')}</div>
           <button id="gw_p_rec" type="button" class="menu_button">이 클래스의 추천 능력치 넣기</button>`, true)}`)}
      ${group('보구와 스킬', '이름난 무기와 평소의 특기', `
        ${sec('보구', '서번트의 필살기이자 상징인 무기나 능력입니다. 랭크가 높을수록 강하고 마력을 많이 씁니다. EX는 능력치 점수도 3점 씁니다.',
          `<input id="gw_p_npn" class="text_pole" maxlength="80" placeholder="보구 이름" aria-label="보구 이름">
           <div class="gw-p-two">${sel('gw_p_npr', NPRANK.map(r => [r, '랭크 ' + r]), 'B', '보구 랭크')}${sel('gw_p_npg', RANGE_OPTS.map(([v, l]) => [v, `${l} · ${RANGE_HELP[v]}`]), 'person', '보구가 미치는 범위')}</div>`, true)}
        ${sec('스킬', '보구 말고 평소에 쓰는 특기입니다. 2~3개를 권합니다. 이야기에만 쓰이고 전투 판정은 바꾸지 않습니다.',
          SKILL_ROWS.map(i => `<div class="gw-p-skill"><input id="gw_p_skn${i}" class="text_pole" maxlength="80" placeholder="스킬 ${i + 1} 이름" aria-label="스킬 ${i + 1} 이름">${sel('gw_p_skr' + i, ranks, 'C', `스킬 ${i + 1} 랭크`)}<input id="gw_p_ske${i}" class="text_pole" maxlength="200" placeholder="한 줄 효과" aria-label="스킬 ${i + 1} 효과"></div>`).join(''), true)}
        ${sec('약점', '상대가 알아내면 공격당할 때 불리해집니다. 한 줄에 하나씩, 1개 이상 적습니다. 두 번째와 세 번째 약점은 능력치 점수를 1점씩 늘려 줍니다. 같은 약점은 한 번만 셉니다.',
          '<textarea id="gw_p_weak" class="text_pole" rows="3" placeholder="예: 물에 닿으면 불꽃이 약해진다" aria-label="약점"></textarea>', true)}`)}
    </div>
    <div id="gw_p_master">
      ${group('마술사', '마스터만 쓰는 칸', `
        ${sec('마술 회로', '마술사가 타고난 마력의 크기입니다. 높을수록 판정과 서번트의 마력 회복에 유리합니다.', sel('gw_p_circ', [['EX', 'EX · 규격 외'], ['A', 'A · 최상급'], ['B', 'B · 뛰어남'], ['C', 'C · 보통'], ['D', 'D · 부족함'], ['E', 'E · 매우 약함']], 'C', '마술 회로'))}
        ${sec('특기', '잘하는 마술이나 기술입니다.', '<input id="gw_p_spec" class="text_pole" placeholder="예: 새를 부려 정찰하기" aria-label="특기">')}
        ${sec('소원', '성배에 빌고 싶은 것입니다. 없어도 됩니다.', '<input id="gw_p_wish" class="text_pole" placeholder="예: 가족을 되찾고 싶다" aria-label="소원">')}`)}
    </div>
    <details id="gw_p_story" class="gw-fold"><summary>이야기 설정 <small>선택 · <span id="gw_p_stn"></span></small></summary>
      <small>묘사와 대사에만 쓰이고 전투 판정은 바꾸지 않습니다. 비워 두어도 됩니다. 진행 AI에게는 칸마다 300자까지 전합니다.</small>
      ${STORY_KEYS.map(k => {
        const label = Object.values(STORY).flat().find(x => x[0] === k)[1];
        return `<div id="gw_p_stc_${k}" class="gw-p-story"><b>${label}</b><small id="gw_p_sth_${k}"></small><textarea id="gw_p_st_${k}" class="text_pole" rows="2" aria-label="${label}"></textarea></div>`;
      }).join('')}
    </details>
    ${group('확인하고 내보내기', '실리태번의 페르소나로도 옮길 수 있습니다', `
      <div id="gw_p_budget" class="gw-opt gw-p-budget"></div>
      ${row({ label: '지금 쓰는 페르소나에 붙이기', note: '설명 아래에 [성배전쟁 설정] 부분을 붙입니다. 다시 누르면 그 부분만 바꿉니다.', body: '<input id="gw_p_apply" class="menu_button" type="button" value="ST 페르소나 설명에 반영">' })}
      ${row({ label: '새 페르소나로 만들기', note: '실리태번의 페르소나 관리에 하나를 새로 만듭니다. 이미 있는 페르소나는 바꾸지 않습니다.',
        body: '<input id="gw_p_new" class="menu_button" type="button" value="새 ST 페르소나로 저장"><label id="gw_p_srcrow" style="display:none"><input id="gw_p_src" type="checkbox" checked> 붙여 넣은 설정 원문도 넣기</label>' })}`)}
    </div>`;
}
const PERSONA_FOOT = `<div class="gw-foot-note" aria-live="polite"><span id="gw_p_state"></span><button id="gw_p_unclear" type="button" style="display:none">되돌리기</button></div>
    <input id="gw_p_clear" class="menu_button" type="button" value="내용 전체 비우기"><input id="gw_p_save" class="menu_button" type="button" value="페르소나 저장">`;


let undoDraft = null;
/** 도우미에 지금 적힌 내용을 기억하고, 그대로 되돌리는 함수를 돌려준다. skip에 맞는 칸은 건드리지 않는다 */
function snapshot(skip = '') {
    const cells = $('#gw_persona').find('input[id], select, textarea').not('[type=button], [type=checkbox]').not(skip).map((_, x) => ({ id: x.id, value: x.value })).get();
    const keys = $('#gw_keys input:checked').map((_, x) => x.value).get();
    return () => { cells.forEach(x => $('#' + x.id).val(x.value)); $('#gw_keys input').val(keys); };
}
let undoClear = null;
const blankOf = {}; // 종류마다, 아무것도 적지 않은 처음 모습으로 돌리는 함수
/** 비운 것을 되돌리는 버튼을 거둔다 */
function endClear() { undoClear = null; $('#gw_p_unclear').hide().parent().removeClass('gw-foot-undo'); }
const resetDraft = () => { undoDraft = null; $('#gw_p_undo').hide(); showPeople(); $('#gw_p_ainote').removeClass('gw-warn').text(AI_HINT); };
/** 지금 종류에 적은 내용과 저장한 페르소나를 비운다. 다른 종류, 진행 중인 전쟁, 풀, 실리태번의 페르소나는 그대로 둔다 */
async function clearPersona() {
    if (drafting) return toastr.info('AI가 칸을 쓰는 중입니다. 끝난 뒤에 비우세요.');
    const s = settings(), c = ctx(), type = formType, who = ROLE_KO[type];
    if (!await c.callGenericPopup(`<b>${who} 칸에 적은 내용을 모두 비울까요?</b><br>저장해 둔 ${who} 페르소나도 함께 지웁니다.<br>진행 중인 전쟁, 서번트 풀, 실리태번의 페르소나는 그대로입니다.`,
        c.POPUP_TYPE.CONFIRM, '', { okButton: '모두 비우기', cancelButton: '취소' })) return;
    const restore = snapshot(), saved = s.personas[type], active = s.persona;
    blankOf[type](); resetDraft(); $('#gw_p_concept').trigger('input');
    delete s.personas[type];
    if (s.persona?.type === type) s.persona = null;
    save();
    undoClear = () => {
        restore(); $('#gw_p_concept').trigger('input');
        if (saved) s.personas[type] = saved;
        s.persona = active; save();
    };
    checkPersona(); renderSteps();
    $('#gw_p_state').text(who + ' 내용을 비웠습니다.'); $('#gw_p_unclear').show().parent().addClass('gw-foot-undo');
    $('.gw-win-body').scrollTop(0);
}
let drafting = false;
let castSize = 0; // 붙여 넣은 설정에 있는 인물 수
/** 설정에 여러 명이 있으면 지금 채운 사람 말고 다른 사람을 고르는 버튼을 보인다 */
function showPeople(people = [], current = '') {
    castSize = people.length;
    const others = people.filter(x => x !== current).map(x =>
        $('<button type="button" class="menu_button"></button>').text(x).on('click', () => onDraft(x, people)));
    $('#gw_p_people').empty().append(others.length ? ['<small>다른 사람으로 다시 채우기</small>', ...others] : []);
}
let personaRevision=0;
async function activePersona() {
    const avatar=await currentAvatar();
    const c=ctx(), prefs=c.powerUserSettings;
    const id=avatar || c.userAvatar || c.chatMetadata?.persona || '';
    const name=c.name1 || prefs?.personas?.[id] || '';
    const description=prefs?.persona_description ?? prefs?.persona_descriptions?.[id]?.description ?? $('#persona_description').val();
    return {id,name,concept:personaSource(description),chat:chatKey(c)};
}
async function showActivePersona() {
    const revision=personaRevision;
    const {id,name}=await activePersona();
    if (revision!==personaRevision) return;
    $('.gw-active-persona b').text(name || '선택된 이름 없음');
    const image=$('.gw-active-persona img').prop('hidden',!id);
    if (id) image.attr('src','/User%20Avatars/'+encodeURIComponent(id));
    else image.removeAttr('src');
}
function personaChanged() {
    personaRevision++;
    void showActivePersona();
}
/** who: 여러 명이 있는 설정에서 고른 사람, people: 그 설정에서 찾은 사람들 */
async function onDraft(who = '', people = [], current = false) {
    if (drafting) return;
    const note = (text, bad = false) => $('#gw_p_ainote').toggleClass('gw-warn', bad).text(text);
    const revision=personaRevision;
    let target;
    try { target=current ? await activePersona() : null; }
    catch { return note('현재 페르소나를 읽을 수 없습니다. 채팅의 적용 상태를 확인하세요.',true); }
    if (drafting) return;
    if (revision!==personaRevision) return note('대상이 변경돼 변환을 시작하지 않았습니다.',true);
    if (target) {
        if (!target.name || !target.concept) return note('현재 페르소나의 이름과 설명을 확인하세요. 성배전쟁 설정 외에 원문이 필요합니다.',true);
        who=target.name;
    }
    const concept = target?.concept ?? String($('#gw_p_concept').val() || '').trim();
    if (!concept) { note('어떤 캐릭터인지 먼저 적거나 붙여 넣으세요.', true); return $('#gw_p_concept').trigger('focus'); }
    const type = $('#gw_p_type').val(), c = ctx();
    const kind=$('#gw_p_input_kind').val();
    const idea=!current && (kind==='create' || (kind==='auto' && !who && concept.length<100 && !/[\n:：=]/.test(concept)));
    const mode=idea?'create':$('#gw_p_mode').val();
    const classes=isOutsider(settings())?OUTSIDER:REGULAR;
    const fixed=type==='servant' && $('#gw_p_ai_class').val();
    if (fixed && !classes.includes(fixed)) return note('현재 전쟁 유형에서 허용하는 AI 클래스 또는 자동 판정을 선택하세요.',true);
    const controls=$('#gw_persona :input:enabled, #gw_p_save:enabled, #gw_p_unclear:enabled');
    const lock = on => { drafting = on; controls.prop('disabled',on); $('#gw_p_draft span').text(on ? '작성 중…' : '채우기'); };
    let restore, result;
    lock(true);
    $('#gw_p_undo').hide();
    note(`AI가 ${who ? who + '의 칸을 ' : ''}쓰는 중입니다. 1분 넘게 걸릴 수 있습니다.`);
    try {
        // 텍스트 완성 API는 프롬프트와 답변이 컨텍스트를 나눠 쓰므로, 설정이 길수록 답변 자리가 줄어든다.
        const room = c.mainApi === 'openai' ? undefined : async prompt => c.maxContext - 64 - (await c.getTokenCountAsync?.(prompt) ?? prompt.length);
        const current=()=>revision===personaRevision && type===formType && (type!=='servant' || classes===(isOutsider(settings())?OUTSIDER:REGULAR));
        const r = result = await draftPersona(type, concept, c.generateRaw ? opts => c.generateRaw(opts) : null, {
            who,room,mode,model:modelName(c),progress:note,current,allowed:fixed?[fixed]:classes,
        });
        const now=target && await activePersona();
        if (!current() || (target && (target.chat!==now.chat ||
            target.id!==now.id || target.name!==now.name || target.concept!==now.concept)))
            return note('채팅·페르소나·역할이 바뀌어 이전 변환 결과를 적용하지 않았습니다.',true);
        if (target && r.persona && r.persona.name!==who) return note('현재 이름과 응답의 이름이 달라 적용하지 않았습니다.',true);
        if (!r.persona) return note(diagnostic(r) + ' 적어 둔 내용은 그대로이며, 직접 적어도 됩니다.', true);
        restore = snapshot('#gw_p_concept');
        endClear();
        fillPersona(r.persona);
        checkPersona();
        if (!who) { people = r.people; who = people[0]; }
        showPeople(people, who);
        undoDraft=restore;
        const a=r.assessment;
        const review=[modeName(mode),diagnostic(r),a?.classReason,a?.statReason,a?.changes && '주요 변경 · '+a.changes].filter(Boolean).join(' · ');
        note(review+' · '+(people.length > 1 ? `설정에 ${people.length}명이 있습니다. 지금 채운 사람은 ${who}입니다.` : '다 채웠습니다.') + (r.persona.story ? ' 접어 둔 [이야기 설정]도 채웠습니다.' : '') + ' 고친 뒤 [페르소나 저장]을 누르세요.' + (r.notes.length ? ' 규칙에 맞게 조정한 부분: ' + r.notes.join(' / ') : ''));
    } catch {
        if (restore) { restore(); checkPersona(); }
        note(diagnostic({source:restore?'apply':'request',diagnostic:result?.diagnostic})+' 이전 입력을 유지합니다.',true);
    }
    finally { lock(false); $('#gw_p_undo').toggle(!!undoDraft); }
}

// 마스터와 서번트가 함께 쓰는 칸(이름, 성향, 기질, 이야기)은 종류마다 따로 기억해 두었다가 돌려놓는다.
const sharedKept = {};
let formType = null;
const sharedCells = () => $('#gw_persona').find('input[id], select, textarea').not('[type=button], #gw_p_type, #gw_p_concept, #gw_p_src, #gw_p_servant *, #gw_p_master *');
const keepShared = type => { sharedKept[type] = { cells: sharedCells().map((_, x) => ({ id: x.id, value: x.value })).get(), keys: $('#gw_keys input:checked').map((_, x) => x.value).get() }; };
/** 도우미의 종류를 바꾼다. 적던 내용은 지우지 않고, 처음 여는 종류에는 함께 쓰는 칸의 내용을 이어 쓴다 */
function switchPersona(type) {
    if (type === formType) return;
    personaRevision++;
    keepShared(formType);
    formType = type;
    $('#gw_p_type').val(type);
    const kept = sharedKept[type];
    if (kept) { kept.cells.forEach(x => $('#' + x.id).val(x.value)); $('#gw_keys input').val(kept.keys); }
    resetDraft(); endClear();
    togglePersonaType(); checkPersona();
}

function bindPersona(onType) {
    const s = settings();
    blankOf.master = snapshot('#gw_p_type, #gw_p_servant *');
    blankOf.servant = snapshot('#gw_p_type, #gw_p_master *');
    // 예전에는 하나만 저장했다. 역할마다 하나씩 두도록 옮긴다.
    s.personas ??= {};
    if (s.persona?.type) s.personas[s.persona.type] ??= s.persona;
    const role = ['master', 'servant'].includes(s.playerRole) ? s.playerRole : s.persona?.type ?? 'servant';
    // 다른 종류에 저장한 내용도 미리 채워 두어야 종류를 바꿔도 그대로 보인다.
    for (const type of ['master', 'servant'].filter(t => t !== role).concat(role)) {
        if (s.personas[type]) { fillPersona(s.personas[type]); keepShared(type); }
    }
    if (!s.personas[role]) blankOf[role](); // 비운 종류에 다른 종류의 이름이 들어가지 않게 한다
    formType = role;
    $('#gw_p_type').val(role);
    togglePersonaType();
    $('#gw_p_type').on('change', function () { switchPersona(this.value); onType(this.value); });
    $('#gw_p_servant, #gw_p_master, #gw_p_story, #gw_p_name, #gw_p_sex, #gw_p_sext, #gw_keys').on('change input', checkPersona);
    $('#gw_p_cls').on('change',function(){ $('#gw_p_ai_class').val(this.value); });
    $('#gw_p_rec').on('click', () => { fillStats(recommendedStats($('#gw_p_cls').val())); checkPersona(); });
    $('.gw-active-persona img').on('error',function(){ this.hidden=true; });
    void showActivePersona();
    $('#gw_p_current').on('click', () => onDraft('',[],true));
    $('#gw_p_draft').on('click', () => onDraft());
    $('#gw_p_concept').on('input', e => { const n = e.target.value.trim().length; $('#gw_p_len').text(n ? `${n.toLocaleString()}자` : ''); $('#gw_p_srcrow').toggle(n > SOURCE_MIN); showPeople(); });
    $('#gw_p_undo').on('click', () => {
        undoDraft?.(); undoDraft = null; showPeople();
        $('#gw_p_undo').hide(); $('#gw_p_ainote').text('채우기 전 내용으로 되돌렸습니다. 이미 저장했다면 [페르소나 저장]을 다시 눌러야 반영됩니다.');
        checkPersona();
    });
    $('#gw_p_clear').on('click', clearPersona);
    $('#gw_p_unclear').on('click', () => { undoClear?.(); endClear(); checkPersona(); renderSteps(); });
    $('#gw_p_save').on('click', () => {
        const r = checkPersona();
        if (!r.ok) { $('#gw_p_budget')[0].scrollIntoView({ block: 'center' }); return toastr.warning('규칙에 맞지 않는 항목이 있어 저장하지 않았습니다.'); }
        s.persona = s.personas[r.p.type] = r.p; save();
        endClear(); checkPersona();
        renderSteps();
        toastr.success('페르소나 저장 완료. 다음 [로스터 생성]부터 반영됩니다.');
    });
    $('#gw_p_apply').on('click', () => {
        const r = checkPersona();
        if (!r.ok) return toastr.warning('먼저 규칙에 맞게 수정하세요.');
        const ta = $('#persona_description');
        if (!ta.length) return toastr.warning('페르소나 설명 입력칸을 찾지 못했습니다.');
        ta.val(putSummary(ta.val(), personaText(r.p))).trigger('input');
        toastr.success('ST 페르소나 설명에 반영했습니다. 적어 둔 다른 내용은 그대로입니다.');
    });
    $('#gw_p_new').on('click', saveAsStPersona);
    checkPersona();
}

/** 실리태번의 페르소나 관리에 새 페르소나를 만든다. 지금 쓰는 페르소나는 바꾸지 않는다 */
const SOURCE_MIN = 200; // 이보다 짧은 콘셉트는 원문으로 남기지 않는다
async function saveAsStPersona() {
    const { ok, p } = checkPersona(), c = ctx();
    if (!ok) return toastr.warning('먼저 규칙에 맞게 수정하세요.');
    if (!p.name) return toastr.warning('페르소나의 이름을 먼저 적으세요.');
    if (Object.values(c.powerUserSettings?.personas ?? {}).includes(p.name) && !confirm(`ST 페르소나에 이미 "${p.name}"이(가) 있습니다. 있던 것은 그대로 두고 하나 더 만들까요?`)) return;
    const source = String($('#gw_p_concept').val() || '').trim();
    const original = source.length > SOURCE_MIN && $('#gw_p_src').prop('checked') ? (castSize > 1 ? `(아래 글에는 여러 인물이 있다. 이 페르소나는 ${p.name}.)\n` : '') + source : '';
    $('#gw_p_new').prop('disabled', true);
    try {
        const st = await import('../../../personas.js');
        const id = `${Date.now()}-${p.name.replace(/[^a-zA-Z0-9]/g, '')}.png`;
        // 그림을 먼저 올려야 실패했을 때 그림 없는 페르소나가 남지 않는다.
        const form = new FormData();
        form.append('avatar', new File([await (await fetch('/img/user-default.png')).blob()], 'avatar.png', { type: 'image/png' }));
        form.append('overwrite_name', id);
        const headers = { ...c.getRequestHeaders() };
        delete headers['Content-Type'];
        const res = await fetch('/api/avatars/upload', { method: 'POST', headers, body: form, cache: 'no-cache' });
        if (!res.ok) throw new Error('그림을 올리지 못했습니다. HTTP ' + res.status);
        await st.initPersona(id, p.name, putSummary(original, personaText(p)), '');
        await st.getUserAvatars(true, id);
        toastr.success(`새 ST 페르소나 "${p.name}"을(를) 만들었습니다. 쓰려면 실리태번의 페르소나 관리에서 고르세요.`);
    } catch (err) { toastr.error('ST 페르소나로 저장하지 못했습니다 · ' + err.message); }
    finally { $('#gw_p_new').prop('disabled', false); }
}

let win = null;
function mountUi() {
    const presetOpts = ['fuyuki4','fuyuki5'].map(k => `<option value="${k}">${esc(PRESETS[k].label)}</option>`).join('');
    const options = list => list.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    const select = (id, list, label = '') => `<select id="${id}" class="text_pole"${label ? ` aria-label="${label}"` : ''}>${options(list)}</select>`;
    const button = (id, label) => `<input id="${id}" class="menu_button" type="button" value="${label}">`;
    const picks = REGULAR.map(c => `<div><label for="gw_pick_${c}">${className(c)}</label><select id="gw_pick_${c}" class="text_pole"></select></div>`).join('');
    const war = `
    ${group('현재 전쟁', '이 채팅에서 진행 중인 전쟁', `<div class="gw-opt gw-opt-wide"><div id="gw_camp"></div><div id="gw_roster"></div>
      <div id="gw_war_btns" class="gw-row">${button('gw_btn_undo', '직전 구간 되돌리기')}${button('gw_btn_recap', '전쟁 결산 카드')}${button('gw_btn_reset', '전쟁 삭제')}</div></div>`)}
    ${group('나', '새 전쟁에 누구로 참전할지', `
      ${row({ id: 'gw_prole', label: '내 역할', note: '마스터와 서번트는 페르소나 도우미에서 꾸밀 수 있습니다.', body: select('gw_prole', [['none', '미지정'], ['master', '마스터'], ['servant', '서번트'], ['supervisor', '감독관']]) })}
      ${row({ id: 'gw_method', label: '파트너 소환', noteId: 'gw_method_note', attr: ' id="gw_summon"', body: select('gw_method', [['none', '촉매 없음 · 궁합'], ['class', '클래스 지정 · 궁합'], ['catalyst', '촉매 · 서번트 지정'], ['bot','기존 봇 불러오기']]) +
        select('gw_summon_cls', REGULAR.map(c => [c, className(c)]), '소환할 클래스') + select('gw_summon_extra', OUTSIDER.map(c => [c, className(c)]), '소환할 클래스') + select('gw_catalyst', [], '촉매 대상') })}
      ${row({ id:'gw_bot_method', label:'파트너 마스터', attr:' id="gw_bot_method_row"', body: select('gw_bot_method', [['normal','기존 방식'],['bot','기존 봇 불러오기']]) })}
      <div id="gw_bot" class="gw-opt gw-opt-wide" hidden></div>`)}
    ${group('전쟁 규칙', '몇 조가 어떻게 겨루는지', `
      ${row({ id: 'gw_wtype', label: '전쟁 유형', noteId: 'gw_wtype_note', body: select('gw_wtype', Object.entries(WAR_TYPES)) })}
      ${toggle('gw_outsider', '내가 이레귤러로 참전', '정규 일곱 조가 아닌 여덟 번째 참가자가 됩니다.', ' id="gw_outsider_row"')}
      ${toggle('gw_tend', '클래스 상성(±1) 적용', '클래스끼리 유리하고 불리한 관계를 공격 판정에 더합니다.')}`)}
    ${group('참가자', '내 진영을 먼저 정하고 남은 클래스를 채웁니다', `
      ${row({ id: 'gw_mode', label: '진영 구성', note: '후유키 4차와 5차는 원작의 참가자로 채웁니다.', body: `<select id="gw_mode" class="text_pole">${presetOpts}<option value="random">랜덤</option></select>` })}
      ${row({ id: 'gw_size', label: '인원', note: '7기부터 14기까지 고릅니다.', attr: ' id="gw_size_row"', body: '<input id="gw_size" type="number" class="text_pole" min="7" max="14">' })}
      ${row({ id: 'gw_mpolicy', label: '마스터', noteId: 'gw_mpolicy_note', body: select('gw_mpolicy', Object.entries(MASTER_POLICIES)) })}
      ${toggle('gw_manual', '일부 클래스 직접 선택', '고르지 않은 클래스는 랜덤입니다.', ' id="gw_manual_row"')}
      <div id="gw_picks" class="gw-opt">${picks}</div>
      ${toggle('gw_events', '이벤트·수영복 서번트 포함', '이벤트에서 나온 다른 모습의 서번트도 후보에 넣습니다.')}
      ${toggle('gw_extra', '8기 이상일 때 엑스트라 클래스 포함', '정규 일곱 클래스 말고 어벤저 같은 클래스도 나옵니다.', ' id="gw_extra_row"')}`)}`;
    const base = `
    ${group('서번트 풀', '전쟁에 나올 수 있는 서번트 전체의 목록', `
      <div id="gw_pool_fail" class="gw-pool-fail" role="alert"><b>풀을 받지 못했습니다.</b><span id="gw_pool_why"></span><span id="gw_pool_todo"></span><input id="gw_btn_retry" class="menu_button" type="button" value="다시 시도"></div>
      <div id="gw_status" class="gw-opt gw-opt-wide gw-status"></div>
      ${row({ label: '풀 받기', note: '처음에 한 번만 받으면 됩니다.', body: button('gw_btn_update', 'FGO 최신 풀 받기') })}
      ${row({ label: '처음부터 다시 받기', note: '이미 최신이어도 다시 받습니다. 목록이 이상할 때만 쓰세요.', body: button('gw_btn_force', '강제 갱신') })}
      ${row({ label: '한글 이름 사전', note: '서번트와 마스터의 한글 이름을 JSON 파일로 저장합니다.', body: button('gw_btn_dict', '사전 내보내기') })}`)}
    ${group('화면과 AI', '', `
      ${row({ id: 'gw_theme', label: '상태창', note: '이 창도 상태창과 같은 색으로 바뀝니다.', body: select('gw_theme', [['light', '밝은 칼데아'], ['dark', '어두운 칼데아'], ['line', '직사']]) })}
      ${toggle('gw_ai', 'AI 판단 사용', '궁합 소환과 직접 행동을 분류할 때 AI에게 묻습니다.')}`)}
    ${group('상태창의 내 그림', '', MINE_HTML)}`;
    // 확장 메뉴에는 여는 줄만 두고, 설정은 모두 창 안에 있다.
    $('#extensions_settings2').append(`
<div class="gw-launch">
  <i class="fa-solid fa-trophy" aria-hidden="true"></i><b>꿈의 성배전쟁</b><small class="gw-version"></small>
  <button id="gw_btn_window" class="menu_button" type="button">꿈의 성배전쟁 열기</button>
</div>`);
    fetch(new URL('manifest.json', import.meta.url), { cache: 'no-cache' }).then(r => r.json())
        .then(m => $('.gw-version').text('v' + m.version)).catch(() => {});
    $('body').append(windowHtml([
        { id: 'war', label: '전쟁', icon: 'fa-chess-knight', hint: '참가자와 규칙을 정하고 전쟁을 시작합니다', body: war,
            foot: '<small class="gw-foot-note">로스터는 참가자 명단입니다. 누르면 명단을 짜고 전쟁을 시작합니다.</small><input id="gw_btn_gen" class="menu_button" type="button" value="로스터 생성(새 전쟁)">' },
        { id: 'persona', label: '페르소나 도우미', icon: 'fa-user-pen', hint: '이 카드에서 쓸 내 캐릭터를 만듭니다', body: mountPersona(), foot: PERSONA_FOOT },
        { id: 'base', label: '기본 설정', icon: 'fa-sliders', hint: '서번트 목록, 화면, 내 그림', body: base },
    ], `<div id="gw_steps" class="gw-steps-bar" aria-label="시작 순서">${[['pool', '풀 받기'], ['role', '역할과 페르소나'], ['war', '전쟁 시작']].map(([id, l], i) =>
        `<button id="gw_step_${id}" type="button"><i>${i + 1}</i><span>${l}</span><small></small></button>`).join('')}</div>`));
    // 풀이 없으면 아무것도 시작할 수 없으므로 풀을 받는 탭부터 연다.
    win = bindWindow({ onOpen: () => { void showActivePersona(); loadWindowFonts(); loadPanelStyle(settings().panelTheme); if (!pack) return 'base'; } });
    $('#gw_btn_window').on('click', win.open);
    $('#gw_step_pool').on('click', () => win.show('base'));
    $('#gw_step_role').on('click', () => {
        const playing = ['master', 'servant'].includes(settings().playerRole);
        win.show(playing ? 'persona' : 'war');
        if (!playing) $('#gw_prole').trigger('focus');
    });
    $('#gw_step_war').on('click', () => { win.show('war'); $('#gw_btn_gen').trigger('focus'); });

    const s = settings();
    const setTheme = value => {
        s.panelTheme = ['dark','light'].includes(value) ? value : 'line';
        if (globalThis.document) document.documentElement.dataset.gwTheme = s.panelTheme;
        if (isActiveCard()) loadPanelStyle(s.panelTheme);
    };
    setTheme(s.panelTheme);
    $('#gw_theme').val(s.panelTheme).on('change', function () { setTheme(this.value); loadPanelStyle(s.panelTheme); save(); });
    $('#gw_ai').prop('checked', s.useAI).on('change', function () { s.useAI = this.checked; save(); });
    for (const [id,key] of [['gw_method','method'],['gw_summon_cls','summonClass'],['gw_summon_extra','summonExtra'],['gw_catalyst','catalyst']]) {
        $('#' + id).val(s[key]).on('change', function () { if (this.value !== 'bot') { s[key] = this.value; save(); } togglePickRows(); });
    }
    editor = partnerEditor({ ctx, settings, servants:() => pack?.servants ?? [], chatKey, refresh:togglePickRows, isActiveCard, savedPersona });
    $('#gw_bot_method').on('change', togglePickRows);
    // 저장된 고정 구성과 직접 선택 설정을 기존 형식 그대로 읽고 쓴다.
    $('#gw_mode').val(s.mode === 'fixed' ? s.preset : 'random').on('change', function () {
        const fixed = Object.hasOwn(PRESETS, this.value);
        s.mode = fixed ? 'fixed' : 'random';
        if (fixed) s.preset = this.value;
        $('#gw_manual').prop('checked', false);
        save();
        togglePickRows();
    });
    $('#gw_manual').prop('checked', s.mode === 'select').on('change', function () {
        if (s.mode === 'fixed') return;
        s.mode = this.checked ? 'select' : 'random';
        save();
        togglePickRows();
    });
    $('#gw_size').val(s.size).on('change', function () { s.size = Math.min(14, Math.max(7, Math.trunc(Number(this.value)) || 7)); save(); });
    $('#gw_events').prop('checked', s.eventServants).on('change', function () { s.eventServants = this.checked; save(); renderStatus(); renderSelects(); });
    // 예전 기본값 canon-first도 새 기본값으로 옮긴다.
    if (!Object.hasOwn(MASTER_POLICIES, s.masterPolicy)) s.masterPolicy = 'random';
    $('#gw_mpolicy').val(s.masterPolicy).on('change', function () { s.masterPolicy = this.value; save(); togglePickRows(); });
    // 이레귤러로 참전하면 촉매로 고를 수 있는 서번트가 달라진다.
    const setType = () => { save(); togglePickRows(); renderSelects(); };
    if (!Object.hasOwn(WAR_TYPES, s.warType)) s.warType = 'standard';
    $('#gw_wtype').val(s.warType).on('change', function () { s.warType = this.value; setType(); });
    $('#gw_outsider').prop('checked', s.irregularSelf).on('change', function () { s.irregularSelf = this.checked; setType(); });
    const setRole = role => { s.playerRole = role; s.persona = savedPersona(role) ?? s.persona; setType(); renderSteps(); };
    $('#gw_prole').val(s.playerRole).on('change', function () {
        personaRevision++;
        setRole(this.value);
        if (['master', 'servant'].includes(this.value)) switchPersona(this.value);
    });
    $('#gw_extra').prop('checked', s.extraClasses).on('change', function () { s.extraClasses = this.checked; save(); });

    let lastForce = false;
    const run = (force) => async () => {
        if (poolJob?.busy) return;
        lastForce = force;
        poolJob = { busy: true };
        renderStatus();
        try {
            const r = await updatePool({ force });
            poolJob = null;
            if (!r.updated) toastr.info('이미 최신 풀입니다.');
            else toastr.success('풀을 받았습니다.');
        } catch (e) {
            console.error('[꿈의 성배전쟁] 풀 받기 실패', e);
            poolJob = poolFailure(e, navigator.onLine !== false);
            toastr.error('풀을 받지 못했습니다. 까닭은 기본 설정 탭에 있습니다.');
        }
        renderStatus(); renderSelects(); syncPrompt();
    };
    $('#gw_btn_update').on('click', run(false));
    $('#gw_btn_force').on('click', run(true));
    $('#gw_btn_retry').on('click', () => run(lastForce)());
    $('#gw_btn_gen').on('click', onGenerate);
    $('#gw_btn_undo').on('click', onUndo);
    $('#gw_btn_reset').on('click', onReset);
    $('#gw_btn_recap').on('click', onRecap);
    $('#gw_tend').prop('checked', s.classTendency).on('change', function () { s.classTendency = this.checked; save(); });
    // 감독관으로 두고 페르소나만 적어 둘 때는 역할을 바꾸지 않는다.
    bindPersona(type => { if (s.playerRole === 'supervisor') return; $('#gw_prole').val(type); setRole(type); });
    $('#gw_btn_dict').on('click', () => {
        if (!pack) return toastr.warning('먼저 풀을 받아주세요.');
        const servants = {};
        pack.servants.forEach(s => { servants[s.no] = { en: s.name, jp: s.jp, ko: s.ko, est: !!s.koEst }; });
        const blob = new Blob([JSON.stringify({ snapshot: pack.meta.snapshotDate, servants, masters: MASTERS }, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'grailwar-names-ko.json'; a.click();
        URL.revokeObjectURL(a.href);
    });

    togglePickRows(); renderStatus(); renderSelects(); renderRoster();
}

jQuery(async () => {
    loadPack();
    mountUi();
    startMine({ settings, save });
    watchTranslatedPanels(isActiveCard);
    syncRecapButton = watchRecapButton(() => isActiveCard() && !!getState()?.war?.ended, onRecap);
    watchChoices(() => { const st = isActiveCard() ? getState() : null; return st?.war && !st.war.ended ? st.pending.menu : null; });
    const { eventSource, eventTypes } = ctx();
    for (const key of ['PERSONA_CHANGED','PERSONA_UPDATED','PERSONA_LOCK_CHANGED','CHAT_CHANGED'])
        if (eventTypes[key]) eventSource.on(eventTypes[key],personaChanged);
    eventSource.on(eventTypes.CHAT_CHANGED, async () => { editor?.reset(); togglePickRows(); syncPrompt(); renderRoster(); await ensureGreetingPanel(); });
    eventSource.on(eventTypes.MESSAGE_SENT, onMessageSent);
    eventSource.on(eventTypes.MESSAGE_RECEIVED, onMessageReceived);
    eventSource.on(eventTypes.MESSAGE_SWIPED, () => ensureGreetingPanel(true));
    if (eventTypes.MESSAGE_DELETED) eventSource.on(eventTypes.MESSAGE_DELETED, syncPrompt); // 엔딩까지 지우고 다시 쓰면 종료 판정이 필요하다
    if (eventTypes.CHAT_COMPLETION_PROMPT_READY) eventSource.on(eventTypes.CHAT_COMPLETION_PROMPT_READY, onPromptReady);
    syncPrompt();
    await ensureGreetingPanel();
});
