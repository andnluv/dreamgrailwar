// 잠복한 흑성배의 규칙 (순수 로직). st.black이 없으면 평범한 성배다.
// 검은 그림자를 목격하거나 정체가 드러나기 전에는 사건 문구 말고는 상태창, 메뉴, AI 전달문 어디에도 흔적을 남기지 않는다.
import { ZONES, active, alive, campById, playerCamp, zoneName, circuitMod, eliminate, witnessFall, pick, d20, clamp } from './engine.js';
import { allied, shiftRelation } from './relations.js';

const when = st => ({ day: st.war.day, phase: st.war.phase });
const announce = (st, type, note) => st.events.push({ type, vis: 'public', ...when(st), notes: [note] });
const roll = (rng, bonus, dc) => { const a = d20(rng); return { a, bonus, dc, total: a + bonus }; };

/** 전쟁 유형과 무관하게 정한다. force는 시험용 */
export function initBlack(st, rng, force) {
    if (!(force ?? rng() < 0.1)) return;
    st.black = { core: pick(ZONES.filter(z => !z.neutral), rng).id, omens: 0, taint: 0, fed: 0, trace: 0, seal: 0, seen: false, known: false, located: false, purged: false };
}
const lurking = st => !!st.black && !st.black.purged;
/** 상태창을 검게 바꾸는 조건. 드러난 뒤 정화하기 전까지다 */
export const blackShown = st => lurking(st) && st.black.known;
export const flooded = st => lurking(st) && st.black.taint >= 100;
export const corrupted = lurking;
/** 끝까지 숨어 있던 흑성배도 소원을 뒤틀거나 범람하면 드러난다 */
export function unveil(st, end) {
    if (end.type.startsWith('black_')) st.black.known = true;
    return end;
}

/** 구간이 끝날 때마다 부른다. 초반에는 조짐만 보이고, 그 뒤로 오염과 그림자가 움직인다 */
export function blackStep(st, rng) {
    if (!lurking(st)) return;
    const b = st.black, { day, phase } = st.war;
    if (day <= 2) {
        const last = day === 2 && phase === 3;
        if (b.omens < 2 && (rng() < 0.12 || (last && !b.omens))) {
            b.omens += 1;
            st.events.push({ type: 'omen', zone: b.core, vis: 'public', ...when(st) });
        }
        return;
    }
    b.taint = Math.min(100, b.taint + 2 + 6 * (st.grail.fallen - b.fed));
    b.fed = st.grail.fallen;
    if (phase >= 2) shadow(st, rng);
    if (!b.known && b.taint >= 40) expose(st);
}
function shadow(st, rng) {
    const b = st.black, P = playerCamp(st), c = pick(active(st), rng);
    if (!c) return;
    const rec = { type: 'shadow', id: c.id, zone: c.zone, vis: b.known ? 'public' : 'zone', expo: 2, known: b.known, ...when(st), notes: [] };
    st.events.push(rec);
    c.mana = Math.max(0, c.mana - 20);
    if (b.known || !P || P.zone === c.zone) b.seen = true;
    // 드러난 그림자는 상처도 남긴다. 플레이어 진영은 그림자 때문에 중상보다 나빠지지 않는다.
    if (!b.known || c.wound >= (c === P ? 2 : 4)) return;
    c.wound += 1;
    rec.wound = c.wound;
    if (c.wound >= 4) { eliminate(st, c, campById(st, c.slayer), rec); witnessFall(st, c, rec); } // 마스터를 잃고 사라지던 중이면 습격한 쪽의 공으로 친다
}
/** 모두가 알게 된다. 공동의 위협 앞에서 서로를 조금 덜 경계한다 */
function expose(st) {
    st.black.known = true;
    const left = alive(st);
    for (const [i, a] of left.entries()) for (const c of left.slice(i + 1)) shiftRelation(st, a.id, c.id, 1);
    announce(st, 'blackReveal', '성배가 검게 물들어 있었다는 사실이 모든 진영에 알려졌다. 오염이 끝까지 차오르면 누구도 살아남지 못한다.');
}

// ---------- 플레이어의 대응 ----------
export const canTrace = st => lurking(st) && !st.black.located && (st.black.seen || st.black.known);
export const canPurge = st => lurking(st) && st.black.located && (st.player.role === 'supervisor' || playerCamp(st)?.zone === st.black.core);
export const PURGE_COST = 20;
export function traceCore(st, rng) {
    const b = st.black, P = playerCamp(st);
    const bonus = !P ? 3 : st.player.role === 'master' ? Math.max(0, circuitMod(P.master.circuits)) + 1 : Math.max(0, P.stats.luk - 2);
    const rolls = roll(rng, bonus, 10), ok = rolls.total >= rolls.dc;
    if (ok) b.trace += 1;
    if (b.trace >= 2) { b.located = true; if (!b.known) expose(st); }
    return { type: 'trace', ok, step: b.trace, zone: b.located ? b.core : null, rolls };
}
export function purgeCore(st, rng) {
    const b = st.black, P = playerCamp(st);
    let bonus = 3; // 감독관이 보낸 대행자
    if (P) {
        P.mana = Math.max(0, P.mana - PURGE_COST);
        const helper = active(st).some(c => c.zone === P.zone && allied(st, P.id, c.id));
        bonus = clamp(P.stats.mag - 2, 0, 3) + (P.master.alive ? Math.max(0, circuitMod(P.master.circuits)) : 0) + (helper ? 2 : 0);
    }
    const rolls = roll(rng, bonus, 8), ok = rolls.total >= rolls.dc;
    if (ok) {
        b.seal = Math.min(3, b.seal + (rolls.total >= rolls.dc + 6 ? 2 : 1));
        b.taint = Math.max(0, b.taint - 15);
        if (b.seal >= 3) { b.purged = true; announce(st, 'purified', '성배의 핵이 봉인되어 오염이 사라졌다. 검은 그림자도 더는 나타나지 않는다.'); }
    }
    return { type: 'purge', ok, seal: b.seal, rolls };
}

// ---------- AI 전달문 ----------
export function blackRules(st) {
    const b = st.black;
    if (!b) return [];
    if (b.purged) return ['[성배의 이변] 검게 물들었던 성배는 완전히 정화되었다. 오염이 남아 있거나 되살아날 것처럼 쓰지 않는다.'];
    if (!b.known) return b.seen ? ['[정체 모를 그림자] 검은 그림자가 목격되고 있다. 정체와 원인은 아무도 모른다. 이름을 붙이거나 원인을 암시하지 않고 겉모습만 묘사한다.'] : [];
    if (st.war.ended) return ['[성배의 이변] 검게 물든 성배는 끝내 정화되지 않았다. 종료 판정의 내용을 따른다.'];
    const tide = b.taint >= 75 ? '범람 직전이다' : b.taint >= 40 ? '도시로 번지고 있다' : b.seal ? '한풀 꺾였다' : '아직 깊이 번지지 않았다';
    return ['[성배의 이변] 성배가 검게 물들었고 모든 진영이 그 사실을 안다. 카드의 성배 설명보다 이 내용을 따른다. 오염은 ' + tide + '. 오염 수치를 직접 말하지 않는다.',
        (b.located ? '오염의 근원은 ' + zoneName(b.core) + '에 있다. ' : '오염의 근원이 어디인지는 아직 모른다. ') + (b.seal ? '봉인이 ' + b.seal + '/3까지 진행되었다.' : '아직 봉인은 시작되지 않았다.')];
}
