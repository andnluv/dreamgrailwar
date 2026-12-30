import { clean, cleanDialogue, documentRows, headingOf, eventTitle, sectionTitle, plain, speakerTag, narratedTurn } from './bot-document.js';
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
    const out=new Map(source.embedded.map(e=>[JSON.stringify(e),e]));
    for (const name of source.books ?? [source.book]) {
        try {
            const book=await c.loadWorldInfo?.(name);
            if (!book) throw Error('로어북 조회 실패');
            for (const entry of loreEntries(book)) out.set(JSON.stringify(entry),entry);
        } catch { missing.push(name); }
    }
    return [...out.values()];
}

function loreEntries(book) {
    return Object.values(book?.entries ?? {}).filter(e => e && !e.disable && e.enabled !== false && !e.extensions?.disabled)
        .map(e => {
            const title=clean(e.comment || e.name), text=clean(e.content);
            const rawTitle=e.comment || e.name || '';
            if (!text || (rawTitle && !title) || /규칙|템플릿|지침|운영\s*(?:규정|방법|수칙)|template|instruction/i.test(rawTitle)) return '';
            if (eventTitle.test(title) || headingOf(title).world) return '';
            const named=personLine(title);
            const first=text.split('\n')[0];
            const keys=[e.key,e.keys].flat().filter(k=>typeof k==='string');
            const heading=personLine(first);
            const titled=!!title && !profilesIn({fields:[text]}).length;
            if (titled && named?.explicit) return title+'\n'+text;
            // 평문 제목과 본문 주체가 일치하면 로어 인물 검색과 동일인 확인을 거친다.
            if (titled && !named && personLine('이름: '+title) && first.startsWith(title) &&
                /^(?:은|는|이|가|의)\s/.test(first.slice(title.length)))
                return '이름: '+title+'\n'+text;
            if (heading && !heading.explicit && [title,...keys].includes(heading.name)) return '이름: '+first.replace(/^#+\s*|^\[|\]$/g,'')+text.slice(first.length);
            return titled ? {title,text} : text;
        }).filter(Boolean);
}

const groups = [
    ['speech',/말투|호칭|일인칭|존댓말|반말|speech|voice|어미|화법/i],
    ['look',/턱\s*라인|얼굴형|눈동자|피부|외형|외모|생김새|차림|머리카락|appearance|looks/i],
    ['past',/과거|배경|출신|출생|이력|background|history/i],
    ['ability',/검술|쌍검|마법에|장비|능력|특기|기술|ability|equipment|power/i],
    ['choices',/하면|을 때|라면|선택|거절|판단|행동|when |if /i],
];
export const identityLabels = { nature:'성격·가치관·결점', speech:'말투·호칭·대사 예시', choices:'상황별 판단과 행동', look:'외형', past:'과거와 배경', ability:'고유 능력·장비' };
// 이름이 같은 구역도 합치지 않는다. 구역 번호는 편집 중에만 사용한다.
const realName=/^(?:#+\s*)?(?:진명|본명|本名|real name|true name)\s*[:：=–—-]/i;
function settingRow(line) {
    const pair=line.match(/^(?:#+\s*|\[)([^:：\]]+)\s*[:：]\s*(.+?)\]?$/);
    return pair && sectionTitle.test(pair[1].trim()) ? pair[1].trim()+': '+pair[2] : line;
}
function personLine(line) {
    const s=line.replace(/\*\*/g,'').replace(/^(?:[-+*]|\d+[.)])\s+/,'').trim();
    const head=s.replace(/^#{1,6}\s*/, '').replace(/^\[((?:character|char|npc|캐릭터|인물|人物|角色)\s*[:：][^\]]+)\]$/i,'$1');
    const labelled=head.match(/^(?:(?:이름|성명|진명|본명|名前|本名|氏名|real name|true name|캐릭터\s*이름|(?:full\s+)?name|姓名|名字|角色名|(?:npc|character)\s+name)\s*(?:[:：=]|[-–—])|(?:등장인물|인물|캐릭터|npc|char|character|人物|角色)\s*[-–—:：]|\[(?:npc|인물|캐릭터|character|人物|角色)\])\s*(.+)$/i);
    const roster=head.match(/^([^:：]{1,48})[:：]\s*(\d{1,3}\+?\s*(?:세)?\s*\/\s*(?:남성?|여성?|male|female|男|女).*)$/i);
    const title=s.replace(/^【(.+)】$/,'[$1]').match(/^#{1,6}\s+([^:#]+)$|^\[([^\]]+)\]$/);
    const raw=labelled?.[1] || roster?.[1] || title?.[1] || title?.[2];
    if (!raw) return;
    const [first,...detail]=raw.split(/\s+[-–—]\s+|[,;|]\s*/).map(x=>x.trim());
    const pair=first.match(/^(.+?)\s*[(（]([^()（）]{1,30})[)）]$/);
    const alias=pair && !/버전|시절|version|mode|폼|\d+세/i.test(pair[2]) ? pair[2] : '';
    const name=alias ? pair[1].trim() : first;
    if (/^(?:미상|불명|미정|없음|unknown|none)$/i.test(name) || /[.!?。]$/.test(name)) return;
    if (!name || (!labelled && eventTitle.test(name)) || name.length>60 || sectionTitle.test(name) || /[{}<>:：]|규칙|템플릿|지침|가이드|출력|작성법|주의사항|명단|설명서/.test(name)) return;
    return {name, alias, text:roster?.[2] || detail.join(' '), explicit:!!(labelled||roster)};
}
export function profilesIn(source) {
    const out=[];
    for (const [index,field] of source.fields.slice(0,2).entries()) {
        let active, group=false;
        for (const {text:row,h,world} of documentRows(field)) {
            if (world) {
                // 다인 카드에서 선택한 구역만 다시 읽을 때도 세계관 경계를 잃지 않는다.
                if (active) active.rows.push(row);
                continue;
            }
            if (/^(?:#+\s*|\[)?(?:등장인물|인물 소개|구성원|characters|members|npcs)\]?\s*[:：]?$/i.test(row)) {
                group=true; active=null; continue;
            }
            const member=group && row.match(/^(?:[-*+]|\d+[.)])\s+([^:：]{2,32}?)\s*(?:[:：]|\s+[-–—]\s+)\s*(.+)$/);
            const head=personLine(row) || (member && personLine('이름: '+member[1]+' — '+member[2]));
            // 이름 표제보다 깊은 일반 소제목은 하위 정보다. 명시한 인물 표제는 깊이에 관계없이 분리한다.
            if (active && active.level>0 && h.level>active.level && head && !head.explicit && !head.alias && !group &&
                !/^[가-힣]{1,5}$|^[一-龥ぁ-んァ-ヶ]{1,12}$|^[A-Z][a-zA-Z'-]{1,29}(?: [A-Z][a-zA-Z'-]{1,29})?$/.test(head.name)) {
                if (head.text) active.rows.push(head.text);
                continue;
            }
            if (head) {
                // 명시적인 진명·본명 필드만 연결한다. 반복, 독립 소제목, 다른 후보와 겹친 별칭은 구별한다.
                if (active && !active.hasRealName && realName.test(row) && (!active.rows.length || !h.level)) {
                    active.hasRealName=true;
                    active.aliases.push(head.name);
                    if (head.alias) active.aliases.push(head.alias);
                    if (head.text) active.rows.push(head.text);
                    continue;
                }
                // 명시적 이름이 반복되면 본문이 비어도 별도 후보로 둔다. 제목과 바로 아래 이름 표기는 한 구역이다.
                const conflict=head.alias && active?.aliases.length && !active.aliases.some(a=>formKey(a)===formKey(head.alias));
                if (!active || head.name!==active.name || active.rows.length || (head.explicit && active.explicit) || conflict) {
                    active={name:head.name,index,level:h.level,rows:[],aliases:[],explicit:head.explicit,hasRealName:realName.test(row)};
                    out.push(active);
                } else active.explicit ||= head.explicit;
                if (head.alias) active.aliases.push(head.alias);
                if (head.text) active.rows.push(head.text);
            } else if (active && row) {
                const alias=row.match(/^(?:[-*]\s*)?(?:별명|별칭|통칭|이명|표자|자|字|호|alias(?:es)?|nicknames?|aka)\s*[:：=]\s*(.+)$/i);
                if (alias) active.aliases.push(...alias[1].split(/[,、/|]/).map(x=>x.trim()));
                else {
                    const value=settingRow(row);
                    const heading=value.replace(/^#+\s*|^\[|\]$/g,'');
                    if (!/^(?:#|\[)/.test(value) || sectionTitle.test(heading))
                        active.rows.push(value);
                }
            }
        }
    }
    const found=out.filter(p=>p.explicit || p.rows.some(s=>/성격|나이|외모|말투|능력|성별|출신|외형|[0-9]세|age|sex|gender|personality|appearance|speech/i.test(s) || s.includes(p.name)) || out.length>1 && (p.rows.length || p.aliases.length));
    return distinctAliases(found);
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
    const books=lore.flatMap((field,i)=>profilesIn({fields:[field.text ?? field]}).map(p=>({...p,origin:'로어 '+(i+1),lore:true})));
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
    const others=options.filter(p=>p!==person).flatMap(p=>[p.name,...p.aliases]);
    const supplements=multi ? optionalFields(source,options,person) : [];
    return {fields,scoped:true,profileIndex:multi ? 0 : person.index,multi,ambiguous,aliases:person.aliases,others,supplements};
}

// 로어 항목은 표시하기 전에 인물별로 나눈다. 제목이 있는 구역은 사용자의 동일 인물 확인이 필요하다.
export function loreOptions(entries,who,aliases=[]) {
    const accepted=new Set([who,...aliases].map(formKey));
    return entries.flatMap((item,entry)=>{
        const text=item.text ?? item;
        const parts=profilesIn({fields:[text]});
        const label='로어 '+(entry+1)+(item.title ? ' · '+item.title : '');
        if (!parts.length) return [{entry,label,text:clean(text),named:!!item.title}];
        return parts.flatMap((p,i)=>{
            if (!accepted.has(formKey(p.name)) || !p.rows.length) return [];
            const others=parts.filter(q=>q!==p).flatMap(q=>[q.name,...q.aliases]);
            return [{entry,label:label+' · '+p.name+' #'+(i+1),text:p.rows.join('\n'),named:true,others}];
        });
    });
}
// 인물 표제가 없는 칸에서는 다른 이름으로 시작하는 서술을 자동으로 귀속하지 않는다.
function uncertainSubject(text,names,user) {
    const lead=text.match(/^([가-힣]{2,5}|[A-Z][A-Za-z'-]{1,29})(이|가|은|는|의)\s+(.+)$/);
    if (!lead) return false;
    const [,name,particle,predicate]=lead;
    if (names.has(formKey(name)) || name===user || mentionsPlayer(text.split(/\s+/,1)[0],user) || sectionTitle.test(name)) return false;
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
    const buckets = Object.fromEntries([...Object.keys(identityLabels),'relation'].map(k => [k,[]]));
    const custom=!!source.custom || (!source.scoped && (people.length ? !people.includes(who) : source.name!==undefined && (!source.name || source.name!==who)));
    const multi=custom || (source.multi ?? (people.length>1));
    const others=[...new Set([...people,...(source.others??[])])].filter(n=>n && formKey(n)!==formKey(who));
    const speakers=new Set((source.ambiguous ? source.aliases : [who,...(source.aliases??[])]).map(formKey));
    const names=new Set([who,...(source.aliases??[])].map(formKey));
    for (const [i,field] of [...source.fields,...lore].entries()) {
        if (i>=3 && field?.title) { review.push(clean(field.text)); continue; }
        const example=i===2;
        const sections=new Set(example ? [] : profilesIn({fields:[field]}).map(x=>x.name));
        // 이름만으로 로어의 여러 구역을 합치지 않는다. 명시적으로 선택한 구역은 별도 필드로 받는다.
        if (i>=3 && sections.size) { review.push(clean(field)); continue; }
        let topic='';
        let active=(i<2 && source.scoped) || (!multi && !sections.size), speaker='', privateTurn=false;
        for (const entry of fieldRows(field,example)) {
            let row=entry.text;
            if (entry.h && (entry.h.level || entry.h.attribute || entry.h.person || entry.world || /^[^:：]{1,30}[:：]/.test(row)))
                topic=!entry.h.value && /^(?:취미|관심사|선호|좋아하는\s*것|싫어하는\s*것|likes|dislikes|hobbies)$/i.test(entry.h.key) ? entry.h.key : '';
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
                row=settingRow(row);
                const member=row.match(/^(?:[-*+]|\d+[.)])\s+([^:：]{2,32}?)\s*(?:[:：]|\s+[-–—]\s+)\s*(.+)$/);
                const head=personLine(row) || (member && sections.has(member[1]) && {name:member[1],text:member[2]});
                if (head && realName.test(row) && !sections.has(head.name)) {
                    if (!head.text) continue;
                    row=head.text;
                }
                if (head && sections.has(head.name)) {
                    active=head.name===who;
                    if (!active || !head.text) continue;
                    row=head.text;
                }
                if (/^(?:#+\s*|\[)[^:：]+$/.test(row)) continue;
                if (!active && (sections.size || !row.startsWith(who))) {
                    if (!sections.size) review.push(row);
                    continue;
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
                const key=related ? 'relation' : example ? 'speech' : groups.find(([,re])=>re.test(sentence))?.[0] ?? 'nature';
                buckets[key].push(topic && !related ? topic+': '+value : value);
            }
        }
    }
    return Object.fromEntries(Object.entries(buckets).map(([k,v]) => [k, [...new Set(v)].join('\n')]));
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
