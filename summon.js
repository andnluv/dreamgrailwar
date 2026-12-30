// 신규 채팅의 소환 대기 → 파트너 확정 → 다른 진영 편성
import { validatePartner } from './partner.js';
import { MASTERS, PAIRS, WAR_LABEL, assignMasters, generateNpcMaster } from './masters.js';
import { REGULAR, candidates } from './pool.js';
import { PRESETS, generateRoster, toCamps, className, dname, identity } from './roster.js';
import { aiPick, summonZone } from './decisions.js';
import { initWar } from './loop.js';
import { GW_OPEN, GW_CLOSE, DIRECTIVE, buildPanel, closing, sceneLines } from './panel.js';
import { josa, buildMenu, playerCamp, WISH, ZONES } from './engine.js';
import { WAR_TYPES, isOutsider, partnerClasses } from './special.js';

export const KEYWORDS = ['명예','충성','보호','구원','탐구','야망','복수','쾌락','자유','의무'];
// 소실된 원작 마스터 궁합표를 대신하는 시뮬레이션용 가설. 공식 프로필에 쓰지 않는다.
const profiles = {
    kiritsugu:'NG 구원 의무', tokiomi:'LN 명예 탐구', kayneth:'LN 명예 야망', waver:'NG 탐구 자유',
    ryuunosuke:'CE 쾌락 탐구', kirei:'LE 탐구 쾌락', kariya:'CG 보호 복수', shirou:'NG 구원 보호',
    rin:'LG 의무 탐구', bazett:'LN 충성 의무', sakura:'NG 보호', souichirou:'NN 충성', illya:'CN 복수 자유',
    leo:'LN 의무 명예', dan:'LN 명예 충성', ranrukun:'CN 자유', shinji:'CN 야망', alice:'NN 자유',
    julius:'LN 충성 의무', rani:'LN 탐구', gordes:'LN 야망 명예', darnic:'LE 야망 탐구', fiore:'LG 보호 의무',
    celenike:'CE 쾌락', roche:'NN 탐구', caules:'NG 보호 자유', hyouma:'NE 야망', kairi:'CN 자유 보호',
    shirokoto:'LG 구원', tine:'LG 의무 보호', ayaka:'NG 자유', dris:'LN 명예', francesca:'CE 쾌락 탐구',
    manaka:'CN 자유', kohaku:'NN 복수',
};
export function masterPool(persona, policy, rng = Math.random) {
    const list = policy === 'npc-only' ? [] : Object.entries(MASTERS).map(([key, m]) => {
        const [code, ...keywords] = profiles[key].split(' ');
        const war = PAIRS.find(row => row[3] === key)?.[2];
        const align = [{L:'Lawful',N:'Neutral',C:'Chaotic'}[code[0]], {G:'Good',N:'Balanced',E:'Evil'}[code[1]]];
        return { kind:'canon', key, name:m.ko, en:m.en, war, warLabel:WAR_LABEL[war], align, temperament:keywords.join(' ') };
    });
    for (let i = 0; i < 6; i++) {
        const m = generateNpcMaster(persona, rng, new Set(list.map(x => x.name)));
        list.push({ ...m, align: [null, persona?.align?.[1] ?? 'Balanced'] });
    }
    return list;
}

export function weight(p, c) {
    return [0, 1].reduce((w,i) => p?.align?.[i] && p.align[i] === c.align?.[i] ? w * 2 : w, 1);
}
function draw(pool, p, rng) {
    const weights = pool.map(c => weight(p, c));
    let n = rng() * weights.reduce((a,b) => a + b, 0);
    const i = weights.findIndex(w => (n -= w) < 0);
    return pool[i < 0 ? pool.length - 1 : i];
}

/** 지정 소환할 클래스. 이레귤러 참전은 엑스트라 클래스를 따로 고른다 */
const summonClassOf = o => isOutsider(o) ? o.summonExtra ?? partnerClasses(o)[0] : o.summonClass;
export function servantPool(servants, o) {
    // 파트너 후보와 상대 진영의 모드를 분리한다. 고정·직접 선택은 남은 클래스에 적용한다.
    const classes = partnerClasses(o);
    const pool = candidates(servants, o).filter(s => classes.includes(s.cls));
    if (o.method === 'catalyst') return pool.filter(s => s.no === Number(o.catalyst));
    // 다른 진영에 직접 지정한 인물은 내 파트너로 뽑지 않는다.
    const taken = new Set(picked(servants, o, o.method === 'class' ? summonClassOf(o) : null).filter(x => x.servant).map(x => identity(x.servant)));
    return pool.filter(s => !taken.has(identity(s)) && (o.method !== 'class' || s.cls === summonClassOf(o)));
}
/** 직접 선택한 [클래스, 서번트]. 정규전에서 내 파트너와 같은 클래스의 지정은 쓰이지 않으므로 뺀다 */
function picked(servants, o, own) {
    if (o.mode !== 'select') return [];
    return REGULAR.filter(cls => o.picks?.[cls] != null && (isOutsider(o) || cls !== own))
        .map(cls => ({ cls, servant: candidates(servants, o).find(s => s.cls === cls && s.no === Number(o.picks[cls])) }));
}
/** 내 파트너와 클래스가 겹쳐 이번 전쟁에 넣지 않는 지정을 알리는 말. 없으면 빈 배열 */
export function skippedPick(servants, o, partner) {
    if (o.mode !== 'select' || !partner?.cls || isOutsider(o) || o.picks?.[partner.cls] == null) return [];
    const s = servants.find(x => x.cls === partner.cls && x.no === Number(o.picks[partner.cls]));
    return !s || s.no === partner.no ? [] : [`내 파트너가 ${className(partner.cls)}${josa(className(partner.cls), '라', '이라')} ${className(partner.cls)}로 지정한 ${dname(s)}${josa(s.ko || s.name, '는', '은')} 이번 전쟁에 나오지 않습니다.`];
}
/** 직접 선택이 후보를 벗어나거나 같은 인물끼리 겹치면 소환을 시작하기 전에 알린다 */
function checkPicks(servants, o, partner) {
    const seen = new Map(partner?.name ? [[identity(partner), '내 파트너']] : []);
    for (const k of o.bot?.same ?? []) if (k.startsWith('s:')) seen.set(k.slice(2), '내 파트너');
    for (const { cls, servant } of picked(servants, o, partner?.cls)) {
        if (!servant) throw new Error(className(cls) + ' 지정이 후보 범위를 벗어났습니다. 다시 골라 주세요.');
        const who = seen.get(identity(servant));
        if (who) throw new Error(`${className(cls)}${josa(className(cls), '로', '으로')} 지정한 ${dname(servant)}${josa(servant.ko || servant.name, '는', '은')} ${who}${josa(who, '와', '과')} 같은 인물입니다. 둘 중 하나를 바꿔 주세요.`);
        seen.set(identity(servant), className(cls) + ' 지정');
    }
}

export async function choose(pool, p, text, generate, rng = Math.random) {
    if (!pool.length) throw new Error('소환 후보가 없습니다. 풀과 지정 조건을 확인하세요.');
    if (pool.length === 1) return { choice:pool[0], source:'fixed', reason:'지정 조건에 맞는 유일한 후보' };
    let fallback = 'off';
    if (generate) {
        const available = [...pool], shortlist = [];
        while (available.length && shortlist.length < 10) {
            const c = draw(available, p, rng);
            shortlist.push(c);
            available.splice(available.indexOf(c), 1);
        }
        const result = await aiPick(shortlist, p, text, generate);
        if (result.choice) return result;
        if (result.source === 'stopped') throw Object.assign(new Error('소환을 멈췄습니다. 다시 입력하면 소환합니다.'), { stopped: true });
        fallback = result.source;
    }
    const choice = draw(pool, p, rng);
    const matches = Math.log2(weight(p, choice));
    return { choice, source:'weighted', fallback, reason: matches ? '성향 ' + matches + '개 축 일치에 따른 가중 추첨' : '소환 후보 중 추첨' };
}

/** 소환 전에 이미 정해진 내 파트너. 궁합 소환처럼 아직 모르면 null */
function botEntry(b) {
    return { no:'bot-'+b.id, botId:b.id, cls:b.profile.cls, name:b.profile.name, align:b.profile.align, tags:[], rarity:3 };
}
const knownPartner = (o, pool) => o.playerRole !== 'master' ? o.persona : o.bot ? botEntry(o.bot) : o.method === 'catalyst' ? pool[0] : o.method === 'class' ? { cls: summonClassOf(o) } : null;
/** 소환 준비를 마쳤을 때 미리 알릴 말 */
export const prepareWarnings = ({ setup }, servants) => skippedPick(servants, setup, knownPartner(setup, setup.method === 'catalyst' ? servantPool(servants, setup) : []));
const escapeHtml = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function prepare(o, servants) {
    const role = o.playerRole;
    const persona = o.persona?.type === role ? structuredClone(o.persona) : null;
    validatePartner(o.bot, o);
    const setup = { ...o, persona, ...(o.bot && { bot:structuredClone(o.bot) }) };
    const master = role === 'master';
    if (!master && persona?.cls && !REGULAR.includes(persona.cls) && !isOutsider(o))
        throw new Error(className(persona.cls) + ' 페르소나는 이레귤러로 참전할 때만 쓸 수 있습니다. 전쟁 유형을 바꾸거나 페르소나의 클래스를 다시 저장하세요.');
    const pool = master && !o.bot ? servantPool(servants, setup) : [];
    if (master && !o.bot && !pool.length) throw new Error('소환 조건에 맞는 후보를 선택하세요.');
    checkPicks(servants, setup, knownPartner(setup, pool));
    const how = o.bot ? '기존 봇 · ' + o.bot.profile.name : o.method === 'catalyst' ? '촉매 · ' + dname(pool[0]) :
        o.method === 'class' ? className(summonClassOf(o)) + ' 지정 (궁합 소환)' : '촉매 없음 (궁합 소환)';
    const who = master ? (persona?.name || '무명') + ' · 회로 ' + (persona?.circuits || 'C') :
        (persona?.cls ? className(persona.cls) : '클래스 무작위') + ' · ' + (persona?.name || '무명');
    const hint = master ? '영창, 촉매를 놓는 행동, 소원 등을 자유롭게 입력하세요.' : '부름에 응답하는 말이나 행동을 자유롭게 입력하세요.';
    const lastPanel = GW_OPEN + '<div class="gw-panel gw-prelude"><div class="gw-head">⟦ 소환 준비 ⟧</div><div class="gw-r gw-me"><b>' +
        (master ? '마스터' : '나') + '</b> ' + escapeHtml(who) + '</div>' +
        (master || o.bot ? '<div class="gw-r">소환 방식 · ' + escapeHtml(how) + '</div>' : '') +
        (WAR_TYPES[o.warType] && o.warType !== 'standard' ? '<div class="gw-r">전쟁 유형 · ' + WAR_TYPES[o.warType] + (isOutsider(o) ? ' · 내가 이레귤러' : '') + '</div>' : '') +
        '<div class="gw-hint">' + hint + '</div></div>' + GW_CLOSE;
    return { v:3, setup, player:{role, campId:null}, lastPanel, resultPrompt:'[소환 대기] 아직 계약과 판정이 이루어지지 않았다. 소환 결과를 임의로 정하지 않는다.' };
}

/** 페르소나에 적은 소환 촉매. 이야기에만 쓰며, 누구를 부를지는 소환 방식이 정한다 */
function relicLine(o, isMaster, relic, partner) {
    if (!relic) return [];
    const it = JSON.stringify(String(relic).slice(0, 500));
    if (!isMaster) return ['[소환 촉매] 소환자가 이 서번트를 부르려고 쓴 촉매는 ' + it + '. 소환 장면에 이 촉매를 등장시킨다. 촉매만으로 진명을 밝히거나 다른 진영이 알게 하지 않는다.'];
    return ['[소환 촉매] 플레이어가 소환진에 놓은 유물은 ' + it + '. ' + (o.method === 'catalyst' ?
        '실제로 소환된 ' + (partner.ko || partner.name) + '의 유물로 다루고, 어울리지 않으면 유물의 내력을 자세히 설명하지 않는다.' :
        '이 유물이 누구를 부를지 정한 것은 아니다. 궁합으로 응한 서번트가 유물의 주인이라고 쓰지 않는다.')];
}

/** 소환할 때 적은 글에 장소가 있으면 그 구역에서 시작한다. 중립인 교회에서는 시작하지 않는다 */
export function placeSummon(st, text, byNo, rng) {
    const P = playerCamp(st), zone = summonZone(text);
    if (!zone || zone === P.zone || ZONES.find(z => z.id === zone).neutral) return;
    P.zone = zone;
    st.pending.menu = buildMenu(st, rng);
    st.lastPanel = buildPanel(st, byNo, null);
}

export async function start(o, servants, text, generate, detail, rng = Math.random) {
    const role = o.playerRole;
    validatePartner(o.bot, o);
    if (o.bot) checkPicks(servants, o, knownPartner(o, []));
    const isMaster = role === 'master';
    const p = o.persona?.type === role ? o.persona : null;
    const player = { role, campId: role === 'supervisor' ? null : 'c1' };
    if (role === 'supervisor') checkPicks(servants, o, null); // 소환 준비 없이 바로 시작한다
    let partner, master, result;
    if (isMaster) {
        result = o.bot ? { choice:botEntry(o.bot), source:'bot' } : await choose(servantPool(servants, o), p, text, generate, rng);
        partner = result.choice;
        master = { kind:'player', name:p?.name, specialty:p?.specialty, wish:p?.wish };
    } else if (role === 'servant') {
        const b = o.bot?.profile;
        result = b ? { choice:{ kind:'bot', name:b.name, align:b.align, circuits:b.circuits, specialty:b.specialty, wish:b.wish }, source:'bot' } : await choose(masterPool(p, o.masterPolicy, rng), p, text, generate, rng);
        master = result.choice;
        partner = { no:null, name:p?.name || '오리지널 서번트', cls:p?.cls || partnerClasses(o)[Math.floor(rng()*partnerClasses(o).length)] };
    }
    const { roster, warnings, ruler } = generateRoster(servants, { ...o, partner, rng });
    if (!roster.some(s => s.no != null && s !== partner && s.no === Number(o.picks?.[partner?.cls]))) warnings.push(...skippedPick(servants, o, partner));
    const others = roster.slice(partner ? 1 : 0);
    // 후유키 4차·5차 구성은 마스터 랜덤이어도 원작 쌍을 그대로 쓴다.
    const policy = o.masterPolicy === 'npc-only' ? 'npc-only' : o.mode === 'fixed' || o.masterPolicy === 'canon' ? 'canon' : 'random';
    const masters = assignMasters(others, {
        war:o.mode === 'fixed' ? PRESETS[o.preset]?.war : null, policy, rng,
        reserved:[...(master?.key ? [master.key] : []), ...(o.bot?.same ?? []).filter(k => k.startsWith('m:')).map(k => k.slice(2))],
        canonNames:master?.kind === 'bot' ? [] : undefined, names:master?.name ? [master.name] : [],
    });
    if (partner) masters.unshift(master);
    const camps = toCamps(roster, masters);
    if (role === 'servant') camps[0].servantPlayer = true;
    if (o.warType === 'irregular') camps.at(isOutsider(o) ? 0 : -1).contractKind = 'irregular';
    const selected = [...roster, ruler].filter(s => s?.no != null);
    const failed = await detail?.(selected.filter(s => !s.botId));
    if (failed?.length) warnings.push('상세 정보 ' + failed.length + '건을 받지 못해 기본 능력치를 사용합니다.');
    const byNo = new Map(selected.map(s => [s.no, s]));
    const st = initWar({ camps, player, byNo, persona:p, bot:o.bot, rng, rosterMode:o.mode, classTendency:o.classTendency,
        warType:o.warType, rulerEntry:ruler, black:o.black });
    // 활성 진영만 보관한다. 풀을 갱신하거나 다른 기기로 옮겨도 확정된 인물을 유지한다.
    st.entries = structuredClone(selected);
    st.options.mixedMasters = policy === 'random';
    if (partner) {
        placeSummon(st, text, byNo, rng);
        const method = o.bot ? 'bot' : isMaster ? o.method || 'none' : 'response';
        const methodKo = { bot:'지정한 파트너로', none:'촉매 없이', catalyst:'촉매로', class:'클래스를 지정해', response:'부름에 응해' }[method];
        const cls = className(partner.cls);
        const catalystNote = method === 'class' ? cls + ' 클래스 지정, 촉매 없음' : methodKo;
        const { choice, ...meta } = result;
        st.summon = { ...meta, method, methodKo, catalystNote, text };
        st.summon.lines = [...DIRECTIVE, '[전쟁 개막 — 1일차 아침]',
            '소환은 1일차 해 뜰 무렵에 이루어진다. 앞의 장면이 밤이면 소환을 마치는 사이에 날이 밝아 온다. 창이 없는 곳이면 바깥의 빛이나 소리, 시각으로 아침임을 알린다.',
            o.bot ? (isMaster ? '[서번트 소환] 플레이어는 마스터이고 소환된 서번트는 ' + cls + ' ' + JSON.stringify(partner.name) + '. 플레이어는 진명을 안다.' :
                '[부름에 응답] 플레이어는 ' + cls + ' 서번트. 소환자는 계약 마스터 ' + JSON.stringify(master.name) + '.') :
            isMaster ? '[서번트 소환] ' + methodKo + ' 소환한 파트너는 ' + cls + ' ' + (partner.ko || partner.name) + '. 플레이어는 그 진명을 안다.' :
                '[부름에 응답] 방금 말하거나 행동한 플레이어가 소환된 서번트 ' + cls + josa(cls,'다','이다') + '. 소환자는 마스터 ' + master.name + josa(master.name,'다','이다') + '. 마스터가 자신의 이름을 밝히며 부름에 응한 서번트에게 답한다. 마스터가 자신을 ' + cls + josa(cls,'라고','이라고') + ' 소개하지 않는다.',
            ...(o.bot ? [o.bot.keep ? '원래 호칭과 거리를 지켜 계약에 반응한다. 아는 상대에게 새로 자기소개하거나 이름을 묻지 않는다.' : '처음 대면한 두 사람이다.'] :
                [...relicLine(o, isMaster, p?.story?.relic, partner), '궁합 참고 자료(직접 인용하지 않는다) ' + JSON.stringify(result.reason)]),
            '직전 입력을 이어 소환의 반응과 현현, 파트너의 첫 대사까지 쓴다. 계약에 대한 플레이어의 답을 대신 쓰지 않는다. 다른 진영을 언급하지 않는다. 다음 구간으로 넘어가거나 판정하지 않는다.',
            o.bot ? '파트너 고유의 태도와 말투로 반응하고 플레이어의 선택을 기다린다.' : '파트너가 플레이어의 이름이나 뜻을 묻는 대목에서 끝맺는다.',
            ...(isMaster && !o.bot ? ['플레이어가 마술을 안다고 단정하지 않는다. 플레이어 설정이나 말에서 마술을 모르는 사람으로 보이면 소환을 뜻밖의 일로 다루고, 파트너가 성배전쟁과 계약을 쉬운 말로 알려 준다.'] : []),
        ];
        st.resultPrompt = summonPrompt(st, byNo);
        if (result.source === 'weighted' && result.fallback !== 'off') warnings.push('소환할 상대를 고르는 AI의 답을 ' + ({ timeout:'제때 받지 못해', invalid:'읽을 수 없어' }[result.fallback] ?? '받지 못해') + ' 성향에 맞춰 추첨했습니다.');
    }
    return { st, warnings };
}

/** 소환 장면의 지침. 장소와 선택지는 첫 입력에 따라 바뀌므로 그때그때 붙인다 */
const summonPrompt = (st, byNo) => [...st.summon.lines, ...sceneLines(st, byNo), ...closing()].join('\n');

/** 소환 장면을 지우고 첫 입력을 다시 보냈을 때 쓴다. 이미 계약한 파트너로 소환 장면을 다시 서술하게 하고, 새로 적은 장소가 있으면 그 구역으로 옮긴다 */
export function resummon(st, text, rng = Math.random) {
    if (st.war?.turn !== 0 || !st.summon?.lines) return false;
    const byNo = new Map(st.entries.map(s => [s.no, s]));
    for (const m of st.pending.menu) if (m.topic === 'wish') m.desc = st.bot?.keep ? '이번 계약에서 바라는 것을 말한다' : WISH; // 지운 대화에서 바뀐 문구를 되돌린다
    placeSummon(st, text, byNo, rng);
    st.summon.text = text;
    st.resultPrompt = summonPrompt(st, byNo);
    st.lastPanel = buildPanel(st, byNo, { summoned: true });
    return true;
}
