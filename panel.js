// 꿈의 성배전쟁 — 패널·결과 프롬프트 생성 (순수 함수, DOM 비의존)
import { PHASES, TIER_KO, woundName, zoneName, actionName, active, nearby, campById, playerCamp, nameOf, josa } from './engine.js';
import { TRUST_STAGES, trustStage, standing, knownAlly } from './relations.js';
import { contractLoss, alignText, className, dname as dnameFull, npText } from './roster.js';
import { isIrregular } from './special.js';
import { blackShown } from './black.js';
import { PORTRAITS, CUTS } from './portraits.js';
import { npcFaces } from './masters.js';
import { REGULAR, EXTRA } from './pool.js';
// 플레이어용 표기는 한글명만 (영문 병기는 GM 진상 프롬프트에서만 사용)
const dname = sv => (sv?.ko ? `${sv.ko}${sv.koEst ? '*' : ''}` : dnameFull(sv));

export const GW_OPEN = '<!--GW-->';
export const GW_CLOSE = '<!--/GW-->';
export const PANEL_RE = /<!--GW-->[\s\S]*?<!--\/GW-->/g; // 프롬프트 제거용 정규식 (regex 스크립트와 동일)

const esc = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const TIE_KO = { ally: '동맹', truce: '휴전', foe: '적대', hunt: '토벌', out: '탈락', wait: '미현계' };
const MODE_KO = { melee: '근접 교전', magic: '마술 공격', np: '보구 해방' };
// 그림이 있는 인물만 태그를 만든다. 클래스 이름이 곧 정체이므로 플레이어가 정체를 아는 인물에게만 쓴다.
const drawn = new Set(PORTRAITS);
const face = (id, gone) => drawn.has(id) ? `<i class="gw-face gw-face-${id}${gone ? ' gw-gone' : ''}"></i>` : '';
const botFace = (bot, gone) => bot?.picture && /^[a-z0-9-]+$/i.test(bot.id) ? '<i class="gw-face gw-face-bot-'+bot.id+(gone ? ' gw-gone' : '')+'"></i>' : '';
const servantFace = (c, gone = !c.alive) => face('s-' + c.servantNo, gone);
// 플레이어 본인의 그림. mine.js가 주소를 넣고, 쓸 그림이 없으면 자리가 보이지 않는다.
const myFace = gone => `<i class="gw-face gw-face-me${gone ? ' gw-gone' : ''}"></i>`;
/** 상태창에서 소환과 소멸 장면만 떼어 낼 때 쓴다 */
export const SCENES_RE = /<div class="gw-cuts">(?:<div class="gw-cut .*?<\/div>)+<\/div>/;
/** 플레이어가 아는 수준의 진영 호칭 */
export function label(st, byNo, id) {
    const c = campById(st, id);
    if (!c) return '?';
    if (c.id === st.player.campId) return '플레이어 진영';
    const s = byNo.get(c.servantNo);
    return nameOf(c) + (c.trueNameLevel >= 3 && s ? `(${dname(s)})` : '');
}

function visible(st, ev) {
    const P = playerCamp(st);
    if (ev.vis === 'public') return true;
    if (st.player.role === 'supervisor') return (ev.expo ?? 0) >= 2 || !!ev.fell;
    if (!P) return false;
    if (ev.a === P.id || ev.d === P.id || ev.id === P.id) return true;
    return ev.zone === P.zone;
}

function describeRec(st, byNo, r) {
    const L = id => label(st, byNo, id);
    const subject = id => L(id) + ' 측이';
    switch (r.type) {
        case 'clash': {
            const w = Object.entries(r.wounds ?? {}).map(([id, n]) => {
                const c = campById(st, id.replace(':master', '')); return c ? `${L(id.replace(':master', ''))}${id.endsWith(':master') ? '의 마스터' : ''} ${id.endsWith(':master') ? '피해' : woundName(r.after?.[id] ?? c.wound)}(+${n})` : '';
            }).filter(Boolean).join(', ');
            const np = r.np && (r.a === st.player.campId || campById(st, r.a)?.trueNameLevel >= 2) ? ` [${r.np}]` : '';
            const fell = (r.fell ?? []).filter(id => !(id in (r.wounds ?? {}))).map(id => `${L(id)} 소멸`).join(', ');
            return `${L(r.a)} → ${L(r.d)}: ${MODE_KO[r.mode]}${np} — ${TIER_KO[r.tier]}` + (w ? ` / ${w}` : '') + (fell ? ` / ${fell}` : '') + (r.notes?.length ? ` (${r.notes.map(note => !campById(st, r.d)?.weaknessKnown && r.d !== st.player.campId ? note.replace(/약점 공략 \+3 .*/, '약점 공략 +3') : note).join(', ')})` : '');
        }
        case 'strike': {
            const m = Object.keys(r.wounds ?? {}).some(k => k.endsWith(':master'));
            const hurt = r.wounds?.[r.a] ? ` / ${L(r.a)} ${woundName(r.after?.[r.a] ?? campById(st, r.a).wound)}(+${r.wounds[r.a]})` : ''; // 반격으로 소멸한 경우도 여기에 나온다
            return `${subject(r.a)} ${L(r.d)}의 마스터를 노림 — ${TIER_KO[r.tier]}` + (m ? ' / 마스터 피해' : '') + hurt + (r.notes?.length ? ` (${r.notes.map(note => !campById(st, r.d)?.weaknessKnown && r.d !== st.player.campId ? note.replace(/약점 공략 \+3 .*/, '약점 공략 +3') : note).join(', ')})` : '');
        }
        case 'encounter': return r.a === 'ruler' ? '룰러가 플레이어 진영과 맞서고 있다 (대응 판정 대기)' : `${subject(r.a)} 플레이어 진영을 습격해 왔다 (대응 판정 대기)`;
        case 'sealRescue': return `${subject(r.id)} 영주를 소모해 위기에서 이탈`;
        case 'vanish': return `${L(r.id)}: 마스터를 잃고 현계를 유지하지 못해 소멸` + (r.notes?.length ? ` (${r.notes.join(', ')})` : '');
        case 'join': return `명부에 없는 여덟 번째 계약, 이레귤러가 ${zoneName(r.zone)} 부근에 나타남`;
        case 'appeal': return `${zoneName(r.zone)}에서 룰러와 대화 ${r.ok ? '성공' : '실패: 답을 얻지 못함'}` + (r.target ? ` — ${L(r.target)} 정보 단계 ${r.level}` : r.ok ? ' — 새로 알려 줄 진영이 없음' : '');
        case 'omen': return `${zoneName(r.zone)} 부근에서 이질적인 마력 반응이 감지됨`;
        case 'shadow': return `${r.known ? '성배에서 번진' : '정체 모를'} 검은 그림자가 ${L(r.id)} 측을 덮쳐 마력을 빼앗음 (마력 -20${r.wound ? ', ' + woundName(r.wound) : ''}${campById(st, r.id)?.slayer === st.player.campId ? (r.notes ?? []).map(n => ', ' + n).join('') : ''})`;
        case 'trace': return `추적 ${r.ok ? '성공' : '실패'}` + (r.zone ? ` — 근원의 위치를 알아냄: ${zoneName(r.zone)}` : r.ok ? ` — 근원에 가까워짐 (${r.step}/2)` : '');
        case 'purge': return `봉인 ${r.ok ? `성공 (봉인 ${r.seal}/3, 오염 감소)` : '실패'}`;
        case 'overseer': case 'finale': case 'sanction': case 'hunt': case 'blackReveal': case 'purified': return (r.notes ?? []).join(' ');
        case 'hide': return `은신 ${r.ok ? '성공' : '실패'}`;
        case 'scout': return `정찰 ${r.ok ? '성공' : '실패'}` + (r.seen?.length ? ` — 관측: ${r.seen.map(L).join(', ')}` : r.ok ? ' — 이 일대에서 눈에 띄는 다른 진영은 없음' : '') + (r.rumor ? ` / 소문: ${subject(r.rumor.id)} ${zoneName(r.rumor.zone)} 부근에서 눈에 띔` : '');
        case 'investigate': return `조사(${L(r.target)}) ${r.ok ? '성공' : '실패'}` + (r.level ? ` — 정보 단계 ${r.level}` : '') + (r.weak ? ' — 약점 파악' : '') + (r.master ? ' — 마스터 정체 파악' : '') + (r.ally ? ` — ${L(r.ally)} 측과의 동맹 파악` : '');
        case 'negotiate': return `교섭(${L(r.target)}) ${r.ok ? (r.kept ? '성공: 휴전을 2구간으로 늘림' : '성공: 2구간 휴전') : r.kept ? '성과 없음: 휴전은 그대로임' : '결렬'}`;
        case 'truce': return `${subject(r.a)} 교섭을 걸어와 2구간 휴전`;
        case 'ally': return `동맹 제안(${L(r.target)}) ${r.ok ? '성공: 성배가 각성할 때까지 서로 공격하지 않음' : '거절'}`;
        case 'betray': return `${subject(r.a)} ${L(r.d)} 측과의 동맹을 깨고 기습함`;
        case 'flee': return `후퇴 ${r.ok ? '성공' : '실패(추격당함)'}`;
        case 'survey': return `감시 ${r.ok ? '성공' : '실패'}`;
        case 'mediate': return `중재(${L(r.a)}↔${L(r.b)}) ${r.ok ? '성공: 휴전' : '실패'}`;
        default: return null;
    }
}

function revealLines(st, byNo, rec) {
    return (rec.reveals ?? []).map(r => {
        const c = campById(st, r.id);
        if (!c) return null;
        return `정보 공개: ${nameOf(c)} 단계 ${r.level} (${r.cause})`;
    }).filter(Boolean);
}

/** 이번 구간(이벤트)을 플레이어 시점으로 정리한 줄 배열 */
export function visibleLines(st, byNo, res) {
    const lines = [];
    const seen = new Set();
    const push = t => { if (t && !seen.has(t)) { seen.add(t); lines.push(t); } };
    // 사건은 문장이 같아도 따로 적는다. 소문과 안내만 겹치면 한 번 적는다.
    const tell = r => { const t = describeRec(st, byNo, r); if (t) lines.push(t); revealLines(st, byNo, r).forEach(push); };
    (res?.recs ?? []).forEach(tell);
    for (const n of res?.notes ?? []) push(n);
    for (const ev of st.events) {
        if (res?.recs?.includes(ev)) continue; // 플레이어 행동 중복 방지
        if (ev.type === 'clash' || ev.type === 'strike') {
            if (visible(st, ev)) tell(ev);
            else if ((ev.expo ?? 0) >= 3) push(`${zoneName(ev.zone)} 방면에서 큰 마력 반응이 포착됨 (교전 소문)`);
            if (ev.fell?.length && !visible(st, ev)) ev.fell.forEach(id => push(`감독관 공지: ${label(st, byNo, id)} 탈락 확인`));
        } else if (visible(st, ev)) tell(ev);
    }
    return lines;
}

// ---------- 패널(HTML) ----------
// 중립 참관자는 계약 진영 배열에 넣지 않는다. 구버전의 인원 수로 특수 역할을 추측하지 않는다.
export function warView(st) {
    const contracts = st.camps;
    const contenders = contracts.filter(c => c.competing !== false);
    const neutral = st.war.neutralRuler === true;
    return {
        servants: contracts.length + Number(neutral), contracts: contracts.length,
        eligible: contenders.length, remaining: contenders.filter(c => c.alive).length,
        neutral, irregular: contracts.some(c => c.contractKind === 'irregular'),
    };
}

export function buildPanel(st, byNo, res = null, accent = '') {
    const role = st.player.role;
    const P = playerCamp(st);
    const L = id => label(st, byNo, id);
    const npcs = npcFaces(st.camps.map(c => c.master));
    const masterFace = (c, gone) => c.master.kind === 'bot' ? botFace(st.bot, gone) : face('m-' + (c.master.kind === 'canon' ? c.master.key : npcs[st.camps.indexOf(c)]), gone);
    const v = warView(st);
    const head = `${st.war.day}일차 ${PHASES[st.war.phase]} · 잔존 ${v.remaining}/${v.eligible}진영`;
    const report = `전쟁 전체: 은닉 위반 ${st.secrecy.violation} · 경고 ${st.secrecy.alert}회`; // 플레이어만의 수치가 아니다
    const mode = `시작 인원: 서번트 ${v.servants}기 · 계약 ${v.contracts}조` + (v.neutral ? ' · 중립 룰러' : v.irregular ? ' · 이레귤러 포함' : '');
    const place = P ? zoneName(P.zone) + (P.hidden ? ' · 은신 중' : '') : '감독관 보고';
    const facts = (a, b, pic = '') => `<div class="gw-facts"><span>${pic}${esc(a)}</span><span>${esc(b)}</span></div>`;
    const rows = [
        `<div class="gw-banner" title="${esc(head)}"><div><b class="gw-day">${st.war.day}일차 · ${PHASES[st.war.phase]}</b><div class="gw-zone">${esc(place)}</div></div><span class="gw-grail"></span><div class="gw-count">잔존 진영<b>${v.remaining} / ${v.eligible}</b></div></div>`,
    ];
    // 좁은 화면에서는 이 부분을 접어 두고 요약만 보인다. 넓은 화면에서는 style.css가 늘 펼친다.
    const state = [facts(mode, report)];
    let brief = '';
    // 소환과 소멸 장면은 그 일이 일어난 구간의 상태창에만, 정체를 아는 서번트만 보여 준다.
    const cut = (c, kind, title) => {
        const id = `s-${c?.servantNo}-${kind}`;
        return Object.hasOwn(CUTS, id) && (c === P || c.trueNameLevel >= 3) ? `<div class="gw-cut gw-cut-${id}"><span><b>${title}</b>${esc(dname(byNo.get(c.servantNo)))}</span></div>` : '';
    };
    const cuts = (res?.summoned ? cut(P, 'summon', '소환') : '') + (res?.fallen ?? []).map(id => cut(campById(st, id), 'death', '소멸')).join('');
    if (cuts) rows.splice(1, 0, `<div class="gw-cuts">${cuts}</div>`);
    if (role === 'supervisor') state.push(`<div class="gw-facts gw-mine"><span>${myFace()}감독관 · 나</span></div>`);
    if (st.ruler) state.push(facts(L('ruler') + ' · 중립 심판', st.ruler.alive ? zoneName(st.ruler.zone) : '소멸', st.ruler.trueNameLevel >= 3 ? servantFace(st.ruler) : ''));
    if (isIrregular(P)) state.push(facts('이레귤러로 참전', P.seat ? '성배가 참가자로 인정함' : '미인정' + (st.war.ended ? '' : ' · 참가자를 쓰러뜨려야 함')));
    if (P?.sanctions) rows.push(facts(`룰러의 제재 ${P.sanctions}회`, P.hunted ? '토벌 대상' : P.bound ? '이번 구간 선제공격 금지' : P.sanctions > 1 && !st.war.finale ? '크게 눈에 띄면 토벌 대상' : '경고'));
    const black = blackShown(st);
    if (black) {
        const b = st.black;
        rows.push(`<div class="gw-mana gw-taint">오염<meter min="0" max="100" value="${b.taint}"></meter><b>${b.taint} / 100</b></div>`);
        if (!st.war.ended) rows.push(facts(b.located ? '오염의 근원 · ' + zoneName(b.core) : '오염의 근원 · 위치 불명', `봉인 ${b.seal}/3 · 오염이 100이면 모두 패배`));
    }
    if (P) {
        const m = P.master;
        const self = role === 'servant';
        const ownSpirit = st.bot?.profile.type === 'servant' ? botFace(st.bot, !P.alive) : servantFace(P);
        const name = self ? st.persona?.name : dname(byNo.get(P.servantNo));
        const wound = woundName(P.wound);
        const status = !m.alive ? '사망' : m.wound ? '부상' : '건재';
        const master = `<div class="gw-profile">${self ? masterFace(P, !m.alive) : myFace(!m.alive)}<b>마스터${self ? '' : ' · 나'}</b><small>회로 ${esc(m.circuits)}${Number.isFinite(m.mana) ? ' · 마력 ' + m.mana : ''}</small><strong>${esc(m.name || '무명')}</strong><span class="${status === '건재' ? 'gw-ok' : 'gw-injury'}">${status}</span></div>`;
        const servant = `<div class="gw-profile">${self ? myFace(!P.alive) : ownSpirit}<b>${esc(className(P.cls))}${self ? ' · 나' : ''}</b><strong>${esc(name || '무명')}</strong><span class="${P.wound ? 'gw-injury' : 'gw-ok'}">${esc(wound)}</span></div>`;
        const mark = /^[a-z0-9_]+$/i.test(m.emblem || '') ? `<span class="gw-symbol gw-mark-${m.emblem}-${m.seals}"></span>` : '';
        state.push(`<div class="gw-contract"><div class="gw-crest">${mark}영주 ${m.seals}획</div><div class="gw-profiles">${self ? servant + master : master + servant}</div></div>`,
            `<div class="gw-mana">마력<meter min="0" max="100" value="${P.mana}"></meter><b>${P.mana} / 100</b></div>`);
        const stage = trustStage(st);
        const pic = self ? (botFace(st.bot, !m.alive) || myFace(!P.alive)) : ownSpirit;
        const briefName = self && st.bot ? '마스터 ' + m.name + ' · 나 ' + (name || '무명') : name;
        brief = `<summary>${pic}<span class="gw-brief"><strong>${esc(briefName || '무명')}</strong><small${P.wound || !m.alive || m.wound ? ' class="gw-injury"' : ''}>${esc(wound)}${status === '건재' ? '' : ' · 마스터 ' + status}</small><small>마력 ${P.mana} · 영주 ${m.seals}획${stage ? ' · 파트너 ' + stage : ''}</small></span></summary>`;
        if (stage) {
            const steps = TRUST_STAGES.map((_, i) => `<span class="gw-step${i <= TRUST_STAGES.indexOf(stage) ? ' gw-on' : ''}"></span>`).join('');
            state.push(`<div class="gw-mana gw-trust">파트너<div class="gw-steps">${steps}</div><b>${stage}</b></div>`);
        }
    }
    rows.push(brief ? `<details class="gw-state">${brief}${state.join('')}</details>` : state.join(''));
    const others = st.camps.filter(c => c.id !== P?.id);
    // 진명을 알기 전에는 클래스마다 하나뿐인 그림만 쓴다. 클래스를 모르는 이레귤러와 나타나지 않은 진영은 unknown 그림을 쓴다.
    const list = others.map(c => {
        const sv = byNo.get(c.servantNo), lv = c.dormant ? 0 : c.trueNameLevel;
        const cls = !c.dormant && (lv || !isIrregular(c)) && [...REGULAR, ...EXTRA].includes(c.cls) ? c.cls : 'unknown';
        const tie = c.dormant ? 'wait' : !c.alive ? 'out' : c.hunted ? 'hunt' : standing(st, c.id);
        const align = c.align || sv?.align, np = c.np || sv?.np, live = c.alive && !c.dormant, ally = live && knownAlly(st, c.id);
        const known = []; // 탈락한 진영은 이름만 남긴다
        if (live && (lv === 1 || lv === 2)) known.push(align?.some(Boolean) && alignText(align).split('·').filter(x => x !== '불명').join('·'));
        if (live && lv === 2) known.push(np && npText(np));
        if (live && c.weaknessKnown) known.push('약점 파악');
        if (ally && ally !== P) known.push('동맹 ' + nameOf(ally));
        if (live && c.sanctions) known.push(`제재 ${c.sanctions}회`);
        const master = !c.dormant && c.masterKnown;
        return `<div class="gw-rival gw-lv${lv}${tie ? ' gw-is-' + tie : ''}"><span class="gw-fig gw-fig-${cls}">${lv >= 3 ? servantFace(c, false) : ''}${master ? masterFace(c) : ''}</span>` +
            (tie ? `<span class="gw-badge">${TIE_KO[tie]}</span>` : '') + (c.dormant ? '' : `<span class="gw-pips" title="정보 ${lv}/3"></span>`) +
            `<b>${esc(nameOf(c))}</b>${lv >= 3 && sv ? `<strong>${esc(dname(sv))}</strong>` : ''}${master ? `<small class="gw-who">마스터 ${esc(c.master.name || '확인')}</small>` : ''}${known.filter(Boolean).map(t => `<small>${esc(t)}</small>`).join('')}</div>`;
    });
    const wide = others.length > 8 ? Math.ceil(others.length / 2) : others.length; // 넓은 화면에서 한 줄에 놓을 수
    const factions = `<details><summary>${P ? '다른 진영' : '참전 진영'} · ${others.length}조</summary><div class="gw-rivals gw-row${wide}">${list.join('')}</div><div class="gw-hint">◆는 알아낸 정보입니다. 하나는 성향, 둘은 보구, 셋은 진명까지 안다는 뜻입니다.</div></details>`;
    let menu = '';
    if (st.war.ended) {
        menu = `<div class="gw-end"><b>종료</b> — ${esc(st.war.ended.note ?? '')}</div>`;
    } else {
        const foe = st.pending.encounter && campById(st, st.pending.encounter.by);
        const enc = st.pending.encounter ? `<div class="gw-alert">${foe?.trueNameLevel >= 3 ? servantFace(foe) : ''}<b>${esc(L(st.pending.encounter.by))}의 ${st.pending.encounter.by === 'ruler' ? '토벌' : '습격'}</b><span>대응을 선택하세요</span></div>` : '';
        const row = m => {
            const [,body,note,example] = m.desc.match(/^(.*?)(?: \(([^()]*)\)| — (예\).*))?$/s);
            const detail = (note || example || '').replace(/^(남은 영주 \d+)$/, '$1획');
            return `<div class="gw-choice${m.disabled ? ' gw-dis' : ''}"><span class="gw-number${m.id >= 10 ? ' gw-double' : ''}">${m.id}</span><div><span>${esc(body)}</span>${detail ? '<small>' + esc(detail) + '</small>' : ''}</div></div>`;
        };
        const free = st.pending.menu.some(m => m.type === 'free');
        const actions = st.pending.menu.filter(m => !m.hidden).map(row).join('');
        const rule = foe && foe !== st.ruler ? `<div class="gw-hint">맞서면 상대가 먼저 공격하고, 버티면 반격합니다.${st.war.finale ? '' : ' 교섭이 결렬돼도 공격받습니다.'}</div>` : '';
        menu = enc + rule + '<div class="gw-menu">' + actions + '</div>' +
            (free ? `<div class="gw-hint">선택지를 두 번 누르거나 번호를 보내세요. 번호 뒤에 대사나 행동을 덧붙여도 됩니다.<br>번호 없이 행동을 적으면 그 행동을 하고, 대화만 하면 시간이 흐르지 않습니다.</div>` : '');
    }
    const log = res ? visibleLines(st, byNo, res) : [];
    const rolls = (res?.recs ?? []).filter(r => r.rolls && (r.rolls.total !== undefined || r.rolls.totalA !== undefined)).map(r => `${r.type === 'clash' && P && r.a !== P.id ? '상대의 ' + MODE_KO[r.mode] : actionName(res.action?.type ?? '')}: d20=${r.rolls.a ?? '-'} 합계 ${r.rolls.total ?? r.rolls.totalA ?? '-'}${r.rolls.totalD !== undefined ? ` vs ${r.rolls.totalD}` : ''}${r.rolls.dc ? ` (난이도 ${r.rolls.dc})` : ''}`);
    const logHtml = log.length || rolls.length ? `<details class="gw-log"><summary><span class="gw-wide">이번 구간 </span>판정 기록</summary>${log.map(l => `<div>${esc(l)}</div>`).join('')}${rolls.map(l => `<div class="gw-roll">${esc(l)}</div>`).join('')}</details>` : '';
    if (black) accent = 'black';
    const tint = ['gold','black'].includes(accent) ? ' gw-' + accent : '';
    return `${GW_OPEN}<div class="gw-panel${tint}">${rows.join('')}<div class="gw-tabs">${factions}${logHtml}</div>${menu}</div>${GW_CLOSE}`;
}

// ---------- 프롬프트 ----------
export const DIRECTIVE = [
    '[GM 지침 — 확장이 판정한 확정 결과]',
    '- 아래 판정 결과와 상태는 확정 사실이다. 수치·승패·생사·정보 공개 단계를 바꾸거나 새로 만들지 말 것.',
    '- 플레이어가 알지 못하는 정보(진명·보구·마스터 정체)는 로스터의 "플레이어가 현재 알고 있는 수준" 범위에서만 서술할 것.',
    '- 선택지와 상태 패널은 확장이 자동으로 붙이므로 쓰지 말 것. 플레이어의 대사·행동·내면을 대신 쓰지 말 것.',
    '- 소멸·사망 판정이 있으면 그 장면을 서술하되 결과를 뒤집지 말 것.',
];
// 답변의 길이는 사용자의 프리셋이 정한다. 예전 GM 카드에는 문장 수가 적혀 있어 따르지 않게 한다.
const LENGTH = '- 분량은 다른 곳에 따로 정해진 지시를 따르고, 없으면 장면에 맞게 쓴다. 성배전쟁 서술 규칙에 적힌 문장 수는 따르지 않는다.';
/** 지침의 맨 끝에 둔다. 앞에만 적으면 다른 프롬프트에 밀려 언어가 섞이기 쉽다 */
export const closing = () => [
    '', '[쓰기 전 확인]',
    LENGTH,
    '- 글의 언어는 따로 정해진 출력 언어를 따르고, 없으면 플레이어가 쓰는 언어로 쓴다. 플레이어가 번호만 골랐으면 앞선 답변의 언어를 잇는다. 지문과 대사에 두 언어를 섞지 않는다. 이 지침과 로스터가 한국어인 것은 글의 언어와 상관없다.',
    '- 인물의 이름은 앞선 답변에 쓴 표기를 그대로 쓴다.',
    '- 이야기만 쓴다. 판정, 확장, 갱신을 알리는 문장이나 대괄호로 묶은 안내문을 붙이지 않는다. 시간, 위치, 마력, 선택지를 목록으로 정리하거나 장면을 멈춘다고 적지 않는다. 마지막 문장도 이야기 속 장면이다.',
];
/** v0.20.0까지 저장된 지침에는 분량 규칙이 들어 있다. 답변을 다시 받을 때 쓰이므로 지금 규칙으로 바꾼다 */
export const freeLength = prompt => prompt
    ?.replace('- 지문과 대사를 모두 합쳐 6~12문장으로 쓴다. 다른 곳에 더 긴 분량이 적혀 있어도 이 분량을 따른다.', LENGTH)
    .replace('하루의 끝을 2~3문장으로 맺고', '하루의 끝을 맺고').replace(' 이 문장도 전체 분량에 넣는다.', '').replace(' 후일담은 짧게.', '');
const NOTE_RE = /^[ \t]*[*_]*[\[【][^\[\]【】\n]*(?:확장|판정|GM 지침|하루 마감|입력 안내|입력 오류|자유 입력|전쟁 개막|쓰기 전 확인|拡張|判定|GM指針|扩展|擴展|\bextension\b)[^\[\]【】\n]*[\]】][*_]*[ \t]*$/gmi;
// 대괄호 없이 옮겨 적은 것: 지침을 간추린 목록과 장면을 멈춘다는 문장. 목록은 지침에만 있는 말이 하나라도 들어 있을 때만 통째로 지운다.
const LIST_RE = /(?:^[ \t]*[-*•・][ \t]+.*(?:\n|$))+/gm;
const GUIDE_RE = /확장 선택지|확장이 (?:보여|붙)|선택지를 (?:나열|고를 만한|대신)|다른 진영을 등장시키지|장면을 멈춘다|拡張(?:の)?(?:選択肢|が)|選択肢を(?:並べ|列挙|提示し)|(?:他|別)の陣営を登場させ|(?:場面|シーン)を(?:止め|停止)|扩展(?:的)?选项|(?:列出|罗列)选项|extension (?:choices|options)|(?:list|show) the (?:choices|options)|(?:stop|end) the scene/i;
const STOP_RE = /^[ \t]*[*_(（]*(?:(?:이|이번) )?(?:장면(?:을|은) (?:여기서|이쯤에서|이 순간에서|여기에서) (?:멈춘|멈춥|끊는|끊습|마친|마칩)|(?:ここで)?(?:この)?(?:場面|シーン)(?:を|は)(?:ここで|いったん|一旦)?(?:止め|停止|区切|終え)|(?:the )?scene (?:stops|pauses|ends) here|(?:场景|場景)(?:在此|到此|在这里)(?:停|结束)).*$/gmi;
/** AI가 이야기에 옮겨 적은 진행용 안내문을 지운다. 이야기가 남지 않으면 그대로 둔다 */
export function stripNotes(text) {
    const s = String(text), out = s.replace(NOTE_RE, '').replace(LIST_RE, x => GUIDE_RE.test(x) ? '' : x).replace(STOP_RE, '');
    return out === s || !out.trim() ? s : out.replace(/\n{3,}/g, '\n\n').trim();
}
const LIGHT = ['해가 떠 날이 밝다', '한낮이라 밝다', '해가 지는 무렵이다', '한밤중이라 어둡다'];

/** 이야기와 상태창이 어긋나지 않도록 지금 있는 곳, 곁에 보이는 진영, 펼쳐 둔 선택지를 알린다 */
export function sceneLines(st, byNo) {
    const P = playerCamp(st), lines = [`지금 시간: ${st.war.day}일차 ${PHASES[st.war.phase]}. ${LIGHT[st.war.phase]}.`];
    if (P) {
        const near = nearby(st).map(c => label(st, byNo, c.id) + ({ ally: '(동맹)', truce: '(휴전 중)' }[standing(st, c.id)] ?? ''));
        lines.push(`현재 위치: ${zoneName(P.zone)}${P.inside ? ' 구역에서 서번트를 소환한 바로 그곳. 집, 학교, 길가, 공방 등 플레이어가 말한 장소를 그대로 따르고, 말이 없으면 이 구역에 어울리게 정한다. 아직 이곳을 떠나지 않았다' : ''}`);
        if (!st.pending.encounter) lines.push(near.length ? `같은 구역에서 눈에 띄는 다른 진영: ${near.join(', ')}. 장면이 끝나기 전에 모습이나 기척을 보여 준다.` : '눈에 띄는 다른 진영은 없다. 다른 진영이 곁에 있는 것처럼 쓰지 않는다.');
    }
    const shown = st.pending.menu.filter(m => !m.hidden && m.type !== 'free').map(m => m.desc.replace(/ \([^()]*\)$/, ''));
    if (shown.length) lines.push(`장면 뒤에 확장이 보여 줄 선택지: ${shown.join(' / ')}. 이 선택지를 고를 만한 상황에서 장면을 멈춘다. 선택지를 나열하거나 대신 고르지 않는다.`);
    return lines;
}

/** 파트너가 플레이어와 함께 있다는 것을 알린다. 적지 않으면 AI가 플레이어 혼자 움직인 것으로 쓴다 */
export function together(st, byNo) {
    const P = playerCamp(st);
    if (!P?.alive || !P.master.alive) return [];
    const sv = byNo.get(P.servantNo), name = st.player.role === 'servant' ? `마스터 ${P.master.name ?? ''}` : `서번트 ${sv ? dname(sv) : className(P.cls)}`;
    return [`플레이어의 파트너는 ${name.trim()}. 두 사람은 함께 있고 함께 움직인다. 플레이어 혼자 다녀오거나 파트너가 따로 움직인 것으로 쓰지 않는다. 플레이어가 따로 움직이자고 적었을 때만 그 말을 따른다.`];
}

export function buildOpeningPrompt(st, byNo) {
    const role = st.player.role;
    const P = playerCamp(st);
    const lines = [...DIRECTIVE, '', `[전쟁 개막 — ${st.war.day}일차 ${PHASES[st.war.phase]}]`, `참가 진영 ${active(st).length}. 플레이어 역할: ${role === 'master' ? '마스터' : role === 'servant' ? '서번트' : '감독관'}.`];
    if (P) lines.push(`플레이어 진영: ${className(P.cls)}.`);
    lines.push('첫 서술은 개막 장면(소환·참전 또는 부임)과 현재 도시의 분위기를 묘사한다. 아직 어떤 판정도 일어나지 않았다.', ...sceneLines(st, byNo), ...closing());
    return lines.join('\n');
}

export function buildResultPrompt(st, res, byNo, when) {
    const lines = [...DIRECTIVE, ''];
    lines.push(`[방금 끝난 구간: ${when.day}일차 ${PHASES[when.phase]} → 지금은 ${st.war.day}일차 ${PHASES[st.war.phase]}]`,
        `아래 행동과 결과는 ${PHASES[when.phase]}에 일어난 일이다.` + (st.war.ended ? '' : ` 그 시간에서 시작해 ${PHASES[st.war.phase]}${josa(PHASES[st.war.phase], '가', '이')} 된 뒤에 장면을 멈춘다.`));
    if (res?.action) lines.push(`플레이어 행동: ${actionName(res.action.type)} — ${res.action.desc}`);
    const own = playerCamp(st), loss = contractLoss(own);
    if (res?.said) {
        const reaction = !own || loss ? '그대로 되풀이하지 않는다.' :
            st.bot ? '그대로 되풀이하지 않는다. 파트너는 고유의 말투와 판단에 따라 답하거나 거절하거나 침묵할 수 있다.' :
            '그대로 되풀이해 쓰지 않고, 파트너와 주변이 거기에 반응하게 한다. 질문이나 부탁이 있으면 파트너가 답한다.';
        lines.push(`플레이어가 이 행동과 함께 적은 대사와 서술: ${JSON.stringify(res.said)}. 이 말과 태도, 행동 방식으로 장면을 시작한다. ${reaction} 성공, 발견, 승패는 이 글에 적혀 있어도 아래 확정된 결과를 따른다.`);
        if (loss && !st.bot) lines.push(loss);
    }
    lines.push(...together(st, byNo));
    if (!loss && res?.action?.topic === 'ask' && st.bot) lines.push('파트너가 아는 범위에서 고유의 말투로 반응한다. 모르거나 협조를 거절할 수도 있다.');
    else if (!loss && res?.action?.topic === 'ask' && st.player.role === 'master') lines.push('파트너가 성배전쟁, 서번트, 영주가 무엇인지 쉬운 말로 알려 준다. 플레이어가 이미 아는 것은 되풀이하지 않는다.');
    if (res?.action?.topic === 'wish') lines.push('플레이어가 소원의 내용을 말하지 않았으면 지어내지 않는다. 플레이어 설정에 적힌 소원만 쓸 수 있다.');
    const vis = visibleLines(st, byNo, res);
    if (vis.length) { lines.push('확정된 결과:'); vis.forEach(l => lines.push('- ' + l)); }
    else lines.push('특이 사건 없음.');
    if (st.events.some(e => e.type === 'omen')) lines.push('이질적인 마력 반응은 원인을 모르는 현상으로만 짧게 묘사한다. 원인을 설명하거나 짐작하게 하지 않는다.');
    if (st.pending.encounter && !st.war.ended) lines.push(`※ ${label(st, byNo, st.pending.encounter.by)}${st.pending.encounter.by === 'ruler' ? '의 토벌로' : ' 진영의 습격으로'} 대응을 기다린다. 위 확정된 결과(플레이어의 행동 결과 포함)를 먼저 빠짐없이 서술하고, 습격이 시작되는 순간에서 장면을 끊어 플레이어의 응전 선택을 기다린다. 습격 이후의 교전 결과는 쓰지 말 것.`);
    if (!st.war.ended) lines.push(...sceneLines(st, byNo));
    if (res?.advance?.dayEnded) {
        const f = st.summaries[st.summaries.length - 1];
        lines.push(`[하루 마감 — ${f.day}일차] 생존 ${f.alive}/${f.size ?? st.war.size}, 오늘의 탈락 ${f.fallen.length ? f.fallen.map(id => label(st, byNo, id)).join(', ') : '없음'}, 은닉 위반 ${f.violation}. ` + (st.war.ended ? '' : `하루의 끝을 맺고, 날이 밝은 ${st.war.day}일차 아침에서 장면을 멈춘다.`));
    }
    if (st.war.ended) lines.push(...endingLines(st, byNo));
    lines.push(...closing());
    return lines.join('\n');
}

/** 엔딩을 서술한 뒤의 대화에 쓴다. 종료 판정을 다시 넣으면 AI가 엔딩을 되풀이한다 */
export const epiloguePrompt = st => `[후일담] 전쟁은 끝났고 엔딩도 이미 서술했다. 결말: ${st.war.ended.note ?? ''} 종료를 다시 알리거나 엔딩을 되풀이하지 않는다. 확정된 결과와 생사를 바꾸지 않고, 플레이어의 말에 후일담으로 답한다. 새 판정이나 선택지, 상태 패널은 쓰지 않는다. 플레이어의 대사와 행동을 대신 쓰지 않는다.` + closing().join('\n');

export function endingLines(st, byNo) {
    const e = st.war.ended;
    const lines = ['[종료 판정 — 확정]', `유형: ${e.type} / ${e.note}`];
    const clsOf = c => c.id === st.player.campId ? className(c.cls) : nameOf(c);
    if (e.winner) { const w = campById(st, e.winner); const s = byNo.get(w?.servantNo); lines.push(`승자: ${clsOf(w)}${s && (w.id === st.player.campId || w.trueNameLevel >= 3) ? ' ' + dname(s) : ''} 진영${w.id === st.player.campId ? ' (플레이어)' : ''}. ${e.type === 'black_wish' ? '검게 물든 성배가 답한다. 소원이 뒤틀린 모습으로 이루어지는 장면을 서술한다. 승자에게 온전한 구원을 주지 않는다.' : '성배가 소원을 이루는 장면과 그 대가를 서술한다.'}`); }
    else if (e.type === 'time_up') lines.push(`생존: ${(e.survivors ?? []).map(id => clsOf(campById(st, id))).join(', ')}. 14일이 지나 ${blackShown(st) ? '의식은 끝났지만 검게 물든 성배가 그대로 남았다' : '성배의 기운이 가라앉았다'}. 미결 상태의 여운으로 끝낸다.`);
    else if (e.type === 'black_flood') lines.push('오염이 끝까지 차올랐다. 검은 진흙이 도시를 덮고 살아남은 진영도 모두 패배한다. 범람의 순간과 남은 이들의 마지막을 서술한다.');
    else if (e.type === 'unrecognized') lines.push(`생존: ${clsOf(campById(st, e.survivor))} 진영${e.survivor === st.player.campId ? ' (플레이어)' : ''}. 성배는 명부에 없는 계약의 소원에 답하지 않는다. 텅 빈 의식의 끝과 살아남은 이의 다음 걸음으로 맺는다.`);
    else if (e.type === 'annihilation') lines.push('모든 진영이 소멸했다. 성배는 주인을 얻지 못한 채 가라앉는다. 감독관의 시점 또는 도시의 새벽으로 담담히 맺는다.');
    else lines.push('플레이어의 전쟁은 여기서 끝났다. 감독관·교회의 처우 또는 마지막 순간을 서술한다.');
    lines.push('엔딩 서술 후에는 더 이상 선택지를 제시하지 않는다.');
    return lines;
}
