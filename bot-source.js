import { clean, cleanDialogue, documentRows, headingOf, eventTitle, isSection, plain, speakerTag, narratedTurn } from './bot-document.js';
import { resolveNames, relationParts, thirdPerson, mentionsPlayer } from './bot-relations.js';
export { clean, plain } from './bot-document.js';
export { firstMeeting } from './bot-relations.js';

// 선택한 카드만 읽는다. 목록 인덱스는 새로고침 때 바뀌므로 키로 쓰지 않는다.
export function listBots(c, query = '') {
    const active = c.characters?.[c.characterId]?.avatar;
    const fold = s => String(s).normalize('NFKC').toLowerCase().trim();
    return (c.characters ?? []).filter(x => x?.avatar && x.avatar !== active && !x.data?.extensions?.grailwar && fold(x.name).includes(fold(query)))
        .map(({ name, avatar }) => ({ name, avatar, thumbnail: c.getThumbnailUrl?.('avatar', avatar) }));
}

export async function readBot(c, avatar, request = fetch) {
    let card = c.characters.find(x => x?.avatar === avatar);
    if (!card || !listBots(c).some(x => x.avatar === avatar)) throw Error('선택할 수 없는 카드입니다.');
    if (card.shallow || !card.data) {
        // getOneCharacter는 전역 목록을 갱신하므로 동일한 조회 API의 응답만 읽는다.
        const r = await request('/api/characters/get', { method:'POST', headers:c.getRequestHeaders(), body:JSON.stringify({avatar_url:avatar}) });
        if (!r.ok) throw Error('카드 조회 실패');
        card = await r.json();
        if (card.avatar !== avatar || card.data?.extensions?.grailwar) throw Error('카드 확인 실패');
    }
    const d = card.data ?? card;
    const books = [...new Set([d.extensions?.world,d.extensions?.worlds,card.extensions?.world,card.extensions?.worlds].flat()
        .filter(k => typeof k==='string' && k.trim()))];
    return {
        name: clean(card.name || d.name).replace(/\s+/g,' '),
        fields: ['description','personality','mes_example'].map(k => {
            const field=d[k] ?? card[k];
            return k==='mes_example' ? cleanDialogue(field) : clean(field);
        }),
        embedded: loreEntries(d.character_book ?? card.character_book), book:books[0] || '', books,
    };
}

export async function linkedLore(c, source, missing=[]) {
    if (!source.book) return source.embedded;
    const out=[...source.embedded];
    for (const name of source.books ?? [source.book]) {
        try {
            const book=await c.loadWorldInfo?.(name);
            if (!book) throw Error('로어북 조회 실패');
            out.push(...loreEntries(book,name));
        } catch { missing.push(name); }
    }
    return out;
}

function loreEntries(book,origin='내장 로어북') {
    return Object.entries(book?.entries ?? {}).flatMap(([index,e])=>{
        if (!e || e.disable || e.enabled===false || e.extensions?.disabled) return [];
        const raw=e.comment || e.name || '', title=clean(raw), text=clean(e.content);
        if (!text || (raw && !title) || /규칙|템플릿|지침|운영\s*(?:규정|방법|수칙)|template|instruction/i.test(raw)) return [];
        const keys=[...new Set([e.key,e.keys].flat().map(plain).filter(Boolean))];
        return [{book:origin==='내장 로어북' && book.name ? origin+' · '+book.name : origin,
            uid:e.uid ?? e.id ?? index,title,text,keys}];
    });
}

export const identityLabels = {
    basic:'기본 정보', look:'외형·복장', nature:'성격·가치관·기호·결점', past:'출생·과거·경력',
    ability:'고유 능력·신체 특성·장비', speech:'말투·호칭·대사 예시', choices:'상황별 판단과 행동', other:'기타 원본 설정',
};
const groups = [
    ['speech',/말투|호칭|일인칭|존댓말|반말|대사|speech|voice|dialogue|quotes?|speaking|어미|화법|口調|話し方|说话/i],
    ['past',/과거|배경|출신|출생|경력|이력|태어|생애|가문|background|history|backstory|origin|born|birth|career|past|背景|経歴|过去|過去|经历/i],
    ['ability',/신체.{0,3}특성|검술|쌍검|마법에|장비|능력|특기|기술|무기|법보|스킬|abilit|equipment|power|weapons?|skills?|physical traits|artifact|能力|装備|技能|武器/i],
    ['look',/신장|^키$|턱\s*라인|얼굴|눈동자|^눈$|피부|체격|체형|외형|외모|생김새|차림|머리|복장|의상|장신구|appearance|looks|height|hair|eyes?|face|build|body|outfit|clothing|accessor|外見|外貌|服装|衣装/i],
    ['choices',/하면|을 때|라면|선택|거절|판단|행동|when |if |behaviou?r|decisions?|actions?|行動|行为/i],
    ['nature',/성격|가치관|선호|취미|관심사|기호|취향|결점|좋아|싫어|personality|likes|hobbies|interests?|preferences?|values?|flaws?|性格|趣味|兴趣/i],
    ['basic',/이름|연령|나이|성별|종족|혈통|직업|거주|소속|신분|기본|정체|인적 사항|identity|basics?|profile|gender|species|occupation|residen|affiliation|\b(?:name|age|sex|race|job|address)\b|基本|年齢|年龄|性別|性别/i],
];
const category=s=>groups.find(([,re])=>re.test(s))?.[0];
// 이름이 같은 구역도 합치지 않는다. 구역 번호는 편집 중에만 사용한다.
const realName=/^(?:#+\s*)?(?:진명|본명|本名|real name|true name)\s*[:：=–—-]/i;
function personLine(line) {
    const s=line.replace(/\*\*/g,'').replace(/^(?:[-+*]|\d+[.)])\s+/,'').trim();
    const h=headingOf(s), head=h.body;
    const labelled=head.match(/^(?:(?:이름|성명|진명|본명|名前|本名|氏名|real name|true name|캐릭터\s*이름|(?:full\s+)?name|姓名|名字|角色名|(?:npc|character)\s+name)\s*(?:[:：=]|[-–—])|(?:등장인물|인물|캐릭터|npc|char|character|人物|角色)\s*[-–—:：]|\[(?:npc|인물|캐릭터|character|人物|角色)\])\s*(.+)$/i);
    const roster=head.match(/^([^:：]{1,48})[:：]\s*(\d{1,3}\+?\s*(?:세)?\s*\/\s*(?:남성?|여성?|male|female|男|女).*)$/i);
    const raw=labelled?.[1] || roster?.[1] || (h.level && !h.world && !h.attribute && head);
    if (!raw) return;
    const [first,...detail]=raw.split(/\s+[-–—]\s+|[,;|]\s*/).map(x=>x.trim());
    const pair=first.match(/^(.+?)\s*[(（]([^()（）]{1,30})[)）]$/);
    const alias=pair && !/버전|시절|version|mode|폼|\d+세/i.test(pair[2]) ? pair[2] : '';
    const name=alias ? pair[1].trim() : first;
    if (/^(?:미상|불명|미정|없음|unknown|none)$/i.test(name) || /[.!?。]$/.test(name)) return;
    if (!name || (!labelled && eventTitle.test(name)) || name.length>60 || isSection(name) || headingOf(name).world || /[{}<>:：]|규칙|템플릿|지침|가이드|출력|작성법|주의사항|명단|설명서/.test(name)) return;
    return {name, alias, text:roster?.[2] || detail.join(' '), explicit:!!(labelled||roster)};
}
const groupTitle=/^(?:등장인물|인물 소개|인물 목록|구성원|characters|members|npcs|cast|profiles|角色列表)$/i;
const profileHint=/^(?:이름|나이|성별|종족|직업|소속|성격|말투|외형|외모|능력|기본 정보|name|gender|age|occupation|species|appearance|personality|identity|basics|profile|性格|年齢|年龄|性別|性别)$/i;
const nameShape=/^(?:[A-Z]|Character [\p{L}\d_-]+|[가-힣]{2,6}|[一-龥ぁ-んァ-ヶ]{1,10}|[A-Z][a-z'-]+(?: [A-Z][a-z'-]+){0,2})$/u;
function metaName(value) {
    if (!value) return;
    const head=personLine(value);
    if (head) return head;
    const plainName=personLine('이름: '+value);
    if (plainName) return {...plainName,explicit:false};
}
const sameName=(a,b)=>a && b && formKey(a)===formKey(b);

// 한 번 정한 구역 경계를 후보·보충·추출에 공통으로 쓴다. 미지정 구역은 편집 중 확인용으로만 남긴다.
function splitDocument(text,index,{title='',keys=[]}={}) {
    const rows=[...documentRows(text)];
    const people=[], world=[], loose=[];
    const meta=headingOf(title);
    const common=meta.world || eventTitle.test(title) ||
        /^(?:세계관|조직|장소|지역|사건|world|location|organi[sz]ation|event|faction|世界観|世界观|組織|组织)(?:\s|[:：|/·-])/i.test(meta.body);
    const named=common || groupTitle.test(meta.key) ? null : metaName(title);
    const hints=new Set(keys.map(formKey));
    let groupDepth=null, memberList=false;
    for (const r of rows) {
        r.group=groupTitle.test(r.h.key) && !r.h.value;
        if (r.group) {
            groupDepth=r.h.level;
            memberList=true;
        } else if (r.world || r.h.level || r.h.attribute && !r.h.value) {
            memberList=false;
            if (r.world || r.h.level<=groupDepth) groupDepth=null;
        }
        const member=memberList && !r.h.attribute && r.text.match(/^(?:[-*+]|\d+[.)])\s+([^:：]{2,32}?)\s*(?:[:：]|\s+[-–—]\s+)\s*(.+)$/);
        r.head=r.world || r.group ? null : personLine(r.text) || (member && personLine('이름: '+member[1]+' — '+member[2]));
        if (r.head && !r.head.explicit && r.h.value) r.head=null;
        r.inGroup=groupDepth!==null;
        r.inlineWorld=r.h.world && !r.h.level && !!r.h.value;
    }
    const evidence=rows.some(r=>!r.world && (r.h.attribute || r.h.value && category(r.h.key)));
    const first=rows.find(r=>!r.world);
    const keyNames=keys.filter(k=>nameShape.test(k) && metaName(k) && !groupTitle.test(k));
    const titleMatch=named && (hints.has(formKey(named.name)) || named.explicit ||
        first?.text.startsWith(named.name) && /^(?:은|는|이|가|의)\s/.test(first.text.slice(named.name.length)));
    const fallback=titleMatch || (evidence && named && nameShape.test(named.name) && !first?.head) ? named :
        evidence && keyNames.length===1 && (!named || rows.some(r=>r.text.includes(keyNames[0]))) ? metaName(keyNames[0]) : null;
    let active, uncertain=false;
    function begin(head,level) {
        active={name:head.name,index,level,rows:[],aliases:[],explicit:head.explicit,hasRealName:false};
        people.push(active);
        uncertain=false;
    }
    // 제목/키워드는 본문에 명시한 이름보다 우선하지 않는다.
    if (!common && fallback && !rows.some(r=>!r.world && (r.head?.explicit || r.group)) &&
        (!first?.head || !sameName(first.head.name,fallback.name) && !rows.some(r=>r.head && sameName(r.head.name,fallback.name)) &&
            !rows.some((r,i)=>r.head && rows[i+1]?.h.level>r.h.level))) begin(fallback,0);
    for (const [i,r] of rows.entries()) {
        const {text:line,h,head}=r;
        if (r.world || (common && !active && !r.inGroup && !(head?.explicit && /^(?:인물|캐릭터|npc|character|人物|角色)$/i.test(h.key)))) {
            if (!r.inlineWorld) active=null;
            world.push(line); continue;
        }
        if (r.group) { active=null; continue; }
        if (active?.grouped && !r.inGroup) active=null;
        let start=!!head;
        if (head && !head.explicit) {
            const next=rows[i+1];
            const match=sameName(head.name,named?.name) || hints.has(formKey(head.name));
            const nested=next?.h.level>h.level;
            const facts=next && !next.world && (next.h.attribute || profileHint.test(next.h.key) || next.text.includes(head.name));
            const sibling=active && h.level && (!active.level || h.level===active.level);
            const repeated=sibling && facts && active.rows.some(v=>headingOf(v).key===next.h.key);
            // 임의의 소제목도 보존한다. 같은 깊이에서는 반복되는 시트 구조와 이름 단서를 함께 본다.
            const root=!active && (r===first || r.inGroup || rows[i-1]?.world);
            const pair=next?.head?.explicit && sameName(next.head.name,head.name);
            const isChild=active?.level && h.level>active.level;
            const parallel=sibling && active.rows.some(v=>headingOf(v).level>h.level);
            const shortProfiles=sibling && !evidence && next && !next.h.level && !next.world &&
                active.rows.length && active.rows.every(v=>!headingOf(v).level) &&
                nameShape.test(active.name) && nameShape.test(head.name) && !head.name.includes(' ');
            // 서로 다른 속성을 쓰더라도 양쪽 모두 키와 값으로 작성한 시트이면 경계를 유지한다.
            const properties=sibling && next?.h.value && (facts || category(next.h.key)) && active.rows.some(v=>{
                const field=headingOf(v);
                return field.value && (field.attribute || category(field.key));
            });
            start=pair || !isChild && (
                match || r.inGroup && (!active || sibling) ||
                root && (facts || nested || evidence || next && nameShape.test(head.name)) ||
                sibling && (shortProfiles || repeated || (properties || nested && (parallel || !active.level)) && nameShape.test(head.name) || sameName(active.name,head.name))
            );
            // 독립 인물일 수도 있는 짧은 동급 표제는 사용자 확인으로 넘긴다.
            if (!start && sibling && active.rows.length && !head.name.includes(' ') &&
                nameShape.test(head.name) && nameShape.test(active.name) &&
                (!evidence || parallel || next?.h.level===h.level && next.h.attribute || next?.text.startsWith(head.name))) uncertain=true;
        }
        if (start) {
            if (!active && !people.length && loose.length && loose.every(v=>headingOf(v).attribute)) {
                begin(head,h.level);
                active.rows.push(...loose.splice(0));
                active.explicit=false;
            }
            if (active && !active.hasRealName && realName.test(line) && (!active.rows.length || !h.level)) {
                active.hasRealName=true;
                active.aliases.push(head.name);
            } else {
                const repeated=active && sameName(head.name,active.name) && head.explicit && !active.explicit &&
                    !active.rows.some(v=>headingOf(v).level && headingOf(v).key===rows[i+1]?.h.key) &&
                    (active.rows.every(v=>headingOf(v).level || headingOf(v).value) ||
                        !h.level && active.rows.some(v=>/^(?:identity|basics?|profile|기본 정보|신상)$/i.test(headingOf(v).key))) && !(head.alias && active.aliases.length && !active.aliases.includes(head.alias));
                if (!repeated) begin(head,h.level);
                active.explicit ||= head.explicit;
                active.hasRealName=realName.test(line);
            }
            active.grouped=r.inGroup;
            if (head.alias) active.aliases.push(head.alias);
            if (head.text) active.rows.push(head.text);
        } else if (!active || uncertain) loose.push(line);
        else {
            const alias=line.match(/^(?:[-*]\s*)?(?:별명|별칭|통칭|이명|표자|자|字|호|alias(?:es)?|nicknames?|aka)\s*[:：=]\s*(.+)$/i);
            if (alias) active.aliases.push(...alias[1].split(/[,、/|]/).map(x=>x.trim()));
            else active.rows.push(line);
        }
    }
    return {people,world,loose};
}
export function profilesIn(source) {
    return distinctAliases(source.fields.slice(0,2).flatMap((field,i)=>splitDocument(field,i).people));
}
function loreParts(item,index) {
    const {title='',book='로어북',uid=index,keys=[]}=item;
    const parts=splitDocument(item.text ?? item,0,{title,keys});
    const origin=book+' #'+(index+1)+(title?' · '+title:'');
    const id=JSON.stringify([book,uid]);
    const people=distinctAliases(parts.people).map((p,i)=>({...p,origin,lore:true,id:id+'/'+i}));
    return {...parts,people,keys,origin,id,title};
}

export const formKey=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
export function distinctAliases(found) {
    const seen=new Map();
    for (const p of found) for (const key of new Set([p.name,...p.aliases].map(formKey))) seen.set(key,(seen.get(key)||0)+1);
    return found.map(p=>({...p,aliases:[...new Set(p.aliases)].filter(a=>a && a.length<=40 && !/[{}<>:：.!?]/.test(a) && formKey(a)!==formKey(p.name) && seen.get(formKey(a))===1)}));
}
export function peopleIn(source) {
    return [...new Set(profilesIn(source).map(p=>p.name))];
}
export function personOptions(source,lore=[]) {
    const card=profilesIn(source).map(p=>({...p,origin:p.index===0?'카드 설명':'성격'}));
    const books=lore.flatMap((item,i)=>loreParts(item,i).people);
    return distinctAliases([...card,...books]);
}

// 구역의 원문과 출처는 편집 중에만 보관한다. 선택하지 않은 보충 자료는 주입하지 않는다.
function optionalFields(source,options,person) {
    const choices=[];
    for (const [i,p] of options.entries()) {
        if (p===person || p.lore || person.lore || p.index===person.index ||
            formKey(p.name)!==formKey(person.name) || !p.rows.length) continue;
        choices.push({label:p.origin+' #'+(i+1)+' · '+p.name, text:p.rows.join('\n'),named:true});
    }
    if (!person.lore) source.fields.slice(0,2).forEach((v,index)=>{
        if (v && !options.some(p=>!p.lore && p.index===index))
            choices.push({label:index===0?'인물 미지정 · 카드 설명':'인물 미지정 · 성격',text:clean(v)});
    });
    return choices;
}
export function personSource(source,options,person) {
    const ambiguous=options.some(p=>p!==person && formKey(p.name)===formKey(person.name));
    const multi=person.lore || options.filter(p=>!p.lore).length>1;
    const fields=multi ? [person.rows.join('\n'),'',source.fields[2]] : [...source.fields];
    if (!multi) fields[person.index]=person.rows.join('\n');
    const others=options.filter(p=>p!==person).flatMap(p=>[p.name,...p.aliases]);
    const supplements=multi ? optionalFields(source,options,person) : [];
    const review=person.lore ? [] : splitDocument(source.fields[person.index],person.index).loose;
    return {fields,review,scoped:true,profileIndex:multi ? 0 : person.index,multi,ambiguous,aliases:person.aliases,others,supplements};
}

export const loreLabels={person:'인물 설정',related:'관련 설정·관계',world:'공통 설정',other:'기타·미분류'};
export function loreOptions(entries,who,aliases=[]) {
    const names=[who,...aliases].map(formKey).filter(Boolean);
    const options=entries.flatMap((item,entry)=>{
        const {people,world,loose,keys,origin,id}=loreParts(item,entry);
        const result=[];
        function add(rows,kind,key,person) {
            if (!rows.length) return;
            const text=rows.join('\n');
            const search=formKey([origin,...keys,person?.name,text].join(' '));
            const related=names.some(n=>(person ? formKey(text) : search).includes(n));
            if (kind==='other' && related) kind='related';
            const label=origin+(person ? ' · '+person.name+' #'+(people.indexOf(person)+1) : '');
            const others=people.filter(p=>p!==person).flatMap(p=>[p.name,...p.aliases]);
            result.push({entry,id:key,kind,label,text,keys,search,named:kind!=='world',person:person?.name,others});
        }
        for (const p of people) {
            const match=[p.name,...p.aliases].some(n=>names.includes(formKey(n)));
            add(p.rows,match?'person':'other',p.id,p);
        }
        add(world,'world',id+'/world');
        add(loose,'other',id+'/loose');
        return result;
    });
    const order=Object.keys(loreLabels);
    return options.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind));
}

// 인물 표제가 없는 칸에서는 다른 이름으로 시작하는 서술을 자동으로 귀속하지 않는다.
function uncertainSubject(text,names,user) {
    const lead=text.match(/^([가-힣]{2,5}|[A-Z][A-Za-z'-]{1,29})(이|가|은|는|의)\s+(.+)$/);
    if (!lead) return false;
    const [,name,particle,predicate]=lead;
    if (names.has(formKey(name)) || name===user || mentionsPlayer(text.split(/\s+/,1)[0],user) || isSection(name)) return false;
    if (/^(?:그녀|자신|본인|그들|우리|우린|당신|유저|플레이어|사용자)$/.test(name)) return false;
    // ‘당신에게는’, ‘처음에는’처럼 대상이나 상황에 붙은 보조사를 주어로 읽지 않는다.
    if (/^(?:은|는)$/.test(particle) && /(?:에게|한테|에|에서|과|와|부터|까지|보다|때|처럼|만)$/.test(name)) return false;
    // 조사 하나로 인물을 추정하지 않는다. 인물 소개, 발화나 성격 서술이라는 단서가 더 필요하다.
    if (particle==='의') return /^(?:성격|말투|외형|과거|배경|능력|행동|특징|독백|목소리|대사|발화)/.test(predicate);
    return /^(?:(?:매우|늘|아주|무척|꽤)\s+)?(?:냉정|활발|차분|과묵|다정|친절|명랑|조용|난폭|상냥|무뚝뚝|침착|용감|잔인|웃었|말했|물었|기사다|사냥꾼|검사다|마술사|검술의 달인)/.test(predicate);
}
// 타인의 이름이 등장해도 선택한 인물의 판단·가족 관계는 남긴다.
// 독립 주어가 바뀌는 경우와 목적어·수량 표현을 구별한다.
export function foreignSubject(text,names,user,others=[]) {
    const subject=text.replace(/^(?:성격|과거|배경|설정|관계|능력|말투)\s*[:：]\s*/,'');
    if (thirdPerson.test(subject) && !/^(?:친구|동료|가족)(?:가|이)\s+(?:없는|있으면|필요한)/.test(subject)) return true;
    if (/^\{\{char\}\}/i.test(subject)) return false;
    if (others.some(n=>subject.startsWith(n) && /^(?:은|는|이|가|의|과|와|랑|처럼|:|：|\s|$)/.test(subject.slice(n.length)))) return true;
    return uncertainSubject(subject,names,user);
}
function* fieldRows(field,example) {
    if (!example) { yield* documentRows(field); return; }
    for (const text of cleanDialogue(field).split('\n')) if (text) yield {text};
}
export function extract(source, who, user, lore = [], people = peopleIn(source), review = []) {
    review.push(...(source.review ?? []));
    const buckets = Object.fromEntries([...Object.keys(identityLabels),'relation'].map(k => [k,[]]));
    const custom=!!source.custom || (!source.scoped && (people.length ? !people.includes(who) : source.name!==undefined && (!source.name || source.name!==who)));
    const multi=custom || (source.multi ?? (people.length>1));
    const others=[...new Set([...people,...(source.others??[])])].filter(n=>n && formKey(n)!==formKey(who));
    const speakers=new Set((source.ambiguous ? source.aliases : [who,...(source.aliases??[])]).map(formKey));
    const names=new Set([who,...(source.aliases??[])].map(formKey));
    for (const [i,field] of [...source.fields,...lore].entries()) {
        if (i>=3 && typeof field!=='string') { review.push(clean(field?.text)); continue; }
        const example=i===2;
        const sections=example || source.scoped ? [] : splitDocument(field,i).people;
        // 이미 선택한 구역은 다시 인물로 분할하지 않는다.
        if (i>=3 && sections.length) { review.push(clean(field)); continue; }
        const matches=sections.filter(p=>sameName(p.name,who));
        if (sections.length && matches.length!==1) { review.push(clean(field)); continue; }
        const selected=matches.length ? matches[0].rows.join('\n') : field;
        const headings=[];
        let speaker='', privateTurn=false, topic='', section='';
        for (const entry of fieldRows(selected,example)) {
            let row=entry.text;
            let attribute='';
            if (entry.world) {
                if (entry.h.value || !entry.h.world) review.push(row);
                continue;
            }
            if (example) {
                if (row==='<START>') { speaker=''; privateTurn=false; continue; }
                if (narratedTurn.test(row) || (!speakerTag.test(row) && foreignSubject(row,names,user,others))) {
                    speaker=''; privateTurn=false; review.push(row); continue;
                }
                const tag=row.match(speakerTag);
                if (tag) {
                    const label=tag[1].trim();
                    // 대시 앞이 문장 조각인 경우에 이전 화자가 명확하면 발화를 이어 간다.
                    const continuation=speakers.has(formKey(speaker)) && !speakers.has(formKey(label)) &&
                        !others.includes(label) && /[-—–]/.test(tag[0]) && /^(?:난|나는|전|저는|내가|제가|그런데|하지만)\s/.test(label);
                    if (!continuation) speaker=label;
                    if (!continuation) privateTurn=false;
                    if (/^\{\{char\}\}$/i.test(speaker) && !multi) speaker=who;
                }
                if (!speaker || !speakers.has(formKey(speaker))) {
                    if (!speaker || (tag && /[-—–]/.test(tag[0]) && !others.includes(speaker) && !/^\{\{user\}\}$/i.test(speaker)) || /^\{\{char\}\}$/i.test(speaker) || (source.ambiguous && names.has(formKey(speaker)))) review.push(row);
                    continue;
                }
            } else {
                if (/^(?:별명|별칭|통칭|이명|표자|자|字|호|aliases?|alias|nicknames?|aka)\s*[:：=]/i.test(row)) continue;
                const h=entry.h;
                if (!h.value && (h.level || h.attribute || /^\*\*[^*]+\*\*:?$/.test(row))) {
                    const level=h.level || 7;
                    while (headings.length && headings.at(-1).level>=level) headings.pop();
                    headings.push({level,key:h.key});
                    topic=headings.map(x=>x.key).join(' / ');
                    section=category(h.key) || (headings.length>1 && category(headings.at(-2).key)) || 'other';
                    continue;
                }
                if (h.value) {
                    attribute=category(h.key);
                    if (h.level && h.level<=(headings.at(-1)?.level ?? 0)) { headings.length=0; topic=section=''; }
                    row=h.body;
                }
                if (!source.scoped && !sections.length && multi && !row.startsWith(who)) {
                    review.push(row); continue;
                }
            }
            if (custom && !example) continue;
            // 한 줄에서 명시한 다른 주체는 그 뒤의 생략된 주어에도 이어진다.
            let outside=false;
            const foreign=text=>foreignSubject(text,names,user,others);
            for (const part of relationParts(row,user,example,who,foreign)) {
                const sentence=part.text;
                if (!example) {
                    const lead=sentence.match(/^(.+?)(?:은|는|이|가)\s/)?.[1];
                    if ((lead && names.has(formKey(lead))) || /^\{\{char\}\}/i.test(sentence)) outside=false;
                    else if (foreignSubject(sentence,names,user,others)) outside=true;
                }
                if (outside) {
                    review.push(sentence);
                    continue;
                }
                const value=plain(resolveNames(sentence,who,user));
                if (!value) continue;
                const related=privateTurn || part.kind==='bond';
                if (example && related) privateTurn=true;
                const key=related ? 'relation' : example ? 'speech' : attribute || (section!=='other' && section) || category(sentence) || 'other';
                buckets[key].push(topic && !related ? plain(resolveNames(topic,who,user))+': '+value : value);
            }
        }
    }
    return Object.fromEntries(Object.entries(buckets).map(([k,v]) => [k, [...new Set(v)].join('\n')]));
}

// 편집본에 실제로 남은 자료만 사용 처리한다. 원문과 ID는 전쟁에 저장하지 않는다.
export function appendSections(editor,items,people=[],review=[]) {
    const {profile,playerName,aliases}=editor;
    const used=new Set(editor.used);
    let count=0;
    function merge(obj,key,text) {
        if (!text) return false;
        const lines=new Set((obj[key] || '').split('\n').filter(Boolean));
        const size=lines.size;
        for (const line of text.split('\n')) if (line.trim()) lines.add(line);
        if (lines.size===size) return false;
        obj[key]=[...lines].join('\n');
        return true;
    }
    for (const item of items) {
        if (item.id && used.has(item.id)) continue;
        let added=false;
        if (item.background) {
            // 다른 사람의 배경에서 같은 문장이 반복되더라도 귀속 정보를 잃지 않는다.
            const text=clean(item.text);
            if (!text) continue;
            const lines=item.person ? text.split('\n').map(line=>item.person+' · '+line).join('\n') : text;
            added=merge(editor,'background',lines);
        } else {
            const scoped={fields:[item.text,'',''],scoped:true,aliases,others:item.others};
            const {relation,...core}=extract(scoped,profile.name,playerName,[],people,review);
            added=merge(editor,'relation',relation);
            for (const [key,v] of Object.entries(core)) if (merge(editor.identity,key,v)) added=true;
        }
        if (!added) continue;
        count++;
        if (item.id) used.add(item.id);
    }
    editor.used=[...used];
    if (count && editor.adapted) editor.reviewAdaptation=true;
    return count;
}

// 긴 원문은 별도 보존한다. 정해진 토큰 수에서 자르지 않고 말투와 상황별 선택이 담긴 문장을 우선한다.
export function concise(text, expanded=false, omitted) {
    if (!text) return '';
    const target = expanded ? 1100 : 440;
    if (text.length <= target) return text;
    const lines = text.split(/\n+|(?<=[.!?。])\s+/).flatMap(l => l.length > target ? l.split(/(?<=,)\s+/) : [l]);
    const ranked = [...new Set(lines.filter(Boolean))].map((s,i) => ({s,i,
        score:Number(i===0)+Number(/일인칭|존대|반말|호칭|절대|거부|평소|두려|결점|약점|가치|때는|라면|하면|대신|신념|자신을|말투|존댓말|선택|원칙|망설|부른다/.test(s))*3+Number(/[“"「]|[:：]/.test(s))
    })).sort((a,b)=>b.score-a.score);
    const chosen=[];
    let used=0;
    for (const item of ranked) {
        const space=target-used-(chosen.length ? 1 : 0);
        if (space<=0) break;
        if (item.s.length>space && chosen.length) continue;
        let s=item.s;
        if (s.length>space) s=s.slice(0,space-1).replace(/[\uD800-\uDBFF]$/,'')+'…';
        chosen.push({...item,s}); used+=s.length+(chosen.length>1 ? 1 : 0);
    }
    if (omitted) {
        const whole=new Set(chosen.map(x=>x.s));
        for (const line of new Set(lines)) if (line && !whole.has(line)) omitted.push(line);
    }
    return chosen.sort((a,b)=>a.i-b.i).map(x=>x.s).join('\n');
}

export async function thumbnail(url) {
    if (!url) return '';
    try {
        const img = new Image();
        img.src = url;
        await Promise.race([img.decode(), new Promise((_, fail) => setTimeout(fail, 5000))]);
        const size = Math.min(256, img.naturalWidth, img.naturalHeight);
        if (!size) return '';
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.getContext('2d').drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)*.1,side,side,0,0,size,size);
        const data = canvas.toDataURL('image/webp', .85);
        return data.startsWith('data:image/webp;') ? data : canvas.toDataURL('image/jpeg', .85);
    } catch { return ''; }
}
export const safePicture = s => typeof s === 'string' && /^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(s) ? s : '';
export function displayPicture(partner) {
    const id = 'gw-bot-portrait';
    const style = document.getElementById(id) || document.head.appendChild(Object.assign(document.createElement('style'), {id}));
    const pic = safePicture(partner?.picture);
    const key = partner?.id;
    style.textContent = pic && /^[a-z0-9-]+$/i.test(key) ? '.gw-face-bot-'+key+',.custom-gw-face-bot-'+key+'{--gw-face:url("'+pic+'");display:block}' : '';
}
