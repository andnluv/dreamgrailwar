// 전쟁 결산 — 기록을 모으고 카드에 담을 내용을 정한다 (순수 로직, DOM 비의존)
// 진행 기록(st.log)은 최근 120건만 남으므로 탈락과 활약은 구간마다 st.recap에 따로 쌓는다.
import { PHASES, TIER_KO, campById, playerCamp, nameOf, ko, josa } from './engine.js';
import { WAR_TYPES, isIrregular } from './special.js';
import { npcFaces } from './masters.js';
import { trustStage } from './relations.js';
import { blackShown } from './black.js';
import { PORTRAITS, CUTS } from './portraits.js';

const LOG_MAX = 120; // engine.js가 남기는 진행 기록의 수
const blank = () => ({ falls: {}, masters: {}, clashes: 0, nps: 0, best: null, acts: {} });

/** 사건을 결산 기록에 더한다 */
function tally(t, events, st) {
    const me = st.player.campId;
    for (const e of events) {
        const at = { day: e.day, phase: e.phase };
        const slayer = id => campById(st, id)?.slayer ?? null;
        if (e.type === 'vanish') t.falls[e.id] = { ...at, by: slayer(e.id), how: 'vanish' };
        for (const id of e.fell ?? []) t.falls[id] = e.type === 'shadow' ? { ...at, by: slayer(id), how: slayer(id) ? 'vanish' : 'shadow' } :
            { ...at, by: id === e.a ? e.d : e.a, how: 'clash' };
        if (!['clash', 'strike'].includes(e.type)) continue;
        if (e.type === 'strike' && e.notes?.includes('마스터 사망')) t.masters[e.d] = { ...at, by: e.a };
        if (!me || ![e.a, e.d].includes(me)) continue;
        t.clashes += 1;
        if (e.a !== me) continue;
        if (e.mode === 'np' && e.tier !== 'fizzle') t.nps += 1;
        // 가장 큰 한 수. 상대를 쓰러뜨린 공격을 먼저 꼽는다.
        const score = e.margin + (e.fell?.includes(e.d) || e.notes?.includes('마스터 사망') ? 100 : 0);
        if (['crush', 'hit'].includes(e.tier) && !(score <= t.best?.score))
            t.best = { ...at, score, to: e.d, mode: e.type === 'strike' ? 'strike' : e.mode, tier: e.tier, np: e.np, down: score >= 100 };
    }
    return t;
}

/** 구간이 끝날 때마다 부른다. 이 기능이 없던 때에 시작한 전쟁은 남아 있는 기록에서 이어 간다 */
export function recordTurn(st, res) {
    if (st.recap) tally(st.recap, st.events, st);
    else st.recap = fromLog(st, st.war.turn > 1);
    const { type } = res.action;
    if (type !== 'mediate' || res.recs.some(r => r.type === 'mediate' && r.ok)) st.recap.acts[type] = (st.recap.acts[type] ?? 0) + 1;
}
/** late는 행동 횟수를 처음부터 세지 못했다는 뜻, cut은 앞부분의 사건이 이미 지워졌다는 뜻이다 */
const fromLog = (st, late) => ({ ...tally(blank(), st.log ?? [], st), ...(late && { late }), ...(st.log?.length >= LOG_MAX && { cut: true }) });

// ---------- 이름 바꾸기 ----------
/** 플레이어가 직접 지은 글에서 원래 이름을 지운다. 성과 이름을 따로 쓴 경우도 바꾼다 */
export function renamer(original, name) {
    if (!original || original === name) return s => s;
    const parts = original.split(/[\s·・=＝]+/).filter(x => [...x].length > 1);
    if (/^[가-힣]{3,4}$/.test(original)) parts.push(original.slice(1));
    const re = new RegExp([original, ...parts].sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    return s => s == null ? s : String(s).replace(re, () => name);
}

// ---------- 카드 내용 ----------
export const NO_NAME = '무명';
const MODE = { melee: '근접 교전', magic: '마술 공격', np: '보구 해방', strike: '마스터 습격' };
const ROLE = { master: '마스터로 참전', servant: '서번트로 참전', supervisor: '감독관으로 지켜봄' };
const when = x => x.day ? `${x.day}일차${x.phase == null ? '' : ' ' + PHASES[x.phase]}` : '';
const known = (id, set) => set.includes(id) ? id : null;

/** 카드에 쓸 플레이어의 원래 이름. 감독관은 이름이 없다 */
export const playerName = st => {
    const P = playerCamp(st);
    return !P ? null : (st.player.role === 'servant' ? st.persona?.name : P.master?.name) || '';
};
/** 이 전쟁의 플레이어가 숨은 결말을 이미 아는가. 모르면 화면에 선택 칸도 보이지 않는다 */
export const sawBlack = st => !!st.black?.known;
/** 끝까지 밝히지 못한 정체가 남아 있는가 */
export const hasSecrets = st => st.camps.some(c => c.id !== st.player.campId && (c.trueNameLevel < 3 || !c.masterKnown)) || (!!st.ruler && st.ruler.trueNameLevel < 3);

function verdict(st, black) {
    const e = st.war.ended, mine = e.winner && e.winner === st.player.campId;
    const lost = { player_fell: '소멸하여 전쟁에서 탈락했다.', player_dead: '마스터가 쓰러져 전쟁에서 탈락했다.', player_lost_servant: '서번트를 잃고 전쟁에서 탈락했다.' }[e.type];
    if (lost) return { title: '패배', note: lost };
    const plain = { time_up: '미결', unrecognized: '응답 없음', annihilation: '전원 소멸' }[e.type];
    if (plain) return { title: plain, note: e.note };
    // 숨은 결말을 가릴 때도 거짓은 쓰지 않는다. 승자와 끝난 때만 남긴다.
    if (e.type === 'black_flood') return black ? { title: '범람', note: e.note } : { title: '승자 없음', note: '누구의 소원도 이루어지지 않은 채 전쟁이 끝났다.' };
    if (e.type === 'black_wish' && black) return { title: '뒤틀린 소원', note: e.note };
    if (e.winner) return { title: mine ? '승리' : '승자 결정', note: e.type === 'black_wish' ? '마지막까지 남은 진영이 전쟁의 승자가 되었다.' : e.note };
    return { title: '종결', note: e.note ?? '' };
}

/**
 * 카드에 담을 내용. name은 바꿔 쓸 플레이어 이름, open은 밝히지 못한 정체까지 공개, hide는 숨은 결말 가리기.
 * 원래 이름은 여기에서 모두 바뀌므로 그림과 코드에는 남지 않는다.
 */
export function buildRecap(st, byNo, { name = playerName(st), open = false, hide = false, showBot = false } = {}) {
    const P = playerCamp(st), role = st.player.role, e = st.war.ended;
    const black = sawBlack(st) && !hide;
    const t = st.recap ?? fromLog(st, true);
    const shown = name?.trim() || NO_NAME, mask = renamer(playerName(st), shown);
    const self = role === 'servant';
    const npcs = npcFaces(st.camps.map(c => c.master ?? {}));
    const servantName = c => { const s = byNo.get(c.servantNo); return s?.ko || s?.name || '이름 불명'; };
    const cls = c => c === P || open ? ko(c.cls) + (c !== P && c.mark ? ' ' + c.mark : '') : nameOf(c);
    const seen = c => c === P || open || c.trueNameLevel >= 3;
    const met = c => c === P || open || c.masterKnown;

    const partner = () => ({ name:showBot ? st.bot.profile.name : '계약 파트너', pic:showBot ? 'bot' : null });
    const servant = c => c === P && !self && st.bot ? partner() : c === P && self ? { name: shown, pic: 'player' } : { name: servantName(c), pic: known('s-' + c.servantNo, PORTRAITS) };
    const master = c => {
        const m = c.master ?? {}, i = st.camps.indexOf(c);
        if (i < 0 || m.kind === 'none') return null;
        if (c === P && self && st.bot) return partner();
        if (c === P && !self) return { name: shown, pic: 'player' };
        return { name: m.name || NO_NAME, pic: known('m-' + (m.kind === 'canon' ? m.key : npcs[i]), PORTRAITS) };
    };
    const by = id => {
        const c = campById(st, id);
        return !c ? null : c === P ? (self ? shown : '내 ' + ko(c.cls)) : cls(c);
    };
    const fall = c => {
        const f = t.falls[c.id];
        if (f) return f;
        const day = st.summaries?.find(s => s.fallen?.includes(c.id))?.day; // 기록이 지워진 예전 전쟁은 날짜만 안다
        return { day, by: null };
    };
    const fate = c => {
        if (c.dormant) return { tone: 'none', text: '끝내 나타나지 않음' };
        if (c.alive) {
            const lost = c.master?.alive === false && t.masters[c.id];
            if (lost) return { tone: 'dead', at: when(lost), text: `${by(lost.by)}에게 마스터 사망`, mine: lost.by === P?.id, order: lost };
            if (e.winner === c.id) return { tone: 'win', text: '승자' };
            return { tone: 'live', text: c.master?.alive === false ? '마스터 사망' : '생존' };
        }
        const f = fall(c), foe = by(f.by);
        const text = foe ? `${foe}에게 ${f.how === 'vanish' ? '마스터를 잃고 ' : ''}소멸` : f.how === 'shadow' && black ? '검은 그림자에게 소멸' : '소멸 (상대 불명)';
        return { tone: 'dead', at: when(f), text, mine: !!P && f.by === P.id, order: f };
    };
    const row = c => ({
        cls: cls(c), me: c === P, ...fate(c),
        tag: c === st.ruler ? '중립 심판' : isIrregular(c) && cls(c) !== '이레귤러' ? '이레귤러' : '',
        servant: seen(c) && !(c.dormant && !open) ? servant(c) : null, master: met(c) && !(c.dormant && !open) ? master(c) : null,
    });
    // 살아남은 진영부터, 그다음은 오래 버틴 순서로 적는다.
    const rank = r => ({ win: 1e6, live: 1e5, none: -1 }[r.tone] ?? (r.order.day ?? 0) * 4 + (r.order.phase ?? 0));
    const rows = st.camps.map(row).sort((a, b) => rank(b) - rank(a));
    if (st.ruler) rows.push(row(st.ruler));

    const others = st.camps.filter(c => c !== P && !c.dormant);
    const downed = Math.max(Object.values(t.falls).filter(f => P && f.by === P.id).length, P?.kills ?? 0);
    const names = [`${others.filter(c => c.trueNameLevel >= 3).length}/${others.length}`, '밝혀낸 진명'];
    const act = k => [t.acts[k] ?? 0, { warn: '경고 발령', cover: '은닉 작업', mediate: '중재 성공' }[k]];
    const stats = P ? [[downed, '쓰러뜨린 상대'], ...(t.cut ? [] : [[t.clashes, '교전'], [t.nps, '보구 해방']]), names] :
        [...(t.late ? [] : ['warn', 'cover', 'mediate'].map(act)), names];

    const facts = [];
    const b = t.best, foe = b && campById(st, b.to);
    if (foe) {
        const how = MODE[b.mode] ?? '공격', who = by(b.to), np = b.mode === 'np' && b.np && (!st.bot || self) ? ` 「${self ? mask(b.np) : b.np}」` : '';
        const what = b.down ? `${who}${b.mode === 'strike' ? '의 마스터를' : josa(who, '를', '을')} 쓰러뜨림` : b.tier === 'crush' ? `${who}${josa(who, '를', '을')} ${TIER_KO.crush}` : `${who}에게 ${TIER_KO[b.tier]}`;
        facts.push(['최고의 한 수', `${when(b)}, ${how}${josa(how, '로', '으로')} ${what}${np}`]);
    }
    const bond = P && trustStage(st);
    if (bond) facts.push(['파트너와의 사이', bond]);
    if (!P) facts.push(['은닉 위반 제재', `${st.secrecy?.alert ?? 0}회`]);
    if (black) facts.push(['성배의 오염', st.black.purged ? '핵을 봉인해 정화함' : `${st.black.taint}/100, 봉인 ${st.black.seal}/3`]);

    // 위쪽에는 내 진영을 싣고, 감독관이면 승자를 싣는다.
    const lead = P ?? campById(st, e.winner);
    // 마스터가 쓰러져 진 전쟁에는 어느 장면도 맞지 않아 싣지 않는다.
    const scene = lead && seen(lead) && (!lead.alive || lead.master?.alive) && known(`s-${lead.servantNo}-${lead.alive ? 'summon' : 'death'}`, Object.keys(CUTS));
    const size = st.war.size ?? st.camps.length, type = st.war.type ?? 'standard';
    return {
        tint: black && blackShown(st) ? 'black' : 'gold',
        ...verdict(st, black),
        meta: [`${when(st.war)}에 끝남`, type === 'standard' ? `정규 ${size}기` : WAR_TYPES[type], ROLE[role]].filter(Boolean),
        lead: lead && {
            cls: cls(lead), servant: seen(lead) ? servant(lead) : null, master: met(lead) ? master(lead) : null, me: P ? (self ? 'servant' : 'master') : null,
            seals: lead.master?.seals, emblem: lead.master?.emblem, scene: scene && { id: scene, x: CUTS[scene] },
        },
        stats, facts, rows,
    };
}
