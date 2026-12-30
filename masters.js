// 마스터 배정: 기본은 원작 마스터를 짝과 상관없이 뽑는다. 원작대로 계약하면 짝이 없는 서번트는 NPC 마스터가 맡는다.
// 한글 표기는 공식 번역 관례를 따르되, est:true 항목은 표기 미확인(추정)이다.

export const MASTERS = {
    // 후유키 4차
    kiritsugu: { ko: '에미야 키리츠구', en: 'Emiya Kiritsugu' },
    tokiomi: { ko: '토오사카 토키오미', en: 'Tohsaka Tokiomi' },
    kayneth: { ko: '케이네스 엘멜로이 아치볼트', en: 'Kayneth El-Melloi Archibald' },
    waver: { ko: '웨이버 벨벳', en: 'Waver Velvet' },
    ryuunosuke: { ko: '우류 류노스케', en: 'Uryuu Ryuunosuke' },
    kirei: { ko: '코토미네 키레이', en: 'Kotomine Kirei' },
    kariya: { ko: '마토 카리야', en: 'Matou Kariya' },
    // 후유키 5차
    shirou: { ko: '에미야 시로', en: 'Emiya Shirou' },
    rin: { ko: '토오사카 린', en: 'Tohsaka Rin' },
    bazett: { ko: '바제트 프라가 맥레미츠', en: 'Bazett Fraga McRemitz' },
    sakura: { ko: '마토 사쿠라', en: 'Matou Sakura' },
    souichirou: { ko: '쿠즈키 소이치로', en: 'Kuzuki Souichirou' },
    illya: { ko: '이리야스필 폰 아인츠베른', en: 'Illyasviel von Einzbern' },
    // 달의 성배전쟁 (엑스트라)
    leo: { ko: '레오나르도 비스타리오 하웨이', en: 'Leonardo B. Harwey' },
    dan: { ko: '댄 블랙모어', en: 'Dan Blackmore' },
    ranrukun: { ko: '란루 군', en: 'Ranru-kun' },
    shinji: { ko: '마토 신지', en: 'Matou Shinji' },
    alice: { ko: '앨리스', en: 'Alice' },
    julius: { ko: '율리우스 벨키스크 하웨이', en: 'Julius B. Harwey' },
    rani: { ko: '라니 Ⅷ', en: 'Rani VIII' },
    // 성배대전
    gordes: { ko: '고르드 무지크 위그드밀레니아', en: 'Gordes Musik Yggdmillennia' },
    darnic: { ko: '다닉 프레스톤 위그드밀레니아', en: 'Darnic Prestone Yggdmillennia' },
    fiore: { ko: '피오레 포르베지 위그드밀레니아', en: 'Fiore Forvedge Yggdmillennia' },
    celenike: { ko: '셀레니케 아이스콜 위그드밀레니아', en: 'Celenike Icecolle Yggdmillennia' },
    roche: { ko: '로셰 플레인 위그드밀레니아', en: 'Roche Frain Yggdmillennia' },
    caules: { ko: '카울레스 포르베지 위그드밀레니아', en: 'Caules Forvedge Yggdmillennia' },
    hyouma: { ko: '사가라 효우마', en: 'Sagara Hyouma' },
    kairi: { ko: '시시고 카이리', en: 'Shishigou Kairi' },
    shirokoto: { ko: '시로 코토미네', en: 'Shirou Kotomine' },
    // 거짓된 성배전쟁
    tine: { ko: '티네 체르크', en: 'Tine Chelc' },
    ayaka: { ko: '아야카 사죠', en: 'Ayaka Sajyou' },
    dris: { ko: '도리스 루센드라', en: 'Dris Lucendra' },
    francesca: { ko: '프란체스카 프렐라티', en: 'Francesca Prelati' },
    // 도쿄 성배전쟁(프로토타입), 제도성배기담
    manaka: { ko: '사죠 마나카', en: 'Sajyou Manaka' },
    kohaku: { ko: '코하쿠', en: 'Kohaku' },
};

// [FGO 영어 이름 정규식(악센트 제거), 클래스, 전쟁 키, 마스터 키]
export const PAIRS = [
    [/^(?:Altria|Artoria) Pendragon$/, 'saber', 'fuyuki4', 'kiritsugu'],
    [/^Gilgamesh$/, 'archer', 'fuyuki4', 'tokiomi'],
    [/^Diarmuid/, 'lancer', 'fuyuki4', 'kayneth'],
    [/^Iskandar/, 'rider', 'fuyuki4', 'waver'],
    [/^Gilles de Rais/, 'caster', 'fuyuki4', 'ryuunosuke'],
    [/^Hassan of the Hundred/, 'assassin', 'fuyuki4', 'kirei'],
    [/^Lancelot/, 'berserker', 'fuyuki4', 'kariya'],
    [/^(?:Altria|Artoria) Pendragon$/, 'saber', 'fuyuki5', 'shirou'],
    [/^Emiya$/i, 'archer', 'fuyuki5', 'rin'],
    [/^Cu Chulainn$/, 'lancer', 'fuyuki5', 'bazett'],
    [/^Cu Chulainn$/, 'lancer', 'fuyuki5', 'kirei'],
    [/^Medusa$/, 'rider', 'fuyuki5', 'sakura'],
    [/^Medea$/, 'caster', 'fuyuki5', 'souichirou'],
    [/^Heracles/, 'berserker', 'fuyuki5', 'illya'],
    [/^Gawain/, 'saber', 'extra', 'leo'],
    [/^Robin Hood/, 'archer', 'extra', 'dan'],
    [/^Cu Chulainn$/, 'lancer', 'extra', 'rin'],
    [/^Vlad III \(EXTRA\)/, 'lancer', 'extra', 'ranrukun'],
    [/^Francis Drake/, 'rider', 'extra', 'shinji'],
    [/^Nursery Rhyme/, 'caster', 'extra', 'alice'],
    [/^Li Shuwen/, 'assassin', 'extra', 'julius'],
    [/^Lu Bu/, 'berserker', 'extra', 'rani'],
    [/^Siegfried/, 'saber', 'apocrypha', 'gordes'],
    [/^Vlad III$/, 'berserker', 'apocrypha', 'darnic'], // FGO에서는 버서커로 등록됨
    [/^Chiron/, 'archer', 'apocrypha', 'fiore'],
    [/^Astolfo/, 'rider', 'apocrypha', 'celenike'],
    [/^Avicebron/, 'caster', 'apocrypha', 'roche'],
    [/^Jack the Ripper/, 'assassin', 'apocrypha', 'hyouma'],
    [/^Frankenstein/, 'berserker', 'apocrypha', 'caules'],
    [/^Mordred/, 'saber', 'apocrypha', 'kairi'],
    [/^Karna/, 'lancer', 'apocrypha', 'shirokoto'],
    [/^Atalant/, 'archer', 'apocrypha', 'shirokoto'],
    [/^Achilles/, 'rider', 'apocrypha', 'shirokoto'],
    [/^William Shakespeare/, 'caster', 'apocrypha', 'shirokoto'],
    [/^Semiramis/, 'assassin', 'apocrypha', 'shirokoto'],
    [/^Spartacus/, 'berserker', 'apocrypha', 'shirokoto'],
    [/^Gilgamesh$/, 'archer', 'fake', 'tine'],
    [/^Richard/, 'saber', 'fake', 'ayaka'],
    [/^Hippolyta/, 'rider', 'fake', 'dris'],
    [/^Fran[cç]ois Pr[eé]lati/, 'caster', 'fake', 'francesca'],
    [/^Arthur Pendragon \(Prototype\)/, 'saber', 'prototype', 'manaka'],
    [/^Okita Souji$/, 'saber', 'teito', 'kohaku'],
];

// 원작 마스터끼리의 인연 [마스터, 마스터, 시작 우호도, 관계]. 원작 전쟁의 결과로 생긴 변화는 넣지 않는다.
export const TIES = [
    ['rin', 'sakura', 2, '자매'],
    ['shirou', 'rin', 2, '협력 관계'],
    ['shirou', 'sakura', 2, '가까운 선후배'],
    ['shirou', 'shinji', 1, '오랜 친구'],
    ['shirou', 'illya', 1, '키리츠구로 이어진 인연'],
    ['shinji', 'sakura', -1, '사이가 나쁜 의붓남매'],
    ['kiritsugu', 'illya', 3, '부녀'],
    ['kiritsugu', 'shirou', 3, '양부와 양자'],
    ['tokiomi', 'rin', 3, '부녀'],
    ['tokiomi', 'sakura', 2, '부녀'],
    ['tokiomi', 'kirei', 2, '마술 스승과 제자'],
    ['kirei', 'rin', 1, '후견인과 피후견인'],
    ['kirei', 'bazett', -2, '신뢰를 저버린 옛 동료'],
    ['kirei', 'shirou', -2, '적대'],
    ['kiritsugu', 'kirei', -3, '적대'],
    ['kiritsugu', 'kayneth', -2, '적대'],
    ['kariya', 'tokiomi', -3, '적대'],
    ['kariya', 'sakura', 3, '지키려는 상대'],
    ['kariya', 'rin', 2, '아끼는 상대'],
    ['kayneth', 'waver', -2, '불화가 있는 스승과 제자'],
    ['leo', 'julius', 3, '형제'],
    ['fiore', 'caules', 3, '남매'],
    ['darnic', 'shirokoto', -3, '대성배를 둘러싼 숙적'],
    ['kairi', 'shirokoto', -1, '불신'],
    ...['darnic', 'fiore', 'caules', 'gordes', 'celenike', 'roche', 'hyouma'].flatMap((a, i, all) => all.slice(i + 1)
        .filter(b => !(a === 'fiore' && b === 'caules')).map(b => [a, b, 2, '위그드밀레니아 일족'])),
];

export const WAR_LABEL = {
    fuyuki4: '후유키 4차', fuyuki5: '후유키 5차', extra: '달의 성배전쟁', apocrypha: '성배대전',
    fake: '거짓된 성배전쟁', prototype: '도쿄 성배전쟁', teito: '제도성배기담',
};

/** 마스터 설정값과 화면 이름 */
export const MASTER_POLICIES = { random: '마스터 랜덤', canon: '원작대로만 계약', 'npc-only': '전원 NPC 생성' };

const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const pickOf = (arr, rng) => arr[Math.floor(rng() * arr.length)];

// ---------- NPC 마스터 생성 ----------
const GIVEN = ['아델라', '발터', '카밀라', '다미안', '엘리제', '프리드리히', '가브리엘라', '하인츠', '이사벨라', '율리안',
    '카를로타', '렌지', '마리온', '니콜라이', '오르텐시아', '세이지', '타티아나', '우고', '빅토리아', '켄타로', '아멜리', '로베르트'];
const WOMEN = new Set(['아델라', '카밀라', '엘리제', '가브리엘라', '이사벨라', '카를로타', '마리온', '오르텐시아', '타티아나', '빅토리아', '아멜리']);
const FAMILY = ['하이덴베르크', '크로포드', '아스카르디', '오르페우스', '미야시로', '벨라르도', '슈타이너', '카자마', '르클레르',
    '레이븐우드', '시라누이', '볼코프', '아이언사이드', '카스텔로', '무라카미', '데 빌리에', '에버하트', '쿠로사와'];
const AFFIL = ['시계탑 (현대마술과)', '시계탑 (광물과)', '아트라스원 출신', '마술협회 소속 프리랜서', '성당교회 대행자',
    '지방 마술 가문의 후계자', '몰락한 마술 가문', '민간인 (우연히 영주를 받음)', '전직 용병', '이단 마술사 (은거)'];
const SPECIALTY = ['보석 마술', '사역마 사용', '강화 마술', '결계 마술', '저주', '연금술', '점술', '인형 조종', '치유 마술', '마술 각인 계승'];
const WISH = {
    good: ['불치병에 걸린 가족의 치유', '전쟁·분쟁이 없는 세계', '잃어버린 사람의 소생', '가문이 입은 오명을 씻는 것'],
    neutral: ['가문의 부흥과 마술 각인 완성', '근원에 도달하는 것', '연구 성과의 증명', '자신의 존재 이유를 찾는 것'],
    evil: ['불로불사', '라이벌의 몰락', '마술 세계의 지배', '타인의 희생을 대가로 한 영생'],
};
const TEMPER = {
    good: ['성실하고 책임감이 강함', '온화하나 결단이 느림', '정의감이 강하고 고지식함'],
    neutral: ['냉정한 실리주의자', '호기심이 앞서는 연구자 기질', '내성적이고 신중함'],
    evil: ['오만하고 권위적임', '목적을 위해 수단을 가리지 않음', '의심이 많고 배신에 능함'],
};

function moralBucket(entry) {
    const m = entry?.align?.[1];
    if (m === 'Good') return 'good';
    if (m === 'Evil' || m === 'Mad') return 'evil';
    return 'neutral';
}

/** 띄어쓰기와 가운뎃점, 대소문자가 달라도 같은 이름으로 견줄 열쇠 */
export const nameKey = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** 플레이어가 적은 이름이 이 원작 마스터인가. '토오사카린', '린 토오사카', 'Rin Tohsaka'도 같은 인물이다 */
export function isMaster(name, m) {
    const key = nameKey(name);
    return !!key && [m.ko, m.en].some(full => { const parts = full.split(' '); return [parts, [...parts].reverse(), [...parts.slice(1), parts[0]]].some(x => nameKey(x.join('')) === key); });
}

/** names에 있는 이름은 쓰지 않는다 */
export function generateNpcMaster(entry, rng = Math.random, names = new Set()) {
    const b = moralBucket(entry), taken = new Set([...names].map(nameKey));
    let name = `${pickOf(GIVEN, rng)} ${pickOf(FAMILY, rng)}`;
    if (taken.has(nameKey(name))) name = pickOf(GIVEN.flatMap(g => FAMILY.map(f => `${g} ${f}`)).filter(x => !taken.has(nameKey(x))), rng);
    return {
        kind: 'npc',
        name,
        affiliation: pickOf(AFFIL, rng),
        circuits: pickOf(['A', 'B', 'B', 'C', 'C', 'D'], rng),
        specialty: pickOf(SPECIALTY, rng),
        wish: pickOf(WISH[b], rng),
        temperament: pickOf(TEMPER[b], rng),
    };
}

// 생성 NPC의 그림 이름. 이름과 기질 문구로 성별 2 × 성향 3 가운데 하나를 고르므로 저장된 전쟁에도 맞는다. 모르는 값이면 null
function npcFace(m) {
    const given = String(m.name ?? '').split(' ')[0];
    const mood = Object.keys(TEMPER).find(k => TEMPER[k].includes(m.temperament));
    return GIVEN.includes(given) && mood ? `npc-${WOMEN.has(given) ? 'f' : 'm'}-${mood}` : null;
}

/** 한 전쟁의 마스터 배열 → 생성 NPC의 그림 이름 배열(NPC가 아니면 null). 겹치면 성별은 두고 성향이 다른 얼굴을 쓰고, 셋을 다 쓰면 겹친 채로 둔다. */
export function npcFaces(masters) {
    const ids = masters.map(m => m.kind === 'npc' ? npcFace(m) : null);
    const used = new Set(ids);
    return ids.map((id, i) => {
        if (!id || ids.indexOf(id) === i) return id;
        const other = ['neutral', 'good', 'evil'].map(mood => id.slice(0, 6) + mood).find(x => !used.has(x)) ?? id;
        used.add(other);
        return other;
    });
}

/**
 * 마스터 배정. 같은 마스터는 한 번만 나오고 후보가 없으면 NPC를 만든다.
 * random은 원작 마스터를 짝과 상관없이 고르게 뽑고, canon은 원작 쌍만 맺으며 war의 쌍을 먼저 쓴다.
 * @param {Array} roster 풀 항목 배열
 * @param {{war?:string|null, policy?:'random'|'canon'|'npc-only', reserved?:string[], names?:string[], rng?:Function}} o
 */
export function assignMasters(roster, o = {}) {
    const rng = o.rng ?? Math.random;
    const names = new Set(o.names ?? []);
    // 플레이어와 이름이 같은 원작 마스터는 다른 진영에 나오지 않는다.
    const used = new Set([...(o.reserved ?? []), ...Object.keys(MASTERS).filter(key => [...(o.canonNames ?? names)].some(x => isMaster(x, MASTERS[key])))]);
    return roster.map(entry => {
        if (!entry) return null;
        if (o.policy !== 'npc-only') {
            const nm = norm(entry.name);
            const free = PAIRS.filter(p => !used.has(p[3]));
            const all = o.policy === 'canon' ? free.filter(([re, cls]) => cls === entry.cls && re.test(nm)) :
                free.filter((p, i) => free.findIndex(x => x[3] === p[3]) === i); // 쌍이 여럿인 마스터도 한 번만 센다
            const inWar = o.war ? all.filter(p => p[2] === o.war) : [];
            const cand = inWar.length ? inWar : all;
            if (cand.length) {
                const [, , war, key] = pickOf(cand, rng);
                used.add(key);
                const m = MASTERS[key];
                return { kind: 'canon', key, name: m.ko, en: m.en, est: !!m.est, war, warLabel: WAR_LABEL[war] };
            }
        }
        const npc = generateNpcMaster(entry, rng, names);
        names.add(npc.name);
        return npc;
    });
}
