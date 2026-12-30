// 꿈의 성배전쟁 — 판정 엔진 (순수 로직, DOM·SillyTavern 비의존)
// 원칙: 숫자·생존·정보 공개는 엔진이 소유하고, LLM은 결과를 서술만 한다.
import { parseRank } from './pool.js';
import { relation, shiftRelation, initRelations, allied, allyOf, revealAlliance, canAlly, formAlliance, betray, pruneAlliances, jointAlly, initTrust, shiftTrust, trustMod, canTalk, canPlead } from './relations.js';
import { joinStep, takeSeat, refuge, rulerHere, watchMod, canAppeal, sanction, huntReward, rulerMove, awaitsJudgement, judgement, isIrregular } from './special.js';
import { arrange } from './choices.js';
import { blackStep, canTrace, canPurge, traceCore, purgeCore, PURGE_COST, flooded, corrupted, unveil } from './black.js';

export const PHASES = ['아침', '낮', '저녁', '심야'];

export const ZONES = [
    { id: 'downtown', name: '신도 시가지', expo: 3, mana: 0 },
    { id: 'residential', name: '주택가', expo: 2, mana: 0 },
    { id: 'academy', name: '학원 부지', expo: 2, mana: 0 },
    { id: 'riverside', name: '강변 공원', expo: 1, mana: 0 },
    { id: 'forest', name: '교외 숲', expo: 0, mana: 1 },
    { id: 'harbor', name: '항만 창고가', expo: 1, mana: 0 },
    { id: 'church', name: '교회(중립 구역)', expo: 0, mana: 0, neutral: true },
    { id: 'leyline', name: '지맥 거점', expo: 0, mana: 2 },
];
export const CLASS_KO = { saber: '세이버', lancer: '랜서', archer: '아처', rider: '라이더', caster: '캐스터', assassin: '어새신', berserker: '버서커', ruler: '룰러', avenger: '어벤저', moonCancer: '문캔서', alterEgo: '얼터에고', foreigner: '포리너', pretender: '프리텐더', shielder: '실더', beast: '비스트' };
export const ko = c => CLASS_KO[c] ?? c;
/** 진영 호칭. 정체를 모르는 이레귤러는 클래스 대신 이레귤러로 부른다 */
export const nameOf = c => c.contractKind === 'irregular' && c.trueNameLevel < 1 ? '이레귤러' : ko(c.cls) + (c.mark ? ' ' + c.mark : '');
/** 같은 클래스가 여럿이면 A, B를 붙여 구분한다. 플레이어 진영은 따로 부르므로 세지 않는다 */
export function markClasses(st) {
    const others = st.camps.filter(c => c.id !== st.player.campId);
    for (const c of others) {
        const same = others.filter(x => x.cls === c.cls);
        if (same.length > 1) c.mark ??= String.fromCharCode(65 + same.indexOf(c));
    }
}
export const josa = (w, a, b) => {
    const last = String(w).replace(/\([^()]*\)$/, '').trim().slice(-1);
    if (/[A-Z]/.test(last)) return /[MN]/.test(last) || (/[LR]/.test(last) && a !== '로') ? b : a; // 세이버 A와, 세이버 L과
    const ch = last.charCodeAt(0);
    if (ch < 0xAC00 || ch > 0xD7A3) return b;
    const f = (ch - 0xAC00) % 28;
    return f === 0 || (a === '로' && f === 8) ? a : b; // 받침 없음/ㄹ → a
};
export const zoneName = id => ZONES.find(z => z.id === id)?.name ?? id;
const zoneOf = id => ZONES.find(z => z.id === id);

const WOUND = ['부상 없음', '경상', '중상', '치명', '소멸'];
export const woundName = w => WOUND[Math.min(w, 4)];

// ---------- 난수 ----------
export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export const d20 = rng => 1 + Math.floor(rng() * 20);
export const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- 능력치 변환 ----------
export const CLASS_BASE = { // 근 내 민 마 행 보 (클래스 기본, 나무위키 클래스 문서 기준) — 패러미터 조회 실패 시 대체
    saber: [5, 4, 4, 3, 2, 4], lancer: [4, 3, 5, 2, 1, 4], archer: [3, 3, 3, 1, 1, 4], rider: [2, 2, 4, 3, 1, 4],
    caster: [1, 1, 3, 5, 4, 4], assassin: [2, 2, 4, 1, 4, 3], berserker: [3, 2, 2, 1, 1, 4],
    // 엑스트라 클래스는 공통 기본값이 없어 시뮬레이션용으로 정했다.
    avenger: [3, 3, 3, 3, 1, 4], alterEgo: [3, 3, 3, 4, 2, 4], moonCancer: [2, 3, 2, 5, 3, 4],
    foreigner: [2, 3, 3, 4, 2, 4], pretender: [2, 2, 3, 4, 4, 4], shielder: [3, 5, 2, 2, 3, 4], ruler: [3, 3, 3, 3, 3, 4],
};
const KEYS = ['str', 'end', 'agi', 'mag', 'luk', 'np'];
const RAW_KEYS = ['strength', 'endurance', 'agility', 'magic', 'luck', 'np'];

/** 풀 항목(+조회된 stats) → 엔진용 능력치. EX는 6, 알 수 없음은 클래스 기본값 */
export function statsFromEntry(entry) {
    const base = CLASS_BASE[entry.cls] ?? [3, 3, 3, 3, 3, 4];
    const out = { str: 0, end: 0, agi: 0, mag: 0, luk: 0, np: 0 };
    const plus = { str: 0, end: 0, agi: 0, mag: 0, luk: 0, np: 0 };
    const minus = { str: 0, end: 0, agi: 0, mag: 0, luk: 0, np: 0 };
    KEYS.forEach((k, i) => {
        const r = parseRank(entry.stats?.[RAW_KEYS[i]]);
        out[k] = r.v ?? base[i];
        plus[k] = r.plus;
        minus[k] = r.minus;
    });
    return { stats: out, plus, minus };
}

function passiveValue(entry, re) {
    for (const p of entry.detail?.passives ?? []) {
        const m = p.match(re);
        if (m) return parseRank(m[1]).v ?? 0;
    }
    return 0;
}

const CIRCUIT = { EX: 3, A: 2, B: 1, C: 0, D: -1, E: -2 };
export const circuitMod = c => CIRCUIT[String(c ?? 'C').match(/^(?:EX|.)/)?.[0]] ?? 0;

// 클래스 경향 (공격 → 방어, 공격측 보정). docs: 세이버>랜서>아처>세이버, 라이더>캐스터>어새신>라이더, 버서커 양방향 +1
const BEATS = { saber: 'lancer', lancer: 'archer', archer: 'saber', rider: 'caster', caster: 'assassin', assassin: 'rider' };
export function tendency(a, d) {
    if (a === 'berserker' && d !== 'berserker') return 1;
    if (d === 'berserker' && a !== 'berserker') return 1;
    if (BEATS[a] === d) return 1;
    if (BEATS[d] === a) return -1;
    return 0;
}

function npCostOf(npVal) { return 15 + 8 * npVal; } // D(2)=31 … A(5)=55, EX(6)=63
/** 공격에 드는 마력. 마스터를 잃은 서번트는 1.3배를 쓴다 */
export const manaCost = (c, mode) => Math.round((mode === 'np' ? c.np.cost : mode === 'magic' ? 8 : 4) * (c.master.alive ? 1 : 1.3));
function aggressionOf(entry) {
    const p = entry.stats?.personality ?? '';
    const pol = entry.stats?.policy ?? '';
    let a = 0;
    if (/evil/.test(p)) a += 1;
    if (/mad/.test(p)) a += 2;
    if (/chaotic/.test(pol)) a += 1;
    if (/lawful/.test(pol)) a -= 1;
    if (/good/.test(p)) a -= 1;
    if (entry.cls === 'berserker') a += 2;
    if (entry.cls === 'assassin') a += 1;
    return a;
}

/**
 * 풀 항목으로 진영 런타임 필드를 채운다. base는 toCamps 결과.
 * persona가 있으면(플레이어 서번트) 능력치를 persona에서 가져온다.
 */
export function initCamp(base, entry, rng, opts = {}) {
    const c = { ...base };
    const src = opts.personaServant ?? entry;
    const { stats, plus, minus } = opts.personaServant
        ? { stats: opts.personaServant.stats, plus: zeroKeys(), minus: zeroKeys() }
        : statsFromEntry(entry);
    c.stats = stats; c.plus = plus; c.minus = minus;
    const mr = opts.personaServant ? (opts.personaServant.mr ?? 0) : passiveValue(entry, /Magic Resistance\s+([A-E][+-]*|EX)/);
    const ia = opts.personaServant ? 0 : passiveValue(entry, /Independent Action\s+([A-E][+-]*|EX)/);
    const pc = opts.personaServant ? 0 : passiveValue(entry, /Presence Concealment\s+([A-E][+-]*|EX)/);
    c.pass = { mr, ia, pc };
    const npr = src.np ?? entry.np ?? { name: '불명', rank: 'C', range: 'person' };
    const detail = (entry.detail?.npDetail ?? '') + '';
    c.np = {
        name: npr.name, rank: npr.rank, range: npr.range, cost: npCostOf(stats.np),
        special: /特攻/.test(detail) ? 2 : (npr.range === 'nation' || npr.range === 'world') ? 1 : 0,
        ignoreDef: /防御力無視/.test(detail),
    };
    c.fame = clamp((entry.rarity ?? 3) - 3, -1, 2);
    c.aggr = aggressionOf(entry);
    c.align = entry.align ?? [null, null];
    c.tags = entry.tags ?? [];
    c.wound = 0;
    c.mana = 80;
    c.exposure = 0;
    c.hidden = false;
    c.burstUsed = false;
    c.npUsed = false;
    c.guard = false;
    c.truce = {};
    c.masterless = null;
    c.kills = 0;
    c.zone = pick(ZONES.filter(z => !z.neutral).map(z => z.id), rng);
    c.home = c.zone;
    if (c.cls === 'caster') { c.home = 'leyline'; c.zone = 'leyline'; }
    const m = c.master ?? {};
    c.master = {
        kind: m.kind ?? 'npc', name: m.name ?? null, circuits: m.circuits ?? m.circ ?? 'C',
        alive: true, wound: 0, seals: 3, en: m.en, est: m.est, war: m.war, warLabel: m.warLabel, key: m.key,
        align: m.align, affiliation: m.affiliation, specialty: m.specialty, wish: m.wish, temperament: m.temperament,
    };
    return c;
}
const zeroKeys = () => ({ str: 0, end: 0, agi: 0, mag: 0, luk: 0, np: 0 });

// ---------- 전쟁 상태 ----------
export function newWarState(camps, o = {}) {
    return {
        v: 4,
        war: { day: 1, phase: 0, maxDay: o.maxDay ?? 14, size: camps.length, rosterMode: o.rosterMode ?? 'random', ended: null, finale: false, turn: 0 },
        player: o.player ?? { role: 'none', campId: null },
        camps,
        secrecy: { violation: 0, alert: 0 },
        options: { classTendency: o.classTendency ?? true },
        pending: { menu: [], encounter: null },
        events: [], // 이번 구간 이벤트(프롬프트용). advance마다 갈아끼움
        log: [], // 전체 기록 (최근 N개만 유지)
        dayLines: [], // 오늘의 요약 줄
        summaries: [], // 지난 날 요약
        grail: { fallen: 0 },
        relations: {}, // 진영 쌍의 우호도 (-5~5)
        alliances: [],
        trust: null, // 플레이어 진영의 파트너 신뢰
    };
}

export const campById = (st, id) => st.camps.find(c => c.id === id) ?? (st.ruler?.id === id ? st.ruler : undefined);
export const alive = st => st.camps.filter(c => c.alive);
/** 지금 전장에 나와 있는 진영. 아직 나타나지 않은 이레귤러는 뺀다 */
export const active = st => alive(st).filter(c => !c.dormant);
export const playerCamp = st => campById(st, st.player.campId);

// ---------- 판정 ----------
function landMod(c, zoneId) {
    let m = 0;
    if (zoneId === c.home) m += 1;
    if (zoneId === 'leyline' && c.cls === 'caster') m += 2;
    if (zoneOf(zoneId)?.mana) m += 0; // 지맥은 마나 회복에 반영
    return clamp(m, -2, 2);
}
function supplyMod(c) {
    const m = c.master;
    if (!m.alive) return -2;
    return circuitMod(m.circuits);
}
function fatigueMod(c) { return c.mana < 10 ? -2 : c.mana < 25 ? -1 : 0; }
function woundMod(c) { return c.wound >= 3 ? -2 : c.wound >= 2 ? -1 : 0; }
function nightMod(c, phase) {
    if (c.cls === 'assassin') return phase === 3 ? 1 : phase === 0 ? 0 : 0;
    return 0;
}
function luckMod(c) { return clamp(Math.round((c.stats.luk - 3) / 2), -1, 1); }

function tier(m) {
    if (m >= 10) return 'crush';
    if (m >= 4) return 'hit';
    if (m >= -3) return 'clash';
    if (m >= -9) return 'parried';
    return 'counter';
}
export const TIER_KO = { crush: '압도', hit: '명중', clash: '교착', parried: '막힘', counter: '반격당함', fizzle: '불발' };

function burstBonus(c, key) {
    // 랭크의 '+'/'++': 구간당 1회 일시 상승. 원문은 2배/3배이나 +3 단계 상한으로 완화(밸런스)
    const p = c.plus[key];
    if (!p || c.burstUsed) return 0;
    const mult = p >= 2 ? 3 : 2;
    return Math.min(c.stats[key] * (mult - 1), 3);
}

export function weaknessList(c) {
    return c.weaknessList ?? [];
}

/**
 * 한 번의 충돌 판정. mode: melee | magic | np
 * opts: {seal:'boost', surprise, ready} ready는 이미 마력을 모아 둔 보구라 중간에 마력이 줄어도 불발하지 않는다
 */
export function resolveClash(st, aId, dId, mode, rng, opts = {}) {
    const A = campById(st, aId), D = campById(st, dId);
    const phase = st.war.phase;
    const rec = { type: 'clash', day: st.war.day, phase, zone: A.zone, a: aId, d: dId, mode, rolls: {}, notes: [], wounds: {}, vis: 'zone' };
    const cost = manaCost(A, mode);
    if (mode === 'np' && A.mana < cost && !opts.ready) {
        rec.tier = 'fizzle';
        rec.notes.push('마력 부족으로 보구 불발');
        A.mana = Math.max(0, A.mana - 10);
        return rec;
    }
    A.mana = Math.max(0, A.mana - cost);
    if (mode === 'np') { A.npUsed = true; }
    const key = mode === 'np' ? 'np' : mode === 'magic' ? 'mag' : 'str';
    const bb = burstBonus(A, key);
    if (bb) { A.burstUsed = true; rec.notes.push(`랭크 상승분 일시 해방(+${bb})`); }
    const atkVal = A.stats[key] + bb - (A.minus[key] ? 1 : 0);
    let defVal = mode === 'magic' ? Math.max(D.pass.mr, D.stats.end - 1) : D.stats.end - (D.minus.end ? 1 : 0);
    // 몸이 약한 두 클래스는 다른 힘으로도 버틴다. 캐스터는 마력으로 막고 어새신은 민첩으로 흘린다.
    if (D.cls === 'caster') defVal = Math.max(defVal, D.stats.mag - 2);
    if (D.cls === 'assassin') defVal = Math.max(defVal, D.stats.agi - 1);
    if (mode === 'np' && A.np.ignoreDef) { defVal = Math.max(1, defVal - 2); rec.notes.push('방어 무시 효과'); }
    if (D.guard) defVal += 1;

    let atkMod = A.fame + landMod(A, A.zone) + supplyMod(A) + luckMod(A) + fatigueMod(A) + woundMod(A) + nightMod(A, phase);
    let defMod = D.fame + landMod(D, A.zone) + supplyMod(D) + luckMod(D) + fatigueMod(D) + woundMod(D) + nightMod(D, phase);
    if (st.options.classTendency) { const t = tendency(A.cls, D.cls); if (t) { atkMod += t; rec.notes.push(`클래스 경향 ${t > 0 ? '+' : ''}${t}`); } }
    if (mode === 'np' && A.np.special) { atkMod += A.np.special; rec.notes.push(`보구 특성 +${A.np.special}`); }
    // 약점: 공격측이 알고 있을 때만 (플레이어는 weaknessKnown, NPC는 낮은 확률로 간파)
    const weak = weaknessList(D);
    const knows = (A.id === st.player.campId) ? D.weaknessKnown : rng() < 0.12;
    if (weak.length && knows) { atkMod += 3; rec.notes.push(`약점 공략 +3 (${weak[0]})`); rec.weak = true; }
    const joint = jointAlly(st, A, D);
    if (joint) { atkMod += 2; rec.notes.push('동맹 협공 +2'); rec.joint = joint.id; }
    atkMod += trustMod(st, A.id);
    defMod += trustMod(st, D.id);
    if (opts.surprise || (A.hidden && !D.hidden)) { atkMod += 2; rec.notes.push('기습 +2'); }
    if (opts.seal === 'boost') { atkMod += 4; rec.notes.push('영주 소모 +4'); }
    if (zoneOf(A.zone)?.neutral) {
        if (!isIrregular(D)) { atkMod -= 3; rec.notes.push('중립 구역 위반 -3'); }
        st.secrecy.violation += 3;
    }
    atkMod += watchMod(st, D, A.zone, rec);

    const ra = d20(rng), rd = d20(rng);
    rec.rolls = { a: ra, d: rd, atkVal, defVal, atkMod, defMod };
    let totalA = ra + 2 * atkVal + atkMod + (ra === 20 ? 3 : 0) + (ra === 1 ? -3 : 0);
    let totalD = rd + 2 * defVal + defMod + (rd === 20 ? 3 : 0) + (rd === 1 ? -3 : 0);
    rec.rolls.totalA = totalA; rec.rolls.totalD = totalD;
    const m = totalA - totalD;
    rec.margin = m;
    rec.tier = tier(m);

    shiftRelation(st, aId, dId, mode === 'np' ? -2 : -1);

    // 피해 적용
    const T = rec.tier;
    const dmg = mode === 'np'
        ? { crush: 3, hit: 2, clash: 1, parried: 0, counter: 0 }[T]
          : { crush: 3, hit: 2, clash: 0, parried: 0, counter: 0 }[T];
    if (dmg) { D.wound += dmg; rec.wounds[D.id] = dmg; }
    if (T === 'counter') { A.wound += 1; rec.wounds[A.id] = 1; rec.notes.push('반격으로 공격측 부상'); }
    if (T === 'clash') { A.mana = Math.max(0, A.mana - 3); D.mana = Math.max(0, D.mana - 3); }
    // 노출
    const expo = (zoneOf(A.zone)?.expo ?? 1) + (mode === 'np' ? 2 : 0) + (phase <= 1 ? 1 : 0);
    st.secrecy.violation += Math.max(0, expo - 1 - (mode === 'np' ? 0 : 1));
    A.exposure = clamp(A.exposure + 1 + (mode === 'np' ? 2 : 0), 0, 10);
    D.exposure = clamp(D.exposure + 1, 0, 10);
    A.hidden = false; D.hidden = false;
    rec.expo = expo;
    if (mode === 'np') rec.np = A.np.name;
    rec.after = { [A.id]: Math.min(A.wound, 4), [D.id]: Math.min(D.wound, 4) };
    if (D.wound >= 4 && D.alive) eliminate(st, D, A, rec);
    if (A.wound >= 4 && A.alive) eliminate(st, A, D, rec);
    return rec;
}

export function eliminate(st, c, by, rec) {
    c.alive = false;
    c.wound = 4;
    if (c !== st.ruler) st.grail.fallen += 1;
    if (by && by.alive) by.kills += 1;
    huntReward(st, by, c, rec);
    takeSeat(st, by, c, rec);
    rec.fell = rec.fell ?? [];
    rec.fell.push(c.id);
    if (st.player.campId === c.id && st.player.role === 'servant') rec.notes.push('플레이어 서번트 소멸');
}

/** 마스터 습격(암살). 마스터는 서번트가 같은 구역에 있으면 방어가 올라간다 */
export function resolveMasterStrike(st, aId, dId, rng, opts = {}) {
    const A = campById(st, aId), D = campById(st, dId);
    const rec = { type: 'strike', day: st.war.day, phase: st.war.phase, zone: A.zone, a: aId, d: dId, rolls: {}, notes: [], wounds: {}, vis: 'zone' };
    const guardBonus = D.alive && D.zone === A.zone ? 3 : 0;
    const base = 3 + circuitMod(D.master.circuits);
    const atkVal = Math.max(A.stats.agi, A.stats.str) + (A.cls === 'assassin' ? 2 : 0) + (A.pass.pc ? 1 : 0);
    const defVal = base + guardBonus + (D.hidden ? 2 : 0);
    const ra = d20(rng), rd = d20(rng);
    const atkMod = A.fame + luckMod(A) + fatigueMod(A) + (A.hidden ? 2 : 0) + (opts.seal === 'boost' ? 4 : 0) + watchMod(st, D, A.zone, rec);
    const totalA = ra + 2 * atkVal + atkMod, totalD = rd + 2 * defVal;
    rec.rolls = { a: ra, d: rd, atkVal, defVal, atkMod, defMod: 0, totalA, totalD };
    rec.margin = totalA - totalD;
    rec.tier = tier(rec.margin);
    A.mana = Math.max(0, A.mana - 4);
    const dmg = { crush: 2, hit: 1, clash: 0, parried: 0, counter: 0 }[rec.tier];
    if (dmg) {
        D.master.wound += dmg;
        rec.wounds[D.id + ':master'] = dmg;
        if (D.master.wound >= 2) { D.master.alive = false; D.slayer = A.id; rec.notes.push('마스터 사망'); onMasterDeath(D); }
    }
    if (rec.tier === 'counter') { A.wound += 1; rec.wounds[A.id] = 1; }
    shiftRelation(st, aId, dId, -2);
    st.secrecy.violation += 2;
    A.exposure = clamp(A.exposure + 2, 0, 10);
    A.hidden = false;
    rec.after = { [A.id]: A.wound, [D.id]: D.wound };
    if (A.wound >= 4 && A.alive) eliminate(st, A, D, rec);
    return rec;
}

function onMasterDeath(c) {
    // 단독행동 랭크가 높을수록 오래 버틴다. 최소 2구간
    c.masterless = 2 + (c.pass.ia >= 3 ? (c.pass.ia - 2) * 2 : 0);
}

// ---------- 정보 공개 ----------
export function revealLevel(c, level, cause) {
    if (c.trueNameLevel >= level) return null;
    c.trueNameLevel = level;
    return { id: c.id, level, cause };
}

/** 소멸을 눈앞에서 보면 진명까지 드러난다. 감독관은 모든 소멸을 보고받는다. */
export function witnessFall(st, c, rec) {
    const P = playerCamp(st);
    const seen = P ? [rec.a, rec.d].includes(P.id) || (P.alive && P.zone === rec.zone) : st.player.role === 'supervisor';
    return seen && c !== P ? revealLevel(c, 3, '소멸 목격') : null;
}

function revealFromClash(st, rec) {
    const out = [];
    const pid = st.player.campId;
    const inZone = c => c.alive && c.zone === rec.zone;
    const A = campById(st, rec.a), D = campById(st, rec.d);
    const witnessed = st.player.role === 'supervisor' ? (rec.expo ?? 0) >= 2 || !!rec.fell?.length :
        [A, D].some(c => c.id === pid) || (playerCamp(st) && inZone(playerCamp(st)));
    if (!witnessed) return out;
    if (rec.joint) revealAlliance(st, rec.a);
    for (const t of [A, D]) {
        if (t.id === pid) continue;
        const r1 = revealLevel(t, 1, '교전 목격');
        if (r1) out.push(r1);
        if (rec.mode === 'np' && t.id === rec.a) {
            const r2 = revealLevel(t, 2, '보구 목격');
            if (r2) out.push(r2);
            if (t.fame >= 1) { const r3 = revealLevel(t, 3, '보구와 지명도로 진명 특정'); if (r3) out.push(r3); }
        }
        if (rec.weak && t.id === rec.d) t.weaknessKnown = true;
        const fall = rec.fell?.includes(t.id) && witnessFall(st, t, rec);
        if (fall) out.push(fall);
    }
    return out;
}

/** 조사: 대상의 정보 단계를 1 올릴 기회. 성공 시 {ok, level} */
export function investigate(st, targetId, rng) {
    const T = campById(st, targetId);
    const P = playerCamp(st);
    const lvl = T.trueNameLevel;
    const dc = [10, 13, 15][Math.min(lvl, 2)] - (T.exposure >= 3 ? 2 : 0) - (T.fame >= 1 ? 1 : 0);
    let bonus = 0;
    if (st.player.role === 'supervisor') bonus += 3;
    else if (st.player.role === 'master') bonus += Math.max(0, circuitMod(P.master.circuits)) + 1;
    else bonus += P ? Math.max(0, P.stats.luk - 2) : 0; // 서번트: 행운이 정보운
    if (T.pass.pc) bonus -= T.pass.pc; // 기척 차단
    const r = d20(rng);
    const total = r + bonus;
    const ok = total >= dc;
    const rec = { type: 'investigate', target: targetId, rolls: { a: r, bonus, dc, total }, ok, notes: [] };
    if (ok) {
        rec.ally = revealAlliance(st, targetId)?.id;
        if (lvl < 3) { T.trueNameLevel = lvl + 1; rec.level = T.trueNameLevel; }
        else if (!T.weaknessKnown) { T.weaknessKnown = true; rec.weak = true; }
        else if (!T.masterKnown) { T.masterKnown = true; rec.master = true; }
    }
    return rec;
}

// ---------- 휴전과 마력 ----------
/** 휴전을 맺는다. 맺은 구간이 끝날 때도 1이 줄어드므로 하나를 더해, 그 뒤로 적힌 구간 수만큼 온전히 쉬게 한다 */
function makeTruce(a, b, phases = 2) { a.truce[b.id] = b.truce[a.id] = phases + 1; }
/** 마력을 채우고 실제로 오른 만큼만 적는다 */
export function gainMana(c, n) {
    const before = c.mana;
    c.mana = Math.min(100, before + n);
    return c.mana > before ? `마력 +${c.mana - before}` : '마력은 이미 가득 참';
}

// ---------- 메뉴 ----------
const ACTION_KO = {
    attack: '교전', magic: '마술 공격', np: '보구', strike: '마스터 습격', move: '이동', scout: '정찰', investigate: '조사', negotiate: '교섭',
    hide: '은신', rest: '휴식', seal: '영주 사용', flee: '후퇴', survey: '감시', warn: '경고 발령', cover: '은닉 작업', mediate: '중재',
    ally: '동맹 제안', betray: '동맹 배신', talk: '파트너와 대화', command: '영주 강제', appeal: '룰러와 대화', dispatch: '룰러 개입 요청',
    trace: '근원 추적', purge: '봉인',
};
export const actionName = t => ACTION_KO[t] ?? t;

function enemiesInZone(st, c) { return active(st).filter(x => x.id !== c.id && x.zone === c.zone); }
/** 플레이어가 아직 찾지 못한 은신 진영. 정찰로 찾으면 다시 숨을 때까지 보인다. 나와 휴전한 진영과 각성 뒤의 진영은 숨지 못한다 */
const lurking = (st, c) => c.hidden && !c.spotted && !st.war.finale && !playerCamp(st)?.truce[c.id];

/** 플레이어와 같은 구역에 있어 눈에 띄는 진영. 소환한 곳을 아직 떠나지 않았으면 아무도 보이지 않는다 */
export const nearby = st => {
    const P = playerCamp(st);
    return P && !P.inside ? enemiesInZone(st, P).filter(c => !lurking(st, c)) : [];
};
/** 소환 직후 첫 번째 선택지. 파트너와 이야기를 나누면 문구가 바뀐다 */
export const WISH = '내 이름과 바라는 것을 말한다';
/** 소환 직후 파트너와 처음 마주한 장면인가 */
export const isOpening = st => st.war.turn === 0 && !!playerCamp(st)?.inside;

/** 현재 구간에서 플레이어가 고를 수 있는 행동 목록. id는 1부터 시작하는 번호와 일치하고, 감춘 행동(hidden)은 직접 행동 뒤에 온다 */
export function withDirect(menu) {
    if (!menu.length || menu.some(m => m.type === 'free')) return menu;
    const shown = menu.filter(m => !m.hidden), id = shown.length + 1;
    return [...shown, { id, type:'free', desc: '직접 행동 입력 — 예) ' + id + ' ' +
        (menu.some(m => m.type === 'survey') ? '시내를 감시한다' :
            menu.some(m => m.topic) ? '파트너와 이야기를 나눈다' :
            menu.some(m => m.type === 'flee') ? '교전을 피해 후퇴한다' : '기척을 죽이고 몸을 숨긴다') }, ...menu.filter(m => m.hidden)].map((m, i) => ({ ...m, id: i + 1 }));
}
export function buildMenu(st, rng = Math.random) {
    return withDirect(arrange(st, standardMenu(st, rng)));
}
const moveTo = z => ({ zone: z, desc: `${zoneName(z)}${josa(zoneName(z),'로','으로')} 이동한다` });
/** 선택지에는 없지만 직접 행동으로 할 수 있는 행동과 갈 수 있는 구역. 번호는 선택지 뒤로 이어진다 */
export function otherActions(st) {
    const menu = st.pending.menu, hidden = menu.filter(m => m.hidden);
    if (!menu.some(m => m.type === 'move')) return hidden;
    return [...hidden, ...ZONES.filter(z => !z.neutral && z.id !== playerCamp(st).zone && !menu.some(m => m.type === 'move' && m.zone === z.id))
        .map((z, i) => ({ id: menu.length + 1 + i, type: 'move', ...moveTo(z.id) }))];
}
/** 이번 구간에 들은 소문 가운데 찾아가 볼 만한 곳 */
function leadOf(st, res) {
    const rumor = res.recs.find(r => r.rumor)?.rumor, P = playerCamp(st);
    if (rumor) return { zone: rumor.zone, why: '소문을 들은 곳' };
    const far = st.events.findLast(e => ['clash', 'strike'].includes(e.type) && (e.expo ?? 0) >= 3 && e.zone !== P?.zone && ![e.a, e.d].includes(P?.id) && !zoneOf(e.zone)?.neutral);
    return far ? { zone: far.zone, why: '큰 마력 반응' } : null;
}
function standardMenu(st, rng) {
    const menu = [];
    const add = (type, o = {}) => menu.push({ id: menu.length + 1, type, ...o });
    const role = st.player.role;
    if (st.war.ended) return [];
    const addBlack = () => { // 검은 그림자를 본 뒤에만 나온다
        const b = st.black;
        if (canPurge(st)) add('purge', role === 'supervisor' ? { desc: `대행자를 보내 성배의 핵을 봉인한다 (봉인 ${b.seal}/3)` } :
            { desc: `성배의 핵을 봉인한다 (마력 ${PURGE_COST}, 봉인 ${b.seal}/3)`, disabled: playerCamp(st).mana < PURGE_COST });
        if (canTrace(st)) add('trace', { desc: `${b.known ? '오염의 근원을' : '검은 그림자의 흔적을'} 추적한다 (진척 ${b.trace}/2)` });
    };
    if (role === 'supervisor') {
        add('survey', { desc: '관측 가능한 구역을 감시한다 (정보 단계 상승 기회)' });
        add('warn', { desc: '가장 눈에 띄는 진영에 경고를 발령한다' });
        add('cover', { desc: '은닉 작업으로 기록·목격자를 정리한다 (은닉 위반 감소)' });
        const ex = active(st).sort((a, b) => b.exposure - a.exposure).slice(0, 2);
        if (ex.length === 2 && !st.war.finale) add('mediate', { a: ex[0].id, b: ex[1].id, desc: `${nameOf(ex[0])}${josa(nameOf(ex[0]),'와','과')} ${nameOf(ex[1])}의 충돌을 중재한다` });
        const loud = ex.find(c => !c.bound); // 이미 공격이 금지된 진영에는 다시 요청하지 않는다
        if (loud && st.ruler?.alive && !st.war.finale && st.ruler.asked !== st.war.day)
            add('dispatch', { target: loud.id, desc: `룰러에게 ${nameOf(loud)}의 교전을 막아 달라고 요청한다` });
        addBlack();
        add('rest', { desc: '관할을 정비하며 한 구간을 보낸다' });
        return menu;
    }
    const P = playerCamp(st);
    if (!P || !P.alive) return [];
    const npCost = manaCost(P, 'np'), magicCost = manaCost(P, 'magic'), spell = P.cls === 'caster' ? '마술로' : '마력을 실어';
    if (st.pending.encounter) {
        const e = st.pending.encounter;
        const foe = campById(st, e.by);
        add('attack', { target: foe.id, desc: '정면으로 맞선다 (일반 교전)' });
        add('magic', { target: foe.id, desc: `${spell} 맞선다 (마력 ${magicCost})`, disabled: P.mana < magicCost });
        add('np', { target: foe.id, desc: `보구를 해방해 응전한다 (마력 ${npCost})`, disabled: P.mana < npCost });
        add('flee', { target: foe.id, desc: '교전을 피해 후퇴한다' + (st.war.finale && P.lastFlights ? ' (되풀이할수록 어려움)' : '') });
        if (!st.war.finale) add('negotiate', { target: foe.id, desc: '말을 걸어 교전을 유예시킨다' });
        if (P.master.alive && P.master.seals > 0) {
            const left = ` (남은 영주 ${P.master.seals})`;
            if (role === 'master') {
                add('seal', { target: foe.id, mode: 'rescue', desc: '영주를 소모해 위기를 벗어난다' + left });
                add('command', { target: foe.id, desc: '영주로 강제해 전력으로 공격한다' + left });
            } else if (canPlead(st)) add('seal', { target: foe.id, mode: 'rescue', desc: '마스터에게 영주를 청해 위기를 벗어난다' + left });
        }
        return menu;
    }
    if (isOpening(st)) { // 효과는 모두 '파트너와 대화'와 같고 이야기의 내용만 다르다
        add('talk', { topic: 'wish', desc: st.bot?.keep ? '이번 계약에서 바라는 것을 말한다' : WISH });
        add('talk', { topic: 'ask', desc: role === 'servant' ? '마스터에게 지금 상황을 설명한다' : '지금 무슨 상황인지 묻는다' }); // 마술을 모르는 마스터도 있다
        add('talk', { topic: 'skill', desc: '파트너의 바람과 힘을 묻는다' });
    }
    const near = nearby(st);
    const foes = near.filter(f => !P.truce[f.id] && !allied(st, P.id, f.id));
    const bound = !!P.bound; // 룰러의 영주로 먼저 공격할 수 없다
    if (foes.length) {
        const f = foes.find(x => x.hunted) ?? foes[0];
        add('attack', { target: f.id, desc: `${nameOf(f)}${josa(nameOf(f),'와','과')} 교전한다`, disabled: bound });
        add('magic', { target: f.id, desc: `${spell} 공격한다 (마력 ${magicCost})`, disabled: bound || P.mana < magicCost });
        add('np', { target: f.id, desc: `보구를 해방한다 (마력 ${npCost})`, disabled: bound || P.mana < npCost });
        if (!st.war.finale) add('negotiate', { target: f.id, desc: `${nameOf(f)}에게 교섭을 건다` });
        if (f.master.alive && (P.cls === 'assassin' || P.hidden)) add('strike', { target: f.id, desc: `${nameOf(f)}의 마스터를 노린다`, disabled: bound });
        if (role === 'master' && P.master.seals > 0) add('command', { target: f.id, desc: `영주로 강제해 전력으로 공격한다 (남은 영주 ${P.master.seals})`, disabled: bound });
    } else {
        const known = active(st).filter(c => c.id !== P.id && c.trueNameLevel >= 1 && !(c.trueNameLevel >= 3 && c.weaknessKnown && c.masterKnown));
        const unk = active(st).filter(c => c.id !== P.id && !(c.trueNameLevel >= 3 && c.weaknessKnown && c.masterKnown));
        // 곁에 있는 진영, 단서가 있는 진영 순으로 조사한다. 마주친 적도 없는 진영뿐이면 접어 둔다(blind).
        const t = unk.find(c => near.includes(c)) ?? known[0] ?? unk[0];
        if (t) add('investigate', { target: t.id, ...(!near.includes(t) && !known.includes(t) && { blind: true }), desc: `${nameOf(t)}의 정체를 조사한다 (현재 단계 ${t.trueNameLevel})` });
    }
    addBlack();
    const calm = !foes.length && !st.war.finale && near.find(f => P.truce[f.id] && !allied(st, P.id, f.id));
    if (calm) add('negotiate', { target: calm.id, desc: `${nameOf(calm)} 측과 이야기를 이어 간다` });
    const friend = near.find(f => canAlly(st, P.id, f.id));
    if (friend) add('ally', { target: friend.id, desc: `${nameOf(friend)}에게 동맹을 제안한다` });
    // 이동 후보: 현재 구역 제외 2곳 (적이 있는 곳 우선)
    const withFoes = active(st).filter(c => c.id !== P.id && c.zone !== P.zone && !lurking(st, c)).map(c => c.zone);
    // 방금 들은 소문이 있으면 그곳을 먼저 보인다. 다쳤거나 적이 가까우면 찾아갈 때가 아니다.
    const lead = st.lead && st.lead.zone !== P.zone && !foes.length && P.wound < 2 ? st.lead : null;
    const zs = lead ? [lead.zone] : [...new Set(withFoes)].slice(0, 1);
    const others = ZONES.filter(z => z.id !== P.zone && !zs.includes(z.id) && !z.neutral).map(z => z.id);
    zs.push(pick(others, rng));
    if (st.black?.located && !st.black.purged && P.zone !== st.black.core && !zs.includes(st.black.core)) zs.unshift(st.black.core);
    for (const z of zs) add('move', { ...moveTo(z), ...(z === lead?.zone && { lead: true, desc: `${zoneName(z)}${josa(zoneName(z),'로','으로')} 가서 확인한다 (${lead.why})` }) });
    add('scout', { zone: P.zone, desc: P.inside ? '주변을 살피러 나선다' : `${zoneName(P.zone)} 일대를 정찰한다` });
    add('hide', { desc: '기척을 지우고 몸을 숨긴다' });
    add('rest', { desc: isOpening(st) ? '숨을 고르며 마력을 회복한다' : P.wound > 0 ? '휴식하며 상처와 마력을 회복한다' : P.mana < 90 || foes.length || st.war.finale ? '휴식하며 마력을 회복한다' :
        !P.master.alive || canTalk(st) ? '끼니를 챙기며 쉬어 간다' : '파트너와 앞일을 의논하며 쉬어 간다' });
    if (canAppeal(st)) add('appeal', { desc: '룰러에게 규칙을 어긴 진영에 대해 묻는다' });
    if (canTalk(st) && !isOpening(st)) add('talk', { desc: '파트너와 대화하며 숨을 고른다' + (P.mana < 100 ? ` (마력 +${Math.min(10, 100 - P.mana)})` : '') });
    if (P.master.alive && P.master.seals > 0 && P.mana < 40 && (role === 'master' || canPlead(st)))
        add('seal', { mode: 'refill', desc: (role === 'master' ? '영주로 서번트에게 마력을 보충한다' : '마스터에게 영주를 청해 마력을 보충한다') + ` (남은 영주 ${P.master.seals})` });
    const ally = allyOf(st, P.id);
    if (ally?.zone === P.zone && !st.war.finale) add('betray', { target: ally.id, desc: `${nameOf(ally)}${josa(nameOf(ally),'와','과')}의 동맹을 깨고 기습한다`, disabled: bound });
    return menu;
}

// ---------- 행동 해석 (플레이어) ----------
const INDOORS = ['talk', 'rest', 'hide', 'investigate', 'seal', 'trace'];
export function applyPlayerAction(st, actionId, rng) {
    const menu = st.pending.menu;
    const a = typeof actionId === 'object' ? actionId : menu.find(m => m.id === Number(actionId) && !m.hidden); // 직접 행동으로 고른 것은 선택지에 없을 수 있다
    if (a?.type === 'free') return { ok:false, error:`${a.id}번 뒤에 할 행동을 적어 주세요.` };
    if (!a) return { ok: false, error: menu.length ? `지금은 1~${menu.filter(m => !m.hidden).length}번 중에서 골라 주세요.` : '지금은 고를 수 있는 행동이 없습니다.' };
    const P = playerCamp(st);
    if (a.disabled) return { ok: false, error: P?.bound && !st.pending.encounter && a.type !== 'purge' ? '룰러의 영주 때문에 이번 구간에는 먼저 공격할 수 없습니다' : '현재 선택할 수 없는 행동 (마력 부족 등)' };
    const res = { ok: true, action: a, recs: [], notes: [] };
    const enc = st.pending.encounter;
    st.pending.encounter = null;
    // 습격을 받거나 밖으로 나가는 행동을 하면 소환한 곳을 떠난 것으로 본다.
    if (P && (enc || !INDOORS.includes(a.type))) delete P.inside;
    const trust = why => { const line = shiftTrust(st, why); if (line) res.notes.push(line); };
    const strikeAt = (mode, opts = {}) => {
        if (!enc && P.wound >= 2) trust('reckless');
        const rec = afterClash(st, resolveClash(st, P.id, a.target, mode, rng, { ...opts, ready: true }));
        res.recs.push(rec);
        // 강제하거나 배신해서 얻은 유효타로는 신뢰가 오르지 않는다.
        if (['attack', 'magic', 'np'].includes(a.type) && ['crush', 'hit'].includes(rec.tier)) trust('win');
        if (mode === 'np' && P.mana < 10) trust('drain');
    };
    const best = P?.stats.mag > P?.stats.str ? 'magic' : 'melee'; // 전력으로 치는 공격은 근력과 마력 중 높은 쪽을 쓴다
    // 습격자가 먼저 공격한다. 룰러의 결투는 special.js가 따로 판정한다.
    const raider = enc && enc.by !== 'ruler' ? campById(st, enc.by) : null;
    if (raider && ['attack', 'magic', 'np', 'command'].includes(a.type)) {
        res.recs.push(npcAttack(st, raider, P, rng));
        if (!P.alive) { res.notes.push('반격하기 전에 소멸해 고른 행동은 이루어지지 않음'); return res; }
        if (!raider.alive) { res.notes.push('습격자가 먼저 소멸해 반격하지 않음'); P.guard = false; return res; }
    }
    switch (a.type) {
        case 'attack': strikeAt('melee'); break;
        case 'magic': strikeAt('magic'); break;
        case 'np': strikeAt('np'); break;
        case 'command':
            P.master.seals -= 1;
            trust('command');
            strikeAt(best, { seal: 'boost' });
            break;
        case 'betray':
            betray(st, P.id, a.target);
            res.recs.push({ type: 'betray', a: P.id, d: a.target });
            trust('betray');
            strikeAt(best, { surprise: true });
            break;
        case 'ally': {
            const T = campById(st, a.target);
            const bonus = clamp(relation(st, P.id, T.id), 0, 3);
            const r = d20(rng) + bonus, dc = 11 + Math.max(0, T.aggr);
            const ok = r >= dc;
            if (ok) formAlliance(st, P.id, T.id);
            res.recs.push({ type: 'ally', target: T.id, ok, rolls: { a: r - bonus, bonus, dc, total: r } });
            break;
        }
        case 'talk':
            res.notes.push('파트너와 대화, ' + gainMana(P, 10));
            trust('talk');
            break;
        case 'appeal': {
            st.ruler.asked = st.war.day;
            const bonus = luckMod(P), dc = 8 + 3 * (P.sanctions ?? 0);
            const r = d20(rng) + bonus, ok = r >= dc;
            const rec = { type: 'appeal', zone: P.zone, ok, rolls: { a: r - bonus, bonus, dc, total: r } };
            if (ok) {
                if (revealLevel(st.ruler, 3, '대화')) res.notes.push('룰러가 진명을 밝힘');
                const T = active(st).filter(c => c !== P && c.trueNameLevel < 2).sort((x, y) => y.exposure - x.exposure)[0];
                if (T) { T.trueNameLevel += 1; rec.target = T.id; rec.level = T.trueNameLevel; }
            }
            P.exposure = Math.max(0, P.exposure - 2);
            res.recs.push(rec);
            break;
        }
        case 'dispatch': {
            const T = campById(st, a.target);
            st.ruler.asked = st.war.day;
            st.ruler.zone = T.zone;
            T.bound = 1;
            res.notes.push(`룰러가 ${zoneName(T.zone)}${josa(zoneName(T.zone),'로','으로')} 이동해 이번 구간 ${nameOf(T)}의 공격을 막음`);
            break;
        }
        case 'trace': res.recs.push(traceCore(st, rng)); break;
        case 'purge': res.recs.push(purgeCore(st, rng)); break;
        case 'strike': res.recs.push(afterClash(st, resolveMasterStrike(st, P.id, a.target, rng, {}))); break;
        case 'move': P.zone = a.zone; P.hidden = false; res.notes.push(`${zoneName(a.zone)}${josa(zoneName(a.zone),'로','으로')} 이동`); break;
        case 'hide': {
            const bonus = P.pass.pc + (P.cls === 'assassin' ? 2 : 0);
            const r = d20(rng) + bonus;
            P.hidden = r >= 9; P.exposure = Math.max(0, P.exposure - 2);
            res.recs.push({ type: 'hide', ok: P.hidden, rolls: { a: r - bonus, bonus, dc: 9, total: r } });
            break;
        }
        case 'rest': {
            if (!P) { res.notes.push('정비'); break; }
            const gained = gainMana(P, 20);
            if (P.wound > 0 && P.wound < 4 && (!enc)) { res.notes.push(`상처가 ${P.wound > 1 ? '두' : '한'} 단계 회복`); P.wound = Math.max(0, P.wound - 2); }
            P.exposure = Math.max(0, P.exposure - 1);
            res.notes.push(gained);
            break;
        }
        case 'scout': {
            const r = d20(rng) + Math.max(P.stats.agi, 2);
            const found = enemiesInZone(st, P);
            const hiddenOnes = found.filter(c => c.hidden);
            const out = { type: 'scout', zone: P.zone, rolls: { a: r - Math.max(P.stats.agi, 2), bonus: Math.max(P.stats.agi, 2), total: r, dc: 10 }, ok: r >= 10, seen: [], notes: [] };
            if (out.ok) {
                for (const c of found) {
                    if (c.hidden && r < 10 + c.pass.pc * 2) continue;
                    out.seen.push(c.id);
                    if (c.hidden) c.spotted = true;
                    const rv = revealLevel(c, 1, '정찰');
                    if (rv) res.notes.push(`${nameOf(c)}의 외형·성향 파악`);
                }
                // 소문: 다른 구역의 높은 노출 진영 위치. 이 구역에서 아무도 찾지 못했으면 덜 눈에 띄는 진영의 행방이라도 알아낸다.
                const away = active(st).filter(c => c.id !== P.id && c.zone !== P.zone);
                const quiet = away.filter(c => !c.hidden && !zoneOf(c.zone).neutral);
                const loud = away.find(c => c.exposure >= 3) ?? (!out.seen.length && quiet.length ? pick(quiet, rng) : null);
                if (loud) out.rumor = { id: loud.id, zone: loud.zone };
            }
            res.recs.push(out);
            break;
        }
        case 'investigate': res.recs.push(investigate(st, a.target, rng)); break;
        case 'negotiate': {
            const T = campById(st, a.target);
            const bonus = (P.align[1] === 'Good' ? 1 : 0) + (P.fame >= 1 ? 1 : 0) - (T.aggr > 1 ? 2 : 0) - (T.aggr > 2 ? 2 : 0) + clamp(relation(st, P.id, T.id), -3, 3);
            const r = d20(rng) + bonus;
            const dc = 12 + Math.max(0, T.aggr);
            const ok = !st.war.finale && r >= dc, kept = !!P.truce[T.id]; // 이미 휴전 중이면 실패해도 휴전은 남는다
            if (ok) { makeTruce(P, T); shiftRelation(st, P.id, T.id, 2); }
            res.recs.push({ type: 'negotiate', target: T.id, ok, ...(kept && { kept }), rolls: { a: r - bonus, bonus, dc, total: r } });
            if (!ok && raider) res.recs.push(npcAttack(st, raider, P, rng)); // 습격자는 말이 통하지 않으면 그대로 공격한다
            break;
        }
        case 'flee': {
            const foe = campById(st, a.target);
            // 각성 뒤에는 달아날수록 퇴로가 막힌다.
            const r = d20(rng) + P.stats.agi, dc = 8 + foe.stats.agi + (st.war.finale ? 5 * (P.lastFlights ?? 0) : 0);
            const ok = r >= dc;
            if (st.war.finale) P.lastFlights = (P.lastFlights ?? 0) + 1;
            if (ok) { P.zone = pick(ZONES.filter(z => z.id !== P.zone && !z.neutral).map(z => z.id), rng); P.hidden = false; }
            else { res.recs.push(afterClash(st, resolveClash(st, foe.id, P.id, 'melee', rng, { surprise: true }))); }
            res.recs.unshift({ type: 'flee', ok, rolls: { a: r - P.stats.agi, bonus: P.stats.agi, dc, total: r } });
            break;
        }
        case 'seal': {
            if (P.master.seals <= 0) { res.notes.push('영주 없음'); break; }
            P.master.seals -= 1;
            if (a.mode === 'refill') res.notes.push('영주 1획 소모, ' + gainMana(P, 50));
            else {
                P.zone = refuge(st, P, rng); P.hidden = false;
                const to = isIrregular(P) ? zoneName(P.zone) : '교회 구역';
                res.notes.push('영주 1획 소모, 위기 이탈' + (st.war.finale ? '' : `(${to}${josa(to,'로','으로')} 이동)`)); // 각성 뒤에는 곧 같은 구역으로 다시 모인다
                trust('rescue');
            }
            break;
        }
        case 'survey': {
            const targets = active(st).filter(c => c.trueNameLevel < 1);
            const t = targets.length ? pick(targets, rng) : null;
            const r = d20(rng) + 3;
            const ok = r >= 9;
            if (ok && t) { revealLevel(t, 1, '감시'); res.notes.push(`${nameOf(t)} 외형·성향 파악`); }
            // 최신 이벤트의 모든 교전을 파악
            res.recs.push({ type: 'survey', ok, rolls: { a: r - 3, bonus: 3, total: r, dc: 9 } });
            break;
        }
        case 'warn': {
            const t = active(st).sort((x, y) => y.exposure - x.exposure)[0];
            if (t) { t.exposure = Math.max(0, t.exposure - 3); t.warned = 2; st.secrecy.violation = Math.max(0, st.secrecy.violation - 2); res.notes.push(`${nameOf(t)}에게 경고 발령`); }
            break;
        }
        case 'cover': st.secrecy.violation = Math.max(0, st.secrecy.violation - 3); res.notes.push('은닉 위반 -3'); break;
        case 'mediate': {
            const A = campById(st, a.a), B = campById(st, a.b);
            const r = d20(rng) + 4, dc = 12 + Math.max(A.aggr, B.aggr, 0);
            const ok = !st.war.finale && r >= dc;
            if (ok) { makeTruce(A, B); shiftRelation(st, A.id, B.id, 1); }
            res.recs.push({ type: 'mediate', a: A.id, b: B.id, ok, rolls: { a: r - 4, bonus: 4, total: r, dc } });
            break;
        }
        default: break;
    }
    P && (P.guard = a.type === 'hide' || a.type === 'flee');
    return res;
}

function afterClash(st, rec) {
    st.events.push(rec);
    rec.reveals = revealFromClash(st, rec);
    return rec;
}

// ---------- NPC ----------
const W = [ // [rest, move, scout, attack, hide, negotiate] 구간별 가중치
    [3, 3, 3, 2, 2, 1],
    [2, 3, 3, 4, 2, 1],
    [1, 3, 3, 6, 2, 1],
    [1, 2, 2, 8, 3, 0],
];
const ACT = ['rest', 'move', 'scout', 'attack', 'hide', 'negotiate'];

function chooseNpcAction(st, c, rng) {
    const w = [...W[st.war.phase]];
    if (c.wound >= 3) { w[0] += 6; w[4] += 3; w[3] = 0; }
    else if (c.wound >= 2) { w[0] += 2; w[3] = Math.max(0, w[3] - 2); }
    if (c.mana < 30) { w[0] += 3; w[3] = Math.max(0, w[3] - 2); }
    w[3] += Math.max(-2, Math.min(3, c.aggr));
    w[3] += Math.floor(st.war.day / 2) + (alive(st).length <= 3 ? 3 : 0); // 전쟁이 길어질수록 격화
    w[0] = Math.max(1, w[0] - Math.floor(st.war.day / 4));
    if (c.cls === 'assassin') { w[4] += 1; w[3] += st.war.phase === 3 ? 1 : 0; }
    if (c.cls === 'caster') { w[0] += 1; w[1] -= 1; }
    w[3] *= c.bound ? 0 : c.warned ? 0.25 : 0.5; // 진영들이 쉬지 않고 움직이는 만큼 공격을 줄여 전쟁 길이를 맞춘다. 감독관의 경고를 받으면 더 삼간다
    if (c.wound >= 2 && zoneOf(c.zone).neutral) w[3] = 0; // 크게 다쳐 교회로 피한 진영은 곧장 싸우러 나가지 않는다
    if (st.war.finale) { w[3] += 30; w[0] = 0; w[4] = 0; w[1] = 0; w[2] = 0; w[5] = 0; }
    let tot = w.reduce((s, v) => s + Math.max(0, v), 0);
    let r = rng() * tot;
    for (let i = 0; i < w.length; i++) { r -= Math.max(0, w[i]); if (r <= 0) return ACT[i]; }
    return 'rest';
}

function npcTurn(st, c, rng, queue) {
    if (c.masterless != null && c.masterless <= 0) return;
    const act = chooseNpcAction(st, c, rng);
    if (act === 'rest') {
        c.mana = Math.min(100, c.mana + 18);
        if (c.wound > 0 && rng() < 0.3) c.wound -= 1;
        c.hidden = false; c.exposure = Math.max(0, c.exposure - 1);
    } else if (act === 'hide') {
        c.hidden = rng() < 0.65 + c.pass.pc * 0.05;
        delete c.spotted;
        c.exposure = Math.max(0, c.exposure - 2);
    } else if (act === 'move') {
        // 교회는 위기를 피하는 곳이라 일부러 찾아가지 않는다.
        const foes = active(st).filter(x => x.id !== c.id && !zoneOf(x.zone).neutral);
        const ctr = foes.length && rng() < 0.5 ? pick(foes, rng).zone : pick(ZONES.filter(z => !z.neutral).map(z => z.id), rng);
        c.zone = ctr; c.hidden = false;
    } else if (act === 'scout') {
        c.exposure = Math.max(0, c.exposure - 1);
    } else if (act === 'negotiate') {
        const t = enemiesInZone(st, c)[0];
        if (t && rng() < 0.4 - Math.max(0, t.aggr) * 0.08 + relation(st, c.id, t.id) * 0.05) {
            makeTruce(c, t);
            shiftRelation(st, c.id, t.id, 2);
            if (t.id === st.player.campId) st.events.push({ type: 'truce', zone: c.zone, a: c.id, d: t.id, vis: 'zone', day: st.war.day, phase: st.war.phase });
            else if (canAlly(st, c.id, t.id) && rng() < 0.8) formAlliance(st, c.id, t.id);
        }
    } else if (act === 'attack') {
        // 대상 선정: 진행 중인 휴전 제외, 부상자·고노출자 우선. 교회 안에서는 싸우지 않고 밖에 있는 상대를 찾아 나간다.
        const inside = zoneOf(c.zone).neutral;
        const cand = active(st).filter(x => x.id !== c.id && !c.truce[x.id] && !allied(st, c.id, x.id) && !(inside && x.zone === c.zone));
        if (!cand.length) {
            if (inside) { c.zone = pick(ZONES.filter(z => !z.neutral), rng).id; c.hidden = false; }
            return;
        }
        const sc = cand.map(x => ({ x, s: (x.wound * 2) + x.exposure + (x.zone === c.zone ? 4 : 0) + rng() * 4 - relation(st, c.id, x.id) * 0.6 + (x.hunted ? 3 : 0) - (zoneOf(x.zone).neutral && !isIrregular(x) && !x.hunted ? 4 : 0) }));
        sc.sort((a, b) => b.s - a.s);
        const t = sc[0].x;
        if (t.zone !== c.zone) { c.zone = t.zone; c.hidden = false; if (!st.war.finale && rng() < 0.5) return; }
        if (rulerHere(st, c.zone) && !t.hunted && rng() < 0.5) return; // 룰러 앞에서는 싸움을 피하기도 한다
        queue.push({ c, t });
    }
}

// NPC의 배신. 호전적일수록 잦고 4일차 심야부터 판정한다.
function npcBetrayal(st, rng) {
    if (st.war.phase !== 3 || st.war.day < 4 || st.war.finale) return;
    const P = playerCamp(st);
    for (const x of [...st.alliances]) for (const [a, b] of [[x.a, x.b], [x.b, x.a]]) {
        const c = campById(st, a), t = campById(st, b);
        if (a === P?.id || !allied(st, a, b) || !c.alive || !t.alive || c.bound) continue;
        if (rng() >= (c.aggr >= 2 ? 0.15 : c.aggr === 1 ? 0.06 : 0.02)) continue;
        if (t === P && st.pending.encounter) continue;
        betray(st, a, b);
        c.zone = t.zone;
        const when = { zone: c.zone, day: st.war.day, phase: st.war.phase, vis: 'zone' };
        st.events.push({ type: 'betray', a, d: b, ...when });
        if (t === P) {
            st.pending.encounter = { by: a, zone: c.zone, mode: 'melee' };
            st.events.push({ type: 'encounter', a, d: b, ...when, notes: [] });
        } else afterClash(st, resolveClash(st, a, b, 'melee', rng, { surprise: true }));
    }
}

/** NPC의 공격 한 번. 보구, 마술, 근접 가운데 하나를 고른다. 플레이어를 습격할 때도 같은 규칙을 쓴다 */
function npcAttack(st, c, t, rng) {
    const cost = manaCost(c, 'np');
    const wantNp = rng() < 0.35 + (c.wound >= 2 ? 0.2 : 0) + (st.war.finale ? 0.4 : 0);
    // 보구를 쓰려는데 마력이 모자라면 영주로 채운다. 채워도 부족하면 쓰지 않는다.
    const useSeal = wantNp && c.master.alive && c.master.seals > 0 && c.mana < cost && c.mana + 50 >= cost && rng() < 0.5;
    const mode = useSeal || (wantNp && c.mana >= cost + 10) ? 'np' : c.cls === 'caster' && rng() < 0.9 ? 'magic' : 'melee';
    if (useSeal) { c.master.seals -= 1; c.mana = Math.min(100, c.mana + 50); }
    return afterClash(st, resolveClash(st, c.id, t.id, mode, rng, { surprise: c.hidden }));
}

function runNpcCombat(st, rng, queue) {
    const P = playerCamp(st);
    // 개시 순서: 민첩
    queue.sort((a, b) => b.c.stats.agi - a.c.stats.agi + (rng() - 0.5));
    for (const { c, t } of queue) {
        if (!c.alive || !t.alive || c.truce[t.id] || allied(st, c.id, t.id)) continue;
        if (c.zone !== t.zone) continue;
        // 플레이어 진영 습격 → 조우 이벤트로 넘긴다 (한 구간 1회)
        if (P && t.id === P.id && P.alive && st.player.role !== 'supervisor') {
            if (st.pending.encounter) continue;
            if (rng() < (P.hidden && !st.war.finale ? 0.5 : 0.3)) continue; // 상대가 플레이어를 놓침 (연속 습격 완화). 각성 뒤에는 숨어도 소용없다
            st.pending.encounter = { by: c.id, zone: c.zone, mode: 'melee' };
            st.events.push({ type: 'encounter', day: st.war.day, phase: st.war.phase, zone: c.zone, a: c.id, d: P.id, vis: 'zone', notes: [] });
            continue;
        }
        if (P && c.id === P.id) continue;
        // 마스터 습격: 어새신 계열 일부
        if (c.cls === 'assassin' && t.master.alive && rng() < 0.25) {
            afterClash(st, resolveMasterStrike(st, c.id, t.id, rng, {}));
            continue;
        }
        npcAttack(st, c, t, rng);
        // NPC 위기 시 영주
        if (t.alive && t.wound >= 3 && t.master.alive && t.master.seals > 0 && rng() < 0.6) {
            t.master.seals -= 1; t.wound = 2; t.zone = refuge(st, t, rng); st.events.push({ type: 'sealRescue', zone: c.zone, id: t.id, vis: 'zone' });
        }
    }
}

// ---------- 구간 진행 ----------
function regen(st) {
    for (const c of alive(st)) {
        const z = zoneOf(c.zone);
        const sup = supplyMod(c);
        const base = 8 + sup * 2 + (z?.mana ?? 0) * 3 - (isIrregular(c) && !c.seat ? 2 : 0); // 인정받지 못한 이레귤러는 성배의 지원이 적다
        c.mana = clamp(c.mana + Math.max(2, base), 0, 100);
        c.burstUsed = false; c.npUsed = false;
        for (const k of Object.keys(c.truce)) { c.truce[k] -= 1; if (c.truce[k] <= 0) delete c.truce[k]; }
        if (c.warned) c.warned -= 1;
        if (c.bound) c.bound -= 1;
    }
}

function maskerlessTick(st) {
    for (const c of alive(st)) {
        if (c.masterless != null) {
            c.masterless -= 1;
            if (c.masterless <= 0 && c.alive) {
                c.alive = false; c.wound = 4; st.grail.fallen += 1;
                const by = campById(st, c.slayer), rec = { type: 'vanish', zone: c.zone, id: c.id, vis: 'public', day: st.war.day, phase: st.war.phase, notes: [] };
                st.events.push(rec);
                witnessFall(st, c, rec);
                if (by) for (const reward of [huntReward, takeSeat]) reward(st, by, c, by.id === st.player.campId ? rec : { notes: [] });
            }
        }
    }
}

function supervisorStep(st, rng) {
    if (st.secrecy.violation >= 10) {
        const ruled = st.ruler?.alive && !st.war.finale;
        const t = active(st).filter(c => !(ruled && c.hunted)) // 토벌 대상은 더 제재하지 않고, 똑같이 눈에 띄면 제재를 덜 받은 쪽을 고른다
            .sort((a, b) => b.exposure - a.exposure || (a.sanctions ?? 0) - (b.sanctions ?? 0))[0];
        if (t) {
            st.secrecy.alert += 1;
            t.mana = Math.max(0, t.mana - 20);
            st.secrecy.violation = 4;
            if (ruled) sanction(st, t);
            else st.events.push({ type: 'overseer', id: t.id, vis: 'public', day: st.war.day, phase: st.war.phase, notes: [`감독관이 ${t.id === st.player.campId ? '플레이어' : nameOf(t)} 진영에 은닉 위반 제재(마력 -20)`] });
        }
    }
}

/** 한 구간을 진행: NPC 행동 → 노출·마력·타이머 → 종료 판정 → 구간/일 이동 */
export function advanceWorld(st, rng) {
    const P = playerCamp(st);
    const queue = [];
    if (st.war.finale) { const L = alive(st); const fz = zoneOf(L[0]?.zone)?.neutral ? 'forest' : L[0]?.zone; for (const x of L) { x.truce = {}; delete x.inside; if (x.zone !== fz) { x.zone = fz; x.hidden = false; } } }
    for (const c of active(st)) {
        if (P && c.id === P.id && st.player.role !== 'supervisor') continue; // 플레이어 진영은 직접 행동
        if (st.pending.encounter && c.id === st.pending.encounter.by) continue;
        npcTurn(st, c, rng, queue);
    }
    npcBetrayal(st, rng);
    runNpcCombat(st, rng, queue);
    maskerlessTick(st);
    supervisorStep(st, rng);
    blackStep(st, rng);
    // 노출 자연 감소
    for (const c of alive(st)) { c.exposure = Math.max(0, c.exposure - 1); }
    regen(st);
    joinStep(st);
    rulerMove(st, rng);
    // 성배 각성: 둘만 남으면 피날레
    const left = alive(st);
    if (!st.war.finale && st.war.size >= 4 && left.length >= 2 && left.length <= (st.war.size >= 6 ? 3 : 2)) {
        st.war.finale = true;
        st.events.push({ type: 'finale', vis: 'public', day: st.war.day, phase: st.war.phase, notes: [`성배가 각성했다. 남은 ${left.length}개 진영은 서로를 피할 수 없다.${left.some(c => c.bound) ? ' 룰러의 공격 금지도 풀렸다.' : ''}`] });
        for (const c of left) { c.truce = {}; c.bound = 0; }
    }
    pruneAlliances(st);
    judgement(st, rng, rec => afterClash(st, rec));
    const end = checkEnding(st);
    const foe = campById(st, st.pending.encounter?.by);
    // 습격한 직후 룰러에게 공격을 금지당한 진영은 물러난다.
    if (st.pending.encounter && (end || !foe?.alive || foe.zone !== P?.zone || foe.bound)) {
        st.pending.encounter = null;
        st.events = st.events.filter(e => e.type !== 'encounter');
    }
    // 구간/일 이동
    st.war.turn += 1;
    const dayEnded = st.war.phase === 3;
    const expired = dayEnded && st.war.day >= st.war.maxDay;
    if (dayEnded) endOfDay(st, rng);
    if (end || expired) {
        st.war.ended = unveil(st, end || forcedEnding(st));
        st.pending.encounter = null;
        st.events = st.events.filter(e => e.type !== 'encounter');
    } else if (dayEnded) {
        st.war.day += 1;
        st.war.phase = 0;
    } else st.war.phase += 1;
    return { end: st.war.ended, dayEnded };
}

function endOfDay(st, rng) {
    for (const c of alive(st)) {
        c.mana = clamp(c.mana + 10, 0, 100);
        if (c.wound > 0 && rng() < 0.25) c.wound -= 1;
    }
    const falls = [...new Set([...st.log, ...st.events].filter(e => e.day === st.war.day).flatMap(e => e.type === 'vanish' ? [e.id] : e.fell ?? []))];
    st.summaries.push({
        day: st.war.day,
        alive: active(st).length,
        size: st.war.size - st.camps.filter(c => c.dormant).length,
        fallen: falls,
        violation: st.secrecy.violation,
    });
}

export function checkEnding(st) {
    const left = alive(st);
    const P = playerCamp(st);
    if (st.player.role === 'servant' && P && !P.alive) return { type: 'player_fell', winner: null, note: '서번트로 참전한 플레이어가 소멸했다.' };
    if (st.player.role === 'master' && P) {
        if (!P.master.alive) return { type: 'player_dead', winner: null, note: '플레이어(마스터)가 사망했다.' };
        if (!P.alive) {
            // 서번트를 잃은 마스터: 교회 보호 판정은 확장에서 서술. 엔진은 탈락으로 처리
            return { type: 'player_lost_servant', winner: null, note: '플레이어의 서번트가 소멸했다.' };
        }
    }
    if (flooded(st)) return { type: 'black_flood', winner: null, note: '성배에서 넘친 검은 진흙이 도시를 삼켰다. 누구의 소원도 이루어지지 않았다.' };
    if (left.length === 1) {
        const [c] = left;
        if (awaitsJudgement(st, c)) return null; // 토벌 대상은 룰러를 넘어서야 한다
        if (isIrregular(c) && !c.seat) return { type: 'unrecognized', winner: null, survivor: c.id, note: '이레귤러가 마지막까지 남았지만, 누구의 자리도 빼앗지 못해 성배가 응답하지 않았다.' };
        if (corrupted(st)) return { type: 'black_wish', winner: c.id, note: '마지막까지 남은 진영이 소원을 빌었지만, 검게 물든 성배는 그 소원을 뒤틀어 이루었다.' };
        return { type: 'last_standing', winner: c.id, note: st.ruler && !st.ruler.alive ? '토벌 대상이 룰러마저 쓰러뜨리고 성배를 얻었다.' : '마지막까지 남은 진영이 성배를 얻었다.' };
    }
    if (left.length === 0) return { type: 'annihilation', winner: null, note: '전 진영이 소멸했다.' };
    return null;
}

function forcedEnding(st) {
    const left = alive(st);
    const sc = left.map(c => ({ c, s: c.kills * 3 + (4 - c.wound) + (c.master.alive ? 2 : 0) + c.mana / 50 }));
    sc.sort((a, b) => b.s - a.s);
    const top = sc[0]?.c ?? null;
    return { type: 'time_up', winner: null, leading: top ? top.id : null, survivors: left.map(c => c.id), note: '14일차가 종료되었다. 성배는 미결 상태로 남았다.' };
}

// ---------- 한 사이클 (플레이어 행동 → 월드) ----------
export function takeTurn(st, actionId, rng) {
    if (st.war.ended) return {ok:false, error:'종료된 전쟁입니다.'};
    const saved = st.events;
    st.events = [];
    const res = applyPlayerAction(st, actionId, rng);
    if (!res.ok) { st.events = saved; return res; }
    // 플레이어 행동 직후 종료 판정 (플레이어 탈락 등)
    const pre = checkEnding(st);
    if (pre) { st.war.ended = unveil(st, pre); st.war.turn++; }
    let adv = { end: st.war.ended, dayEnded: false };
    if (!st.war.ended) adv = advanceWorld(st, rng);
    res.advance = adv;
    // 로그 누적(최근 120개 유지)
    for (const e of st.events) st.log.push(e);
    if (st.log.length > 120) st.log.splice(0, st.log.length - 120);
    st.lead = st.war.ended ? null : leadOf(st, res);
    st.pending.menu = st.war.ended ? [] : buildMenu(st, rng);
    return res;
}

export function startWar(st, rng) {
    initRelations(st);
    initTrust(st);
    const P = playerCamp(st);
    if (P) P.inside = true; // 소환한 곳에 파트너와 둘만 있는 채로 시작한다
    st.pending.menu = buildMenu(st, rng);
    return st;
}

// ---------- 시각화 가능한 요약 ----------
export function statusLine(st) {
    const P = playerCamp(st);
    const base = `${st.war.day}일차 ${PHASES[st.war.phase]} (${st.war.turn + (st.war.ended ? 0 : 1)}/${st.war.maxDay * 4})`;
    const left = alive(st).length;
    return { base, alive: `${left}/${st.war.size}`, violation: st.secrecy.violation, P };
}

// ---------- 페르소나 포인트 예산 검증 ----------
export const CLASS_BASE_SUM = { saber: 18, lancer: 15, archer: 11, rider: 12, caster: 14, assassin: 13, berserker: 9 };
export const BUDGET = {
    saber: { low: 16, std: 19, high: 22 }, lancer: { low: 14, std: 19, high: 21 }, archer: { low: 14, std: 17, high: 22 },
    rider: { low: 15, std: 18, high: 20 }, caster: { low: 11, std: 14, high: 18 }, assassin: { low: 11, std: 16, high: 19 },
    berserker: { low: 13, std: 18, high: 20 },
    avenger: { low: 14, std: 18, high: 21 }, alterEgo: { low: 14, std: 18, high: 21 }, moonCancer: { low: 13, std: 17, high: 20 },
    foreigner: { low: 13, std: 17, high: 20 }, pretender: { low: 13, std: 17, high: 20 }, shielder: { low: 14, std: 18, high: 21 },
    ruler: { low: 14, std: 18, high: 21 },
};
/** 같은 약점을 여러 번 적어도 하나로 센다 */
export const uniqueWeaknesses = list => [...new Set((list ?? []).map(w => String(w ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean))];
/** 능력치 한 칸의 점수. EX(6)는 규격 외라 A보다 3점 비싸고, 클래스 범위를 따지지 않는다 */
export const statCost = v => v === 6 ? 8 : v;
/** 보구 EX는 능력치 점수에서 3점을 쓴다 */
export const EX_NP_COST = 3;
/** persona = {cls, stats:{str,end,agi,mag,luk} (1~6), nps:[{name,rank}], weaknesses:[...]} */
export function validateServantPersona(p, difficulty = 'std') {
    const errs = [];
    const b = CLASS_BASE[p.cls];
    if (!b) return { ok: false, errs: ['알 수 없는 클래스'], total: 0, budget: 0 };
    const keys = ['str', 'end', 'agi', 'mag', 'luk'];
    let total = 0;
    keys.forEach((k, i) => {
        const v = p.stats?.[k];
        if (!(v >= 1 && v <= 6)) errs.push(`${k}: 1(E)~6(EX) 범위여야 함`);
        else {
            total += statCost(v);
            if (v < 6 && Math.abs(v - b[i]) > 2) errs.push(`${k}: 클래스 기본(${b[i]})에서 ±2 이내여야 함`);
        }
    });
    const nps = p.nps ?? [];
    if (nps.length < 1) errs.push('보구가 1개 이상 필요');
    if (nps.length > 3) errs.push('보구는 최대 3개');
    for (const n of nps) { const r = parseRank(n.rank); if (r.v == null) errs.push(`보구 '${n.name}': 랭크는 E~A와 EX만 허용`); if (r.ex) total += EX_NP_COST; }
    const weak = uniqueWeaknesses(p.weaknesses);
    if (weak.length < 1) errs.push('약점이 1개 이상 필요');
    const refund = Math.min(2, Math.max(0, weak.length - 1));
    const budget = (BUDGET[p.cls]?.[difficulty] ?? BUDGET[p.cls].std) + refund;
    if (total > budget) errs.push(`포인트 초과: ${total} > ${budget}`);
    return { ok: errs.length === 0, errs, total, budget };
}

/** 서번트 페르소나 → initCamp용 personaServant */
export function personaToServant(p) {
    const n0 = p.nps?.[0] ?? { name: '불명', rank: 'C' };
    const np = parseRank(n0.rank).v ?? 3;
    return {
        stats: { str: p.stats.str, end: p.stats.end, agi: p.stats.agi, mag: p.stats.mag, luk: p.stats.luk, np },
        mr: p.mr ?? 0,
        np: { name: n0.name, rank: n0.rank, range: p.nps?.[0]?.range ?? 'person' },
    };
}
