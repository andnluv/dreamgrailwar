// 파트너 신뢰, 진영 우호도와 동맹 (순수 로직). 수치는 여기서만 바꾸고 AI는 결과를 서술만 한다.
import { TIES } from './masters.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pair = (a, b) => [a, b].sort().join('|');
const camp = (st, id) => st.camps.find(c => c.id === id) ?? (st.ruler?.id === id ? st.ruler : undefined);

// ---------- 진영 우호도 ----------
/** 두 마스터의 원작 인연. 없으면 null */
export function tieOf(a, b) {
    const x = a?.master?.key, y = b?.master?.key;
    if (!x || !y) return null;
    const row = TIES.find(([p, q]) => (p === x && q === y) || (p === y && q === x));
    return row ? { value: row[2], text: row[3] } : null;
}
export const relation = (st, a, b) => st.relations?.[pair(a, b)] ?? 0;
export function shiftRelation(st, a, b, n) {
    st.relations ??= {};
    st.relations[pair(a, b)] = clamp(relation(st, a, b) + n, -5, 5);
}
export function initRelations(st) {
    st.relations = {};
    st.alliances = [];
    for (const [i, a] of st.camps.entries()) for (const b of st.camps.slice(i + 1)) {
        const tie = tieOf(a, b);
        if (tie) shiftRelation(st, a.id, b.id, tie.value);
        // 명부에 없는 참가자는 경계를 받고 시작한다.
        if ([a, b].some(c => c.contractKind === 'irregular')) shiftRelation(st, a.id, b.id, -1);
    }
}

// ---------- 동맹 ----------
const findAlliance = (st, a, b) => (st.alliances ?? []).find(x => pair(x.a, x.b) === pair(a, b));
export const allied = (st, a, b) => !!findAlliance(st, a, b);
export const allyOf = (st, id) => {
    const x = (st.alliances ?? []).find(v => v.a === id || v.b === id);
    return x ? camp(st, x.a === id ? x.b : x.a) : null;
};
/** 플레이어가 알고 있는 동맹만 돌려준다 */
export const knownAlly = (st, id) => {
    const ally = allyOf(st, id);
    return ally && (findAlliance(st, id, ally.id).known || [id, ally.id].includes(st.player.campId)) ? ally : null;
};
export function revealAlliance(st, id) {
    const ally = allyOf(st, id), x = ally && findAlliance(st, id, ally.id);
    if (!x || x.known) return null;
    x.known = true;
    return ally;
}
export function canAlly(st, a, b) {
    const A = camp(st, a), B = camp(st, b);
    return !st.war.finale && A.alive && B.alive && !A.hunted && !B.hunted && !!A.truce[b] && relation(st, a, b) >= 2 && !allyOf(st, a) && !allyOf(st, b);
}
export function formAlliance(st, a, b) {
    (st.alliances ??= []).push({ a, b, known: false });
}
/** 배신: 동맹과 휴전을 끝내고 모든 생존 진영과의 우호도에 반영한다 */
export function betray(st, a, b) {
    const A = camp(st, a), B = camp(st, b);
    st.alliances = st.alliances.filter(x => pair(x.a, x.b) !== pair(a, b));
    delete A.truce[b];
    delete B.truce[a];
    shiftRelation(st, a, b, -10);
    for (const c of st.camps) if (c.alive && c.id !== a && c.id !== b) shiftRelation(st, a, c.id, -1);
}
export function pruneAlliances(st) {
    st.alliances = st.war.finale ? [] : (st.alliances ?? []).filter(x => camp(st, x.a).alive && camp(st, x.b).alive);
}
/** 같은 구역의 동맹이 도울 수 있으면 그 진영 */
export function jointAlly(st, A, D) {
    const ally = allyOf(st, A.id);
    return ally && ally.id !== D.id && ally.alive && ally.zone === A.zone && ally.wound < 3 ? ally : null;
}

/** 플레이어 진영과의 현재 관계. 표시할 것이 없으면 null */
export function standing(st, id) {
    const P = camp(st, st.player.campId), c = camp(st, id);
    if (!P || !c.alive) return null;
    if (allied(st, P.id, id)) return 'ally';
    if (P.truce[id]) return 'truce';
    return relation(st, P.id, id) <= -3 ? 'foe' : null;
}

// ---------- 파트너 신뢰 ----------
// 영주를 아끼는 마스터도 대화와 전투만으로 유대(8)에 이를 수 있다.
const TRUST = { // [변화, 이 이유로 오를 수 있는 한도, 표시 문구]
    talk: [1, 8, '파트너와 대화를 나눴다'],
    win: [1, 10, '함께 싸워 유효타를 냈다'],
    rescue: [1, 10, '영주로 위기를 함께 넘겼다'],
    reckless: [-1, 0, '중상을 입은 채 먼저 공격했다'],
    drain: [-1, 0, '보구로 마력을 거의 소진했다'],
    command: [-1, 0, '영주로 공격을 강제했다'],
    betray: [-2, 0, '동맹을 배신했다'],
};
export function initTrust(st) {
    const P = camp(st, st.player.campId);
    const mine = st.persona?.align, theirs = st.player.role === 'servant' ? P?.master?.align : P?.align;
    const match = [0, 1].filter(i => mine?.[i] && mine[i] === theirs?.[i]).length;
    st.trust = P ? { value: 4 + match, day: 0, up: 0, down: 0, used: [] } : null;
}
/** 신뢰를 바꾼다. 하루에 최대 +1, -2이고 같은 이유는 하루 한 번만 센다. 바뀌었으면 표시 문구를 돌려준다 */
export function shiftTrust(st, why) {
    if (!st.trust || !camp(st, st.player.campId)?.master.alive) return null;
    if (st.trust.day !== st.war.day) Object.assign(st.trust, { day: st.war.day, up: 0, down: 0, used: [] });
    const t = st.trust, [n, cap, text] = TRUST[why];
    if (t.used.includes(why)) return null;
    const step = n > 0 ? Math.min(n, 1 - t.up, Math.max(0, cap - t.value)) : -Math.min(-n, 2 - t.down, t.value);
    if (!step) return null;
    t.used.push(why);
    if (step > 0) t.up += step; else t.down -= step;
    t.value += step;
    return `파트너의 신뢰가 ${step > 0 ? '깊어졌다' : '흔들렸다'} (${text})`;
}
export const TRUST_STAGES = ['불신', '서먹함', '신뢰', '유대'];
export const trustStage = st => {
    if (!st.trust || !camp(st, st.player.campId)?.master.alive) return null;
    const v = st.trust.value;
    return TRUST_STAGES[v <= 2 ? 0 : v <= 5 ? 1 : v <= 7 ? 2 : 3];
};
export function trustMod(st, id) {
    if (id !== st.player.campId) return 0;
    return { 불신: -1, 유대: 1 }[trustStage(st)] ?? 0;
}
export const canTalk = st => !!trustStage(st) && !(st.trust.day === st.war.day && st.trust.used.includes('talk')) && st.trust.value < TRUST.talk[1];
/** 서번트 플레이어가 마스터에게 영주를 청할 수 있는가 */
export const canPlead = st => ['신뢰', '유대'].includes(trustStage(st));
