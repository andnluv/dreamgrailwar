// 로스터 생성·프롬프트 빌드 (순수 로직)
import { REGULAR, EXTRA, candidates } from './pool.js';
import { ko, nameOf } from './engine.js';
import { knownAlly, standing, tieOf, trustStage } from './relations.js';
import { isIrregular, isOutsider, warRules } from './special.js';
import { blackRules } from './black.js';
import { weaknessFor } from './weakness.js';
import { partnerPrompt } from './partner.js';
import { storyOf } from './persona.js';

const STAT_LABEL = [['strength', '근력'], ['endurance', '내구'], ['agility', '민첩'], ['magic', '마력'], ['luck', '행운'], ['np', '보구']];
function detailText(s, known) {
    const d = s.detail;
    const lines = [];
    if (d?.passives?.length) lines.push(`    클래스 스킬: ${d.passives.join(', ')}`);
    if (d?.skills?.length) lines.push(`    스킬: ${d.skills.map(k => k.n + (k.d ? ` (${k.d})` : '')).join(' / ')}`);
    if (d?.npDetail) lines.push(`    보구 효과: ${d.npDetail}`);
    if (d?.origin) lines.push(`    출전: ${d.origin}${d.region ? ' / ' + d.region : ''}`);
    const w = known ? weaknessFor(s) : [];
    if (w.length) lines.push(`    약점: ${w.map(x => x.t).join(' ; ')}`);
    return lines.length ? '\n' + lines.join('\n') : '';
}
const statText = st => (st ? STAT_LABEL.map(([k, l]) => `${l} ${st[k] ?? '?'}`).join(' / ') : null);

const RANGE_KO = { person: '대인', army: '대군', fortress: '대성', fort: '대성', nation: '대국', world: '대계', other: '특수' }; // fort는 v0.14.0까지 저장한 페르소나의 값
export const className = ko;
export const rosterNP = np => '보구 ' + np.name + ' (' + np.rank + ', ' + (RANGE_KO[np.range] || '특수') + ')';
export const npText = np => `보구 ${RANGE_KO[np.range] || '특수'}${np.rank ? ' ' + np.rank : ''}`;

// 고정 구성 프리셋 (이름 일부 일치, 클래스별 1기). 일치 항목이 없으면 해당 클래스는 랜덤으로 대체한다.
export const PRESETS = {
    fuyuki5: { label: '후유키 5차 구성', war: 'fuyuki5', picks: { saber: /^(?:Altria|Artoria) Pendragon$/, archer: /^Emiya$/i, lancer: /^Cu Chulainn$/, rider: /^Medusa$/, caster: /^Medea$/, assassin: /^Sasaki Kojirou?$/, berserker: /^Heracles$/ } },
    fuyuki4: { label: '후유키 4차 구성', war: 'fuyuki4', picks: { saber: /^(?:Altria|Artoria) Pendragon$/, archer: /^Gilgamesh$/, lancer: /^Diarmuid/, rider: /^Iskandar$/, caster: /^Gilles de Rais$/, assassin: /^Hassan of the Hundred/, berserker: /^Lancelot/ } },
};

const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

function rand(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }
/** 같은 인물인지 견줄 이름. 클래스나 괄호 표기가 달라도 같은 인물로 본다 */
export const identity = s => s.botId ? 'bot:' + s.botId : norm(s.name).replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();

/**
 * @param {Array} servants 풀 전체
 * @param {{mode:'fixed'|'random'|'select', size:number, preset?:string, picks?:Object, eventServants?:boolean, rng?:Function, warType?:string}} o
 * 특수전은 정규 7클래스에 이레귤러나 중립 룰러를 더하므로 size를 보지 않는다. 룰러는 roster와 따로 돌려준다.
 */
export function generateRoster(servants, o) {
    const rng = o.rng ?? Math.random;
    const usable = candidates(servants, o);
    const byClass = c => usable.filter(s => s.cls === c);
    const used = new Set();
    const identities = new Set((o.bot?.same ?? []).filter(k => k.startsWith('s:')).map(k => k.slice(2)));
    const available = s => !used.has(s.no) && !identities.has(identity(s));
    const roster = [];
    const take = (s) => { if (s && available(s)) { used.add(s.no); identities.add(identity(s)); roster.push(s); return true; } return false; };
    const warnings = [];

    if (o.partner) take(o.partner);
    const outsider = isOutsider(o); // 플레이어가 여덟 번째 계약이면 정규 7클래스를 모두 채운다
    const classes = REGULAR.filter(cls => outsider || cls !== o.partner?.cls);
    if (o.mode === 'select') classes.sort((a,b) => Number(!!o.picks?.[b]) - Number(!!o.picks?.[a]));
    for (const cls of classes) {
        let pick = null;
        if (o.mode === 'select' && o.picks?.[cls] != null) {
            pick = usable.find(s => s.cls === cls && s.no === Number(o.picks[cls]));
            if (!pick) throw new Error(className(cls) + ' 지정이 후보 범위를 벗어났습니다.');
            // 새 전쟁은 summon.js의 checkPicks가 먼저 막는다. 그 전에 저장된 소환 준비도 이어 갈 수 있게 대체한다.
            if (!available(pick)) { pick = null; warnings.push(`${className(cls)}: 지정한 서번트가 다른 진영과 같은 인물이라 랜덤으로 대체`); }
        } else if (o.mode === 'fixed' && PRESETS[o.preset]) {
            const re = PRESETS[o.preset].picks[cls];
            pick = servants.find(s => s.cls === cls && re.test(norm(s.name)));
            if (pick && !available(pick)) pick = null;
            if (!pick) warnings.push(`${className(cls)}: 프리셋 항목을 풀에서 찾지 못해 랜덤으로 대체`);
        }
        if (!pick) {
            const cand = byClass(cls).filter(s => available(s));
            if (!cand.length) { warnings.push(`${className(cls)}: 선택 가능한 서번트가 없음`); continue; }
            pick = rand(cand, rng);
        }
        take(pick);
    }
    if (roster.length !== REGULAR.length + Number(outsider)) throw new Error('정규 7클래스 편성에 필요한 후보가 부족합니다.');
    if (['irregular', 'ruler'].includes(o.warType)) {
        const draw = (list, who) => {
            const cand = usable.filter(s => list.includes(s.cls) && available(s));
            if (!cand.length) throw new Error(who + '로 부를 후보가 풀에 없습니다. FGO 최신 풀을 다시 받아 주세요.');
            return rand(cand, rng);
        };
        if (o.warType === 'ruler') return { roster, warnings, ruler: draw(['ruler'], '중립 룰러') };
        if (!outsider) take(draw(EXTRA, '이레귤러'));
        return { roster, warnings };
    }
    // 8기 이상: 남은 풀에서 클래스 제한 없이 추가 (extraClass 포함 가능)
    while (roster.length < o.size) {
        const cand = usable.filter(s => available(s) && (s.regular || o.extraClasses && EXTRA.includes(s.cls)));
        if (!cand.length) { warnings.push('추가 인원을 채울 풀이 부족'); break; }
        take(rand(cand, rng));
    }
    if (roster.length < o.size) throw new Error('추가 인원을 채울 후보가 부족합니다.');
    return { roster: roster.slice(0, Math.max(o.size, 0)), warnings };
}

/** 풀 항목의 표시 이름: 한글(영어). 한글이 추정이면 끝에 '*' */
export function dname(s) {
    if (!s) return '?';
    return s.ko ? `${s.ko}${s.koEst ? '*' : ''} (${s.name})` : s.name;
}

/** 로스터 + 마스터 배열 → 채팅 상태의 camps 배열 */
export function toCamps(roster, masters = []) {
    return roster.map((s, i) => ({
        id: 'c' + (i + 1),
        servantNo: s.no,
        cls: s.cls,
        alive: true,
        trueNameLevel: 0, // 0 클래스만 / 1 외형·성향 / 2 보구 / 3 진명
        weaknessKnown: false,
        masterKnown: false,
        master: masters[i] ?? { kind: 'npc', name: null },
        status: [],
    }));
}

/**
 * 유저 역할 반영. master: 한 진영의 마스터가 유저. servant: 한 진영의 서번트가 유저의 오리지널 서번트(마스터는 원작/NPC 그대로).
 * supervisor: 진영 소속 없음. campIndex 미지정이면 랜덤.
 */
export function applyPlayer(camps, role, rng = Math.random, campIndex = null) {
    const player = { role: role || 'none', campId: null };
    if (!camps.length || !['master', 'servant'].includes(role)) return { camps, player };
    const idx = campIndex ?? Math.floor(rng() * camps.length);
    const c = camps[idx];
    player.campId = c.id;
    if (role === 'master') c.master = { kind: 'player' };
    else { c.servantNo = null; c.servantPlayer = true; }
    return { camps, player };
}

export function contractLoss(c) {
    if (!c) return '';
    const lost = [!c.alive && '서번트 소멸', c.master?.alive === false && '마스터 사망'].filter(Boolean);
    return lost.length ? lost.join(' · ') + '. 사망·소멸한 인물의 설정은 그 직전 장면과 회상에만 쓴다. 이후 새 대사나 행동을 만들지 않는다.' : '';
}

function masterText(m) {
    if (!m) return '마스터 불명';
    if (m.kind === 'bot') return m.alive === false ? '마스터: 계약 파트너 사망' : '마스터: 계약 파트너';
    if (m.kind === 'player') return '마스터: 플레이어';
    if (m.kind === 'canon') return `마스터: ${m.name}${m.est ? '*' : ''} (${m.en}, 원작·${m.warLabel ?? m.war})`;
    return `마스터: ${m.name || '미상'} (NPC) / ${m.affiliation} / 회로 ${m.circuits} / 특기 ${m.specialty} / 소원: ${m.wish} / 기질: ${m.temperament}`;
}

const MORAL = { Good: '선', Balanced: '중립', Evil: '악', Mad: '광', Summer: '여름', Bride: '신부' };
const ORDER = { Lawful: '질서', Neutral: '중립', Chaotic: '혼돈' };
export function alignText(a = []) { return (ORDER[a[0]] ?? '불명') + '·' + (MORAL[a[1]] ?? '불명'); }

/** 플레이어가 아는 관계만 적는다. 원작 인연은 양쪽 마스터의 정체를 알 때만 넣는다. */
function relationText(state, c, own) {
    const P = state.camps.find(x => x.id === state.player.campId);
    const out = [];
    if (own) {
        const stage = state.bot && !c.alive ? null : trustStage(state);
        if (stage && state.bot) out.push('전쟁 중 협력 ' + stage + ' (단계명과 수치는 숨긴다)');
        else if (stage) out.push('파트너 신뢰 ' + stage + ' (말투와 거리감에만 반영하고 단계 이름이나 수치를 쓰지 않는다)');
        return out;
    }
    if (c === state.ruler) return out;
    const ally = c.alive && knownAlly(state, c.id);
    if (ally) out.push(ally === P ? '플레이어 진영과 동맹 중' : nameOf(ally) + ' 진영과 동맹 중');
    else if (standing(state, c.id) === 'truce') out.push('플레이어 진영과 휴전 중');
    if (standing(state, c.id) === 'foe') out.push('플레이어 진영에 적대적');
    if (c.masterKnown) for (const x of state.camps) {
        const tie = x !== c && (x === P || x.masterKnown) && tieOf(x, c);
        if (tie) out.push('마스터의 원작 인연: ' + x.master.name + ' — ' + tie.text);
    }
    return out;
}

// 눈에 보이는 것만 다른 진영도 안다. 나머지는 플레이어의 정체에 닿는 정보다.
const VISIBLE = ['look', 'nature', 'speech', 'style'];
const STORY_LIMIT = 300; // 매번 보내므로 칸마다 줄인다
/** 플레이어가 저장한 페르소나. 이야기용 칸은 따로 적는다 */
function playerText({ story, ...p }) {
    const stats = p.stats && Object.fromEntries(Object.entries(p.stats).map(([k, v]) => [k, v === 6 ? 'EX' : v]));
    const cells = storyOf({ type: p.type, story }).map(([k, label, v]) => [k, `${label}: ${v.length > STORY_LIMIT ? v.slice(0, STORY_LIMIT) + '…' : v}`]);
    const part = (title, open) => { const xs = cells.filter(([k]) => VISIBLE.includes(k) === open).map(x => x[1]); return xs.length ? `\n    ${title} ` + xs.join(' / ') : ''; };
    return '플레이어 설정 ' + JSON.stringify(stats ? { ...p, stats } : p) + part('겉모습과 태도 —', true) +
        part('플레이어 진영만 아는 것(다른 진영은 모른다. 장면에서 드러나기 전에는 다른 인물이 알아채거나 언급하지 않는다) —', false);
}

/** 주입용 프롬프트. servantsByNo: Map(no → 풀 항목) */
export function buildPrompt(state, servantsByNo) {
    if (!state?.camps?.length) return '';
    const lines = [];
    // 아직 나타나지 않은 이레귤러는 알리지 않는다. 룰러는 계약 진영 뒤에 심판으로 적는다.
    for (const c of [...state.camps.filter(x => !x.dormant), ...(state.ruler ? [state.ruler] : [])]) {
        const own = c.id === state.player.campId;
        const s = servantsByNo.get(c.servantNo);
        const lv = own ? 3 : c.trueNameLevel;
        const row = [own ? className(c.cls) : nameOf(c), c.alive ? '생존' : '탈락', own ? '플레이어 진영' : '정보 ' + lv];
        if (c === state.ruler) row.push('중립 심판');
        if (isIrregular(c) && lv >= 1) row.push('이레귤러');
        if (c.alive && c.sanctions) row.push('룰러의 제재 ' + c.sanctions + '회' + (c.hunted ? ', 토벌 대상' : c.bound ? ', 이번 구간 선제공격 금지' : ''));
        if (c.servantPlayer) row.push('플레이어 본인이 서번트 ' + className(c.cls), state.persona?.name || '무명');
        else if (s && lv >= 3) row.push('진명 ' + dname(s));
        if (lv >= 1) row.push('성향 ' + alignText(c.align || s?.align));
        const np = c.np || s?.np;
        if (np && lv >= 2) row.push(rosterNP(np));
        if (own || c.masterKnown) row.push(masterText(c.master));
        row.push(...relationText(state, c, own));
        if (own && state.persona) row.push(playerText(state.persona));
        if (own && state.bot) {
            const loss = contractLoss(c);
            if (loss) row.push(loss);
            row.push(partnerPrompt(state.bot, state.war.turn === 0 || state.war.ended || state.botDetail || state.direct?.action?.type === 'talk'));
        }
        if (s && !s.botId && lv >= 3) {
            if (s.stats) row.push('패러미터 ' + statText(s.stats));
            row.push(detailText(s, own || c.weaknessKnown));
        } else if (c.weaknessKnown) row.push('확인한 약점 ' + c.weaknessList.join(', '));
        lines.push('- ' + row.filter(Boolean).join(' / '));
    }
    return ['[성배전쟁 로스터 — ' + state.war.day + '일차 / 최대 ' + state.war.maxDay + '일]',
        '(플레이어가 현재 알고 있는 수준. 이 범위를 넘는 정보는 추측하여 공개하지 않는다.)',
        ...(state.options?.mixedMasters ? ['(이 전쟁의 계약은 원작과 다를 수 있다. 원작의 짝을 근거로 서번트의 진명이나 마스터의 정체를 짐작하게 하지 않는다.)'] : []),
        ...lines, ...warRules(state), ...blackRules(state)].join('\n');
}
