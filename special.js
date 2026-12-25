// 8기 특수 성배전쟁의 규칙 (순수 로직). 이레귤러는 여덟 번째 계약이고, 중립 룰러는 계약 진영 밖에 둔다.
import { REGULAR, OUTSIDER } from './pool.js';
import { ZONES, active, alive, campById, playerCamp, nameOf, zoneName, initCamp, resolveClash, pick, gainMana } from './engine.js';
import { shiftRelation } from './relations.js';

const when = st => ({ day: st.war.day, phase: st.war.phase });

export const WAR_TYPES = { standard: '정규 7기', irregular: '이레귤러 8기', ruler: '중립 룰러 8기' };
/** 플레이어가 여덟 번째 계약으로 참전하는 설정인가 */
export const isOutsider = o => o.warType === 'irregular' && ['master', 'servant'].includes(o.playerRole) && o.irregularSelf !== false;
/** 이 설정에서 플레이어 진영의 서번트가 될 수 있는 클래스 */
export const partnerClasses = o => isOutsider(o) ? OUTSIDER : REGULAR;
export const isIrregular = c => c?.contractKind === 'irregular';

/** 전쟁을 시작할 때 한 번 부른다. 우호도와 첫 메뉴를 만들기 전이어야 한다 */
export function initSpecial(st, o, rng) {
    st.war.type = o.warType ?? 'standard';
    const other = st.camps.find(c => isIrregular(c) && c.id !== st.player.campId);
    if (other) {
        // 플레이어가 아닌 이레귤러는 2일차 저녁부터 3일차 심야 사이에 나타난다. 그 전에 세 진영만 남으면 바로 나타난다.
        other.dormant = true;
        st.war.joinAt = 6 + Math.floor(rng() * 6);
    }
    if (o.rulerEntry) {
        st.war.neutralRuler = true;
        st.ruler = initCamp({ id: 'ruler', servantNo: o.rulerEntry.no, cls: 'ruler', alive: true, trueNameLevel: 0,
            master: { kind: 'none', circuits: 'B' } }, o.rulerEntry, rng);
        st.ruler.master.seals = 0;
        st.ruler.mana = 100;
        st.ruler.zone = 'church';
    }
}

// ---------- 이레귤러 ----------
export function joinStep(st) {
    const c = st.camps.find(x => x.dormant);
    if (!c || (st.war.turn + 1 < st.war.joinAt && active(st).length > 3)) return;
    delete c.dormant;
    st.events.push({ type: 'join', id: c.id, zone: c.zone, vis: 'public', ...when(st) });
}
/** 명부에 없는 계약은 참가자를 쓰러뜨려 자리를 빼앗아야 성배의 인정을 받는다 */
export function takeSeat(st, by, fallen, rec) {
    if (!isIrregular(by) || by.seat || !by.alive || fallen === st.ruler) return;
    by.seat = true;
    const gained = gainMana(by, 30);
    rec.notes.push(`${by.id === st.player.campId ? '플레이어 진영이' : nameOf(by) + ' 측이'} 자리를 빼앗아 성배의 인정을 얻음 (${gained})`);
}
/** 영주로 위기를 벗어날 때 도착하는 구역. 교회는 이레귤러를 보호하지 않는다 */
export const refuge = (st, c, rng) => isIrregular(c) ? pick(ZONES.filter(z => !z.neutral && z.id !== c.zone), rng).id : 'church';

// ---------- 중립 룰러 ----------
export const rulerHere = (st, zone) => !!st.ruler?.alive && !st.war.finale && st.ruler.zone === zone;
/** 같은 구역의 룰러는 싸움을 말리고, 토벌 대상을 치는 쪽은 돕는다 */
export function watchMod(st, target, zone, rec) {
    if (!rulerHere(st, zone)) return 0;
    rec.notes.push(target.hunted ? '룰러의 토벌 지원 +2' : '룰러의 감시 -2');
    return target.hunted ? 2 : -2;
}
export const canAppeal = st => {
    const P = playerCamp(st);
    return !!P && !P.hunted && rulerHere(st, P.zone) && st.ruler.asked !== st.war.day;
};
/** 룰러의 제재. 경고, 영주로 선제공격 금지, 토벌 대상 선언 순으로 무거워진다. 플레이어는 은신이나 휴식으로 노출을 낮춰 두면 토벌을 피한다 */
export function sanction(st, c) {
    c.sanctions = (c.sanctions ?? 0) + 1;
    const who = c.id === st.player.campId ? '플레이어 진영' : `${nameOf(c)} 진영`;
    const push = (type, text) => st.events.push({ type, id: c.id, vis: 'public', ...when(st), notes: [text] });
    if (c.sanctions === 1) return push('sanction', `룰러가 ${who}에 은닉 위반을 경고했다 (마력 -20)`);
    if (c.sanctions === 2 || (c.id === st.player.campId && c.exposure < 4)) {
        c.bound = 2; // 이번 구간이 끝날 때 1이 되고 다음 구간 동안 유지된다
        return push('sanction', `룰러가 영주로 ${who}의 다음 구간 선제공격을 금지했다 (마력 -20)`);
    }
    c.hunted = true;
    c.truce = {};
    st.alliances = (st.alliances ?? []).filter(x => x.a !== c.id && x.b !== c.id);
    for (const x of active(st)) if (x !== c) { delete x.truce[c.id]; shiftRelation(st, c.id, x.id, -3); }
    push('hunt', `룰러가 ${who}을 토벌 대상으로 선언했다 (마력 -20, 휴전과 동맹 해제). 쓰러뜨린 진영은 영주 1획을 받는다.`);
}
export function huntReward(st, by, c, rec) {
    if (!c.hunted || !by?.alive || by.id === 'ruler' || !by.master.alive || by.master.seals >= 3) return;
    by.master.seals += 1;
    rec.notes.push('토벌 보상으로 영주 1획');
}
/** 구간이 끝나면 룰러가 눈에 띄는 진영을 찾아 움직인다 */
export function rulerMove(st, rng) {
    if (!st.ruler?.alive) return;
    const watch = active(st).sort((a, b) => Number(!!b.hunted) - Number(!!a.hunted) || b.exposure - a.exposure)[0];
    st.ruler.zone = watch && rng() < 0.6 ? watch.zone : pick(ZONES, rng).id;
}
/** 토벌 대상이 마지막까지 남으면 룰러를 쓰러뜨려야 성배를 얻는다 */
export const awaitsJudgement = (st, c) => !!c.hunted && !!st.ruler?.alive;
export function judgement(st, rng, resolve) {
    const [c, ...rest] = alive(st);
    if (!c || rest.length || !awaitsJudgement(st, c)) return;
    st.war.finale = true; // 룰러는 심판에서 물러나 직접 싸운다. 교섭도 통하지 않는다.
    if (c.zone === 'church') c.zone = 'forest';
    st.ruler.zone = c.zone;
    const strike = (a, d) => { if (campById(st, a).alive && campById(st, d).alive) resolve(Object.assign(resolveClash(st, a, d, 'melee', rng), { vis: 'public' })); };
    if (!st.war.duel) {
        st.war.duel = true;
        st.events.push({ type: 'hunt', id: c.id, vis: 'public', ...when(st), notes: ['마지막까지 남은 토벌 대상 앞에 룰러가 직접 나섰다. 룰러를 쓰러뜨려야 성배를 얻는다.'] });
    }
    if (c.id === st.player.campId) {
        if (st.events.some(e => e.type === 'clash' && e.a === c.id && e.d === 'ruler')) strike('ruler', c.id); // 맞서면 룰러도 받아친다
        if (!c.alive) return;
        st.events = st.events.filter(e => e.type !== 'encounter');
        st.pending.encounter = { by: 'ruler', zone: c.zone, mode: 'melee' };
        st.events.push({ type: 'encounter', zone: c.zone, a: 'ruler', d: c.id, vis: 'zone', ...when(st), notes: [] });
        return;
    }
    strike('ruler', c.id);
    strike(c.id, 'ruler');
}

// ---------- AI 전달문 ----------
export function warRules(st) {
    const P = playerCamp(st), out = [];
    const odd = st.war.type === 'irregular' && st.camps.find(c => isIrregular(c) && !c.dormant);
    if (odd) {
        const mine = odd === P;
        out.push('[전쟁 유형 — 이레귤러] 정규 일곱 진영에 명부에 없는 여덟 번째 계약이 끼어들었다. 카드의 일곱 기 설명보다 이 내용을 따른다.',
            (mine ? '플레이어 진영이 이레귤러다. ' : '') + '교회는 이레귤러를 보호하지 않는다. ' + (mine && odd.seat ? // 다른 진영의 인정 여부는 목격했을 때만 결과 줄로 알린다
                '이레귤러는 참가자를 쓰러뜨려 성배의 인정을 받았다.' : '이레귤러는 참가자를 직접 쓰러뜨려야 성배의 인정을 받는다.'));
        if (mine && odd.cls === 'ruler') out.push('플레이어 진영의 룰러는 심판이 아니라 성배를 두고 겨루는 참가자다. 다른 진영을 제재하거나 토벌을 선언하거나 싸움을 멈추게 할 권한이 없고, 다른 마스터의 영주나 다른 서번트의 진명을 저절로 알지 못한다.');
    }
    if (st.ruler) out.push('[전쟁 유형 — 중립 룰러] 룰러는 마스터 없이 소환된 서번트이며 성배를 두고 겨루지 않는 심판이다. 교회의 감독관과는 다른 인물이다. 계약 진영 수에 넣지 않는다. 룰러의 제재와 판정은 확정 결과에 있을 때만 쓴다.',
        st.ruler.alive ? '룰러의 현재 위치: ' + zoneName(st.ruler.zone) + ' (방금 끝난 구간 뒤에 옮겨 간 곳일 수 있다)' : '룰러는 소멸했다.');
    return out;
}
