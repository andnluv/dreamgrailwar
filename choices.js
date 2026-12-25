// 장면에 맞는 선택지만 보인다. 고를 수 있는 행동과 판정은 engine.js가 정하고, 여기서는 순서와 보일 것만 고른다.
import { playerCamp } from './engine.js';

const SHOWN = 6; // 직접 행동을 빼고 보이는 개수
const LEAST = 4; // 장면에 맞는 행동이 적으면 이만큼은 채운다
const COSTLY = ['betray', 'command', 'seal']; // 채울 때 고르지 않는 행동

/** 지금 장면에서 앞에 놓을 행동의 순서. 앞의 여섯만 보이므로 싸움을 피하거나 몸을 추스르는 길이 그 안에 들게 한다 */
function priority(st, menu) {
    const has = type => menu.some(m => m.type === type && !m.disabled);
    const P = playerCamp(st), { finale } = st.war;
    if (st.player.role === 'supervisor') {
        const loud = Math.max(0, ...st.camps.filter(c => c.alive && !c.dormant).map(c => c.exposure));
        return ['purge', 'trace', ...(st.secrecy.violation >= 6 ? ['cover'] : []), ...(loud >= 3 ? ['warn', 'dispatch', 'mediate'] : []), 'survey', 'cover', 'rest'];
    }
    // 근력과 마력 중 높은 쪽의 공격을 먼저 보인다.
    const [best, other] = P.stats.mag > P.stats.str ? ['magic', 'attack'] : ['attack', 'magic'];
    const hurt = P.wound >= 2, drained = P.mana < 25;
    if (st.pending.encounter) return hurt ? ['flee', 'seal', 'negotiate', 'np', best, other] : [best, 'np', 'flee', 'negotiate', other, 'seal', 'command'];
    if (menu.some(m => m.topic)) return ['talk', 'scout', 'rest'];
    const black = ['purge', 'core', 'trace']; // 검은 그림자를 본 뒤에만 메뉴에 있다
    if (finale) return [...black, ...(hurt ? ['rest'] : drained ? ['seal', 'rest'] : []), best, 'np', 'command', other, 'strike', 'rest', 'talk'];
    if (menu.some(m => m.type === 'attack')) return hurt || drained ?
        ['ally', 'hide', 'rest', 'seal', 'move', 'negotiate', best] :
        [...black, 'ally', 'strike', best, 'np', 'negotiate', 'appeal', 'hide', 'move', other];
    if (hurt) return ['rest', 'talk', 'hide', 'seal', 'move', ...black];
    if (drained || has('seal')) return ['seal', 'rest', 'talk', 'hide', ...black, 'move'];
    // 소문을 들었으면 찾아가 보는 것이 먼저다.
    const calm = [...(menu.some(m => m.lead) ? ['move'] : []), 'scout', 'investigate', 'move', 'talk', 'rest', 'hide'];
    return [...black, 'ally', 'negotiate', 'appeal', ...(P.wound ? ['rest'] : []), ...calm];
}

/** 보일 것을 앞에 늘어놓고 나머지는 감춘다(hidden). 감춘 행동은 직접 행동으로 적어서 고른다 */
export function arrange(st, menu) {
    const order = priority(st, menu), core = st.black?.located && !st.black.purged ? st.black.core : null;
    let moves = 0;
    const rows = menu.map(m => {
        // 이동은 한 곳만 보인다. 오염의 근원으로 가는 길은 따로 센다.
        const key = m.type !== 'move' ? (m.blind ? '' : m.type) : m.zone === core ? 'core' : moves++ ? '' : 'move';
        const at = m.disabled ? -1 : order.indexOf(key);
        return { m, at: at < 0 ? Infinity : at };
    });
    const front = rows.filter(r => r.at < Infinity).sort((a, b) => a.at - b.at).slice(0, SHOWN);
    for (const r of rows) if (front.length < LEAST && !front.includes(r) && !r.m.disabled && !COSTLY.includes(r.m.type)) front.push(r);
    return [...front.map(r => r.m), ...rows.filter(r => !front.includes(r)).map(r => ({ ...r.m, hidden: true }))];
}
