// 꿈의 성배전쟁 — 한 판의 생성·진행 글루 (순수 로직, DOM 비의존)
import { classify, declined, hangul, plainAction, refuses } from './decisions.js';
import * as E from './engine.js';
import { initRelations, initTrust } from './relations.js';
import { initSpecial } from './special.js';
import { initBlack } from './black.js';
import { renameWeakness, weaknessFor } from './weakness.js';
import { recordTurn } from './recap.js';
import { buildPanel, buildOpeningPrompt, buildResultPrompt, sceneLines, together, closing, freeLength, DIRECTIVE, SCENES_RE } from './panel.js';

// 전각 숫자와 문장 부호를 반각으로 읽는다. 글자 수는 바뀌지 않는다.
const halfWidth = s => s.replace(/[！-～]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replaceAll('、', ',').replaceAll('。', '.');
// 숫자 뒤에서 수량이나 시간을 뜻하는 말. '시내'나 '기척'처럼 같은 글자로 시작하는 낱말은 걸리지 않게 낱말 끝까지 본다.
const unit = (words, tails = '') => '(?:' + words + ')(?:' + tails + ')?(?=[\\s.,!?~…]|$)';
const COUNT = new RegExp('^(?:' + unit('명|마리|구간|개월|주일|층|초|년|획|퍼센트|%', '[이가은는을를의도만과]|에서?|에게|한테|이서|으로|까지|부터|이나|정도|쯤|씩|동안|째|뿐') +
    '|' + unit('분|시|일|개|조|기', '만|까지|부터|이나|정도|쯤|씩|동안|째|의') + '|' + unit('분간|초간|일간|년간') + ')');
// 직접 행동이 아닌 번호 뒤에서는 다른 뜻으로도 쓰이는 낱말까지 수량으로 본다.
const WIDE = new RegExp('^(?:(?:대|vs\\.?)\\s*\\d|' + unit('시간|분|시|일|개|대|조|기|배|차|차전|차례|라운드|세트|가지|미터|진영|사람|단계|걸음|살|군데|곳|주년|월', '[이가은는을를만과]|에|으?로|까지|부터|이나|정도|쯤|씩|동안|째|간|의') + ')', 'i');
const ASKING = /어떻게|얼마|설명|무슨|뭐|왜(?![가-힣])|언제(?!나)|어때|까\s*$|면\s.*[나니냐]\s*$/;
const ANYHOW = /(?:어떻게|얼마|무슨|뭐|언제|누구|누가)(?:\S*|(?:\s\S+){1,2}?)(?:든지?|라도|[어아여해]도|까지나)(?=[\s.,!~…]|$)/g; // '어떻게든', '무슨 일이 있어도'는 묻는 말이 아니다
const past = t => /ᆻ\s*[ᄃᄋᄂᄉᄌ]/.test(t.normalize('NFD').replace(/(?:이|게)ᆻ/g, '')); // '2번 공격당했다', '3번 졌다'는 횟수다. 있다와 겠다는 지난 일이 아니다
// '도망치지 않고 싸운다'는 고른 행동을 꾸미는 말이다. '쓰지 않고', '하지 말고'는 번호를 거절하는 말일 수 있어 남긴다.
const MANNER = /(?<![가-힣])(?!고르지|선택하지|누르지)[가-힣]{2,}지\s*(?:않고|않은 채|말고)(?=\s)/g;
const TIMES = /^\s*(?:(?:다|모두|전부|내리|중에?)(?=\s)|(?:성공|실패|승리|패배)(?=[\s.,!~…]|$))/;
// 번호를 늘어놓는 말: '3... 2... 1', '3! 2! 1!', '1~3', '1/2', '1 또는 2'
const LISTED = /^(?:\s*번)?(?:\s*[~∼〜/\-–—]\s*\d|(?:이나|이랑|나|랑|과|와|또는|혹은|아니면|or|\s)+\d{1,2}\s*(?:번|[이가은는]\s|[.,!?~…]|중|$)|[\s.,!?~…]+\d{1,2}\s*(?:[.,!~…]|$))/;
// 번호를 고쳐 말한 것: '1, 아니 2번으로', '1번으로 할게. 아니 2번', '3번 말고 4번'
const FIXED = '(?:아니(?:다|야|지|라|고|요)?|아냐|잠깐|취소|정정|말고|대신)[\\s.,!~…]*(?:그냥\\s*|역시\\s*|그럼\\s*)?\\d{1,2}\\s*(?=번(?!이나|째)|[.,!~…]|으?로(?=[\\s.!]|$)|$)';
const FIXED_NOW = new RegExp('^(?:\\s*번)?(?:으?로)?[\\s.,!?~…]*' + FIXED), FIXED_LATER = new RegExp('(?:^|[\\s.,!?~…])' + FIXED);
// 영어, 일본어, 중국어에서 번호가 아니라 수량이나 비교로 읽을 말과, 번호 뒤에 붙는 말
const FOREIGN_COUNT = /^(?:(?:v|vs|against|on|of|to|or|and|more|other|is|are|was|were|days?|nights?|hours?|minutes?|seconds?|weeks?|months?|years?|times|people|persons?|men|women|steps?|servants?|masters?|enemies|teams?|camps?)(?![a-z])|[人日時分回つ騎体組対年階個个天次位名])/i;
const FOREIGN_PICK = /^(?:[番号號](?![目手])\s*)?(?:(?:で|に|を|が)(?=[\s.,!~…]|$|する|します|決|選|お願|頼|いい|行)[^\s.,!~…]*|(?<=[番号號]\s*)(?=[\s.,:!~…]|$))/;
const PICKED = /^(?:으로|로)(?=[\s.,!~…]|$)|^을(?=\s)|^(?:이요|이에요|이야|이다|입니다|요|임|할게|할래|하자|하겠|선택|고를|고른|골라|갈게|가자|간다)|^이(?=\s*(?:좋|낫))/;

/**
 * 입력 맨 앞의 선택지 번호 → { id, rest }. "3", "3번으로 할게", "3, 공격", "[3]"은 번호이고 "2 대 1은 비겁해", "3번 말고"는 대화다.
 * free는 직접 행동의 번호다. 그 뒤의 글은 행동 내용이므로 거절이나 질문이 섞여도 번호로 읽는다.
 * 번호를 고쳐 말했으면 어느 쪽인지 다시 묻도록 { again: true }를 돌려준다.
 */
function readChoice(text, free = null) {
    const raw = String(text ?? '').trim(), s = halfWidth(raw);
    const m = s.match(/^[\[(]?\s*(?:#|no\.|option|choice|选|選)?\s*(\d{1,2})(?!\d)(\s*)/i);
    if (!m) return null;
    const after = s.slice(m[0].length), own = Number(m[1]) === free;
    // 번호 바로 뒤의 한 절이 그 선택을 거절하거나 묻는 말이면 고른 것이 아니다.
    const unsure = t => { const [, first, end] = t.match(/^([^.,!?~…\n]*)([^]?)/); return end === '?' || refuses(first.replace(MANNER, '')) || ASKING.test(first.replace(ANYHOW, '')) || past(first); };
    // n은 번호에 딸린 글자 수다. 나머지는 직접 행동의 내용이 된다.
    const take = n => ({ id: Number(m[1]), rest: raw.slice(m[0].length + n).replace(/^[\s.,:!~…]+/, '') });
    if (!after || /^[\])]/.test(after)) return take(1);
    const tail = s.slice(m[0].trimEnd().length);
    if (FIXED_NOW.test(tail) || (!own && FIXED_LATER.test(tail))) return { again: true };
    if (LISTED.test(tail) && !(own && /^\s/.test(tail) && !/^\s*[~∼〜]/.test(tail))) return null;
    if (after[0] === '번') {
        const t = after.slice(1);
        if (/^\s*(?:째|이나|씩|쯤|만(?:에|\s)|정도|이상|이하|넘|더\s|연속|말고|빼고|대신|아니|싫|\?)/.test(t)) return null;
        if (own && /^[\s.,:!~…]/.test(t)) return take(1);
        if (/\d\s*번/.test(t) || (+m[1] > 1 && TIMES.test(t)) || unsure(t)) return null; // 여러 번호를 견주는 말도 고른 것이 아니다
        if (!t || /^[\s.,:!~…\])]/.test(t)) return take(1);
        const said = t.match(PICKED)?.[0];
        return said ? take(1 + said.length) : null;
    }
    const picked = after.match(FOREIGN_PICK)?.[0];
    if (picked != null) {
        const first = after.match(/^[^.,!~…\n]*/)[0];
        if (own && /^[番号號][\s.,:!~…]/.test(after)) return take(1);
        return /[?不别別]|ない|ません|以外|か$/.test(first) ? null : take(picked.length);
    }
    if (/^[.,:!~…]/.test(after)) return !own && /^[.,:]\s*\d/.test(after) ? null : take(0);
    if (/^(?:으로|로)(?=\s*(?:할|하|갈|가|간|고|골|선|택|부탁|[.,!~…]|$))/.test(after)) return unsure(after) ? null : take(after.match(/^으?로/)[0].length);
    if (!m[2] || /^(?:\?|정도|쯤|이상|이하)/.test(after) || COUNT.test(after)) return null;
    return own || !(/^\d/.test(after) || WIDE.test(after) || FOREIGN_COUNT.test(after) || unsure(after)) ? take(0) : null;
}
export const parseChoice = (text, free) => readChoice(text, free)?.id ?? null;
const freeId = st => st.pending.menu.find(m => m.type === 'free')?.id;

/** camps에 런타임 필드를 채워 전쟁 상태를 만든다. special은 전쟁 유형과 중립 룰러 { warType, rulerEntry }, black은 시험용이다 */
export function initWar({ camps, player, byNo, persona = null, bot = null, rng = Math.random, rosterMode = 'random', classTendency = true, ...special }) {
    const out = camps.map(c => {
        const entry = byNo.get(c.servantNo) ?? { cls: c.cls, rarity: 3, tags: [], align: [null, null] };
        const sheet = c.servantPlayer && persona?.type === 'servant' ? persona : entry.botId && bot?.id === entry.botId ? bot.profile : null;
        const cc = E.initCamp(c, entry, rng, sheet ? { personaServant: E.personaToServant(sheet) } : {});
        if (sheet?.align) cc.align = sheet.align;
        cc.weaknessList = sheet ? (sheet.weaknesses ?? []).filter(Boolean) : weaknessFor(entry).map(w => w.t);
        if (c.master?.kind === 'player' && persona?.type === 'master') {
            cc.master.name = persona.name || null;
            cc.master.circuits = persona.circuits || 'C';
        }
        return cc;
    });
    const st = E.newWarState(out, { player, rosterMode, classTendency });
    st.persona = persona;
    if (bot) st.bot = structuredClone(bot);
    initSpecial(st, special, rng);
    E.markClasses(st);
    E.startWar(st, rng);
    initBlack(st, rng, special.black);
    st.resultPrompt = buildOpeningPrompt(st, byNo);
    st.lastPanel = buildPanel(st, byNo, null);
    return st;
}

const note = t => [...DIRECTIVE, '', t, ...closing()].join('\n');

/**
 * 사용자 입력 처리. handled=false면 확장은 개입하지 않는다(전쟁 미진행/종료 상태 포함).
 * retry면 고를 수 없는 번호를 적은 것이다. 상태를 바꾸지 않았으므로 AI에게 보내지 않고 다시 고르게 한다.
 */
export function handleSend(st, text, byNo, rng = Math.random, direct = null) {
    if (!st || st.war.ended) return { handled: false };
    const choice = readChoice(text, freeId(st));
    if (choice?.again) return { handled: true, retry: true, error: '번호를 고쳐 적어 실행하지 않았습니다. 원하는 번호 하나만 다시 입력해 주세요.' };
    // '3번, 보구는 쓰지 않는다'처럼 고른 행동을 하지 않겠다고 적었으면 고른 것이 아니다.
    const said = st.pending.menu.find(m => m.id === choice?.id);
    // 세 자리가 넘는 수만 적은 것도 없는 번호를 고른 것으로 본다.
    const n = /^\d{3,}번?$/.test(halfWidth(String(text ?? '').trim())) ? Infinity : choice && !(said && choice.rest && declined(choice.rest, said.type)) ? choice.id : null;
    if (n == null) {
        const numeric = /^[\[(]?\s*\d{1,2}(?!\d)/.test(halfWidth(String(text ?? '').trim()));
        // 기존 인연의 계약 질문은 자유 대화 후에도 같은 선택지로 남긴다.
        if (st.bot) st.botDetail = true;
        for (const m of st.pending.menu) if (m.topic === 'wish' && !st.bot?.keep) m.desc = '파트너와 이야기를 더 나눈다';
        st.resultPrompt = note(['[자유 입력] 플레이어가 선택지 대신 자유롭게 행동·대화한다. 시간은 흐르지 않았고 판정은 없다. 전투·정보 공개·생사 같은 확정되지 않은 결과를 만들지 말 것. 판정이 필요한 행동은 시작하기 직전에서 멈춘다.', ...together(st, byNo), ...sceneLines(st, byNo)].join('\n'));
        st.lastPanel = buildPanel(st, byNo, null);
        return { handled: true, free: true, ...(numeric && { notice: '번호 선택이 아니라 대화로 처리했습니다. 행동을 고르려면 번호를 맨 앞에 적으세요.' }) };
    }
    const when = { day: st.war.day, phase: st.war.phase };
    const snap = JSON.stringify({ ...st, bot: undefined, entries: undefined, prevSnap: undefined, resultPrompt: undefined, lastPanel: undefined });
    const alive = [...st.camps, st.ruler].filter(c => c?.alive).map(c => c.id);
    const res = E.takeTurn(st, direct?.action ?? n, rng);
    if (!res.ok) return { handled: true, retry: true, error: res.error };
    st.prevSnap = snap;
    if (st.bot) st.botDetail = res.action?.type === 'talk';
    st.direct = direct;
    res.fallen = alive.filter(id => !E.campById(st, id).alive);
    if (direct) res.direct = direct;
    res.said = direct ? direct.text : choice.rest; // 번호 뒤에 덧붙인 대사와 서술
    recordTurn(st, res);
    st.resultPrompt = buildResultPrompt(st, res, byNo, when);
    st.lastPanel = buildPanel(st, byNo, res);
    return { handled: true, res };
}

/** 직전 구간 되돌리기 (1단계). 성공하면 새 상태 객체 반환, 기록이 없거나 손상되었으면 null */
export function undoTurn(st, byNo) {
    if (!st?.prevSnap) return null;
    try {
        const prev = JSON.parse(st.prevSnap);
        if (!prev.war || !prev.camps.length || !prev.pending.menu) return null;
        if (st.bot) prev.bot = st.bot;
        upgrade(prev, byNo);
        if (!prev.entries && st.entries) prev.entries = st.entries;
        prev.resultPrompt = note('[되돌림] 직전 구간이 취소되었다. 같은 시점에서 선택을 다시 기다린다. 장면만 유지한다.');
        prev.lastPanel = buildPanel(prev, byNo, null);
        return prev;
    } catch { return null; }
}

// 저장된 행동 번호와 판정을 유지하고 누락된 마지막 선택지만 덧붙인다.
export function upgrade(st, byNo) {
    if (!st?.war) return st;
    st.resultPrompt = freeLength(st.resultPrompt);
    E.markClasses(st);
    [...(st.camps ?? []), st.ruler].forEach(renameWeakness);
    if (st.v >= 4) return st;
    // v4: 진행 중인 전쟁은 성향으로 계산한 신뢰와 원작 인연을 뺀 우호도 0에서 이어 간다.
    initRelations(st);
    st.relations = {};
    initTrust(st);
    const old = st.v;
    st.v = 4;
    if (old >= 3) return st;
    const selected = st.camps.filter(c => c.servantNo != null).map(c => byNo.get(c.servantNo));
    if (selected.length && selected.every(Boolean)) st.entries = structuredClone(selected);
    if (st.war.ended) {
        st.pending = { encounter:null, menu:[] };
        if (st.war.ended.type === 'time_up') {
            st.war.phase = 3;
            st.resultPrompt = st.resultPrompt?.replace('지금은 14일차 아침','지금은 14일차 심야');
        }
    } else st.pending.menu = E.withDirect(st.pending.menu);
    const log = st.lastPanel?.match(/<details class="gw-log">[\s\S]*?<\/details>/)?.[0] ?? '';
    st.lastPanel = buildPanel(st, byNo).replace(/(?=<div class="gw-(?:menu|warn|end)")/, () => log);
    return st;
}

const STOPPED = 'AI 판단을 멈췄습니다. 시간은 흐르지 않았으니 다시 입력해 주세요.';
/** 확장이 이미 알린 까닭을 AI가 옮겨 쓰지 않고 같은 장면을 잇게 한다 */
function hold(st, error) {
    st.lastPanel = st.lastPanel?.replace(SCENES_RE, '');
    st.resultPrompt = note('[입력 안내] ' + error + ' 이 안내는 확장이 이미 알렸으므로 옮겨 쓰지 않는다. 시간은 흐르지 않았다. 같은 장면에서 플레이어의 선택을 다시 기다리는 모습만 쓴다.');
}

/** 번호 없이 적은 글. 행동을 하겠다는 뜻이 분명하면 그 행동으로 판정하고, 나머지는 시간이 흐르지 않는 대화다 */
async function plainInput(st, text, byNo, generate, rng) {
    const others = E.otherActions(st), menu = [...st.pending.menu.filter(m => !m.hidden), ...others];
    const got = await plainAction(menu, text, generate, E.playerCamp(st)?.np.name, !!st.pending.encounter);
    if (got?.source === 'stopped') { hold(st, STOPPED); return { handled: true, error: STOPPED, stopped: true }; }
    if (!got?.id) {
        const out = handleSend(st, text, byNo, rng);
        if (got?.ask) out.notice = got.ask === 'risky' ? '대화로 이어 갑니다. 영주, 보구, 배신을 쓰려면 번호로 고르거나 직접 행동 번호 뒤에 적어 주세요.' : '둘 이상의 행동으로 읽혀 대화로 이어 갑니다. 행동하려면 하나만 적거나 번호를 보내 주세요.';
        return out;
    }
    const action = others.find(m => m.id === got.id), out = handleSend(st, String(got.id), byNo, rng, { ...got, text, ...(action && { action }) });
    if (out.res) out.notice = `"${out.res.action.desc.replace(/ \([^()]*\)$/, '')}"로 읽고 진행했습니다. 뜻과 다르면 [직전 구간 되돌리기]를 누르세요.`;
    return out;
}

export async function processInput(st, text, byNo, generate, rng = Math.random) {
    if (!st?.war || st.war.ended) return { handled:false };
    const choice = readChoice(text, freeId(st));
    if (!choice && !/^[\[(]?\s*\d/.test(halfWidth(String(text ?? '').trim()))) return plainInput(st, text, byNo, generate, rng);
    // 직접 행동의 번호는 구간마다 달라진다. 선택지보다 큰 번호 뒤에 글을 적었으면 직접 행동으로 읽는다.
    if (!choice || (choice.id !== freeId(st) && !(choice.id > freeId(st) && choice.rest))) return handleSend(st, text, byNo, rng);
    const body = choice.rest, others = E.otherActions(st);
    if (!body) return { handled: true, retry: true, error: `${freeId(st)}번 뒤에 할 행동을 적어 주세요.` };
    const decision = await classify([...st.pending.menu.filter(m => !m.hidden), ...others], body, generate, E.playerCamp(st)?.np.name);
    // 마력이 모자라거나 막혀서 못 하는 행동을 적었으면 까닭을 알리고 다시 고르게 한다.
    if (!decision.id && !decision.ask && decision.source !== 'stopped') {
        const off = [...st.pending.menu.filter(m => m.disabled)].map(m => ({ ...m, disabled: false })), hit = off.length && (await classify(off, body, null)).id;
        if (hit) return handleSend(st, String(hit), byNo, rng, { action: st.pending.menu.find(m => m.id === hit) });
    }
    if (!decision.id) {
        const error = decision.source === 'stopped' ? STOPPED :
            { risky: '영주, 보구, 배신을 쓰려는 뜻이 분명하지 않아 실행하지 않았습니다. 원하는 행동의 번호를 입력해 주세요.',
                mixed: '둘 이상의 행동으로 읽혀 실행하지 않았습니다. 하나만 적거나 원하는 행동의 번호를 입력해 주세요.' }[decision.ask] ??
            (decision.fallback !== 'none' && !hangul(body) ? 'AI의 답을 받지 못해 어떤 행동인지 읽지 못했습니다. 대화로 이어 갑니다. 행동하려면 번호로 골라 주세요.' :
                '지금 고를 수 있는 행동과 맞지 않아 대화로 이어 갑니다. 시간은 흐르지 않았습니다.');
        const talk = !decision.ask && decision.source !== 'stopped';
        hold(st, error);
        if (talk && st.bot) st.botDetail = true;
        if (talk) st.resultPrompt = note(['[자유 입력] 플레이어가 적은 행동에 맞는 판정이 없다. 시간은 흐르지 않았다. 말과 가벼운 행동에는 장면 안에서 답하고, 정보 공개나 휴전 같은 새 결과는 만들지 않는다.', ...together(st, byNo), ...sceneLines(st, byNo)].join('\n'));
        return { handled:true, error, stopped: decision.source === 'stopped' };
    }
    const action = others.find(m => m.id === decision.id);
    return handleSend(st, String(decision.id), byNo, rng, { ...decision, text:body, ...(action && { action }) });
}
