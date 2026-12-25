// 꿈의 성배전쟁 — 서번트 풀 로직 (Atlas Academy FGO 데이터 → 풀 팩)
// 순수 함수만 포함. SillyTavern·DOM에 의존하지 않는다.

export const STAT_KEYS = ['strength', 'endurance', 'agility', 'magic', 'luck', 'np'];

/** 'A++' → {v:5, plus:2, minus:0}, 'EX' → {v:6, ex:true}, '?'/'None' → {v:null} */
export function parseRank(raw) {
    const t = String(raw ?? '').trim();
    if (/^EX/i.test(t)) return { v: 6, plus: 0, minus: 0, ex: true, raw: t };
    const m = t.match(/^([A-E])/);
    if (!m) return { v: null, plus: 0, minus: 0, raw: t };
    const v = { E: 1, D: 2, C: 3, B: 4, A: 5 }[m[1]];
    return { v, plus: (t.match(/\+/g) || []).length, minus: (t.match(/-/g) || []).length, raw: t };
}

/** 풀 받기에 실패한 까닭과 다음에 할 일. 화면에 그대로 보인다 */
export function poolFailure(err, online = true) {
    const text = String(err?.message ?? err), code = Number(text.match(/HTTP (\d+)/)?.[1]);
    if (!online) return { why: '기기가 인터넷에 연결되어 있지 않습니다.', todo: '와이파이나 데이터를 켠 뒤 다시 시도하세요.' };
    if (code === 429 || code >= 500) return { why: `서번트 정보를 주는 사이트(Atlas Academy)가 지금 답하지 못합니다. (HTTP ${code})`, todo: '사이트의 문제이니 몇 분 뒤 다시 시도하세요.' };
    if (code) return { why: `서번트 정보를 주는 사이트(Atlas Academy)가 요청을 거절했습니다. (HTTP ${code})`, todo: '다시 시도해도 같으면 확장이 최신 버전인지 확인하세요.' };
    if (err?.name === 'QuotaExceededError' || /quota/i.test(text)) return { why: '받기는 했지만 브라우저에 저장할 공간이 부족합니다.', todo: '다른 브라우저에서 실리태번을 열어 다시 시도하세요.' };
    if (err?.name === 'TypeError' || err?.name === 'AbortError') return { why: '서번트 정보를 주는 사이트(api.atlasacademy.io)에 연결하지 못했습니다.', todo: '인터넷 연결을 확인하세요. 광고 차단 앱이나 VPN을 쓰고 있다면 잠시 끄고 다시 시도하세요.' };
    if (err?.name === 'SyntaxError') return { why: '받은 데이터가 중간에 끊겼습니다.', todo: '연결이 안정된 곳에서 다시 시도하세요.' };
    return { why: '풀을 받는 중에 문제가 생겼습니다. (' + text + ')', todo: '다시 시도해도 같으면 이 문구를 확장을 받은 곳에 알려 주세요.' };
}

/** 서번트 1기의 상세 조회(lore): 패러미터·스킬·클래스 스킬·보구 효과·출전 */
export async function fetchDetail(apiBase, id) {
    const r = await fetch(`${apiBase}/nice/JP/servant/${id}?lang=en&lore=true`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`detail ${id}: HTTP ${r.status}`);
    const d = await r.json();
    const st = d.profile?.stats;
    if (!st) throw new Error(`detail ${id}: 패러미터 없음`);
    const stats = {};
    [...STAT_KEYS, 'deity', 'policy', 'personality'].forEach(k => { stats[k] = st[k] ?? null; });
    // 스킬: 슬롯(num)별로 우선순위가 가장 높은(최종 강화) 것만
    const slot = {};
    (d.skills || []).forEach(s => { if (!slot[s.num] || s.priority > slot[s.num].priority) slot[s.num] = s; });
    const skills = Object.values(slot).map(s => ({ n: s.name, d: (s.detail || '').slice(0, 60) }));
    const passives = (d.classPassive || []).map(s => s.name);
    const np = d.noblePhantasms?.[d.noblePhantasms.length - 1];
    const comments = (d.profile.comments || []).map(c => c.comment || '').join('\n');
    const pick = re => (comments.match(re) || [])[1]?.trim() || null;
    return {
        stats,
        skills,
        passives,
        npDetail: np ? (np.detail || '').slice(0, 80) : null,
        origin: pick(/出典：([^\n]*)/),
        region: pick(/地域：([^\n]*)/),
    };
}

export const REGULAR = ['saber', 'archer', 'lancer', 'rider', 'caster', 'assassin', 'berserker'];
// 다른 진영의 이레귤러로 나오는 엑스트라 클래스.
export const EXTRA = ['avenger', 'alterEgo', 'moonCancer', 'foreigner', 'pretender', 'shielder'];
// 플레이어가 이레귤러로 참전할 때 고를 수 있는 클래스. 이때의 룰러는 심판이 아니라 참가자이고, 중립 심판은 st.ruler에 따로 둔다.
export const OUTSIDER = [...EXTRA, 'ruler'];

/** 소환 후보와 상대 진영에 넣을 서번트. 이벤트·수영복 등으로 분류한 항목은 설정을 켤 때만 넣는다 */
export const candidates = (servants, o) => o.eventServants ? servants : servants.filter(s => !s.fun);

const TAGS = {
    dragon: 'dragon', divine: 'divine', king: 'king', riding: 'riding', demonic: 'demonic',
    livingHuman: 'human', mechanical: 'mechanical', childServant: 'child', saberface: 'saberface',
    arthur: 'arthur', knightsOfTheRound: 'round', greekMythologyMales: 'greek', roman: 'roman',
    lamia: 'lamia', fairyTaleServant: 'fairytale', brynhildsBeloved: 'brynhild',
    weakToEnumaElish: 'enuma', havingAnimalsCharacteristics: 'beast', existenceOutsideTheDomain: 'outside',
    divineSpirit: 'spirit',
};

const FUN_RE = /santa|halloween|christmas|bunny|valentine|lily|summer|swimsuit|bride|nursery rhyme \(/i;

function npRange(typeText = '') {
    if (/界/.test(typeText)) return 'world';
    if (/国/.test(typeText)) return 'nation';
    if (/城|都市|陣|結界/.test(typeText)) return 'fortress';
    if (/軍/.test(typeText)) return 'army';
    if (/人/.test(typeText)) return 'person';
    return 'other';
}

function alignOf(traits) {
    const n = traits.map(t => t.name);
    const order = ['Lawful', 'Neutral', 'Chaotic'].find(a => n.includes('alignment' + a)) || null;
    const moral = ['Good', 'Balanced', 'Evil', 'Mad', 'Summer', 'Bride'].find(a => n.includes('alignment' + a)) || null;
    return [order, moral];
}

/** nice_servant 배열 → 풀 항목 배열 */
export function transformServants(list, koById = {}, koSupp = {}, koEst = []) {
    return list
        .filter(s => (s.type === 'normal' || s.type === 'heroine') && s.collectionNo > 0)
        .map(s => {
            const names = s.traits.map(t => t.name);
            const np = s.noblePhantasms[s.noblePhantasms.length - 1];
            const fun = names.includes('summerModeServant') || names.includes('alignmentSummer') || FUN_RE.test(s.name);
            return {
                no: s.collectionNo,
                id: s.id,
                name: s.name,
                ko: koById[s.id] ?? koSupp[s.collectionNo] ?? null,
                koEst: koById[s.id] == null && koSupp[s.collectionNo] != null && koEst.includes(s.collectionNo),
                jp: s.originalName,
                cls: s.className,
                regular: REGULAR.includes(s.className),
                rarity: s.rarity,
                attr: s.attribute,
                gender: s.gender,
                align: alignOf(s.traits),
                np: np ? { name: np.name, rank: np.rank, range: npRange(np.type), card: np.card } : null,
                tags: [...new Set(names.map(n => TAGS[n]).filter(Boolean))],
                fun,
            };
        });
}

export function buildPack(niceList, info, ko = {}) {
    const servants = transformServants(niceList, ko.byId, ko.supp, ko.est);
    return {
        meta: {
            source: 'atlasacademy.io',
            region: 'JP',
            hash: info?.hash ?? null,
            gameTimestamp: info?.timestamp ?? null,
            snapshotDate: new Date().toISOString().slice(0, 10),
            count: servants.length,
            koCount: servants.filter(s => s.ko).length,
            version: 1,
        },
        servants,
    };
}

export function classCounts(servants, only = null) {
    const c = {};
    servants.filter(s => !only || s[only]).forEach(s => { c[s.cls] = (c[s.cls] || 0) + 1; });
    return c;
}
