import { documentRows, plain } from './bot-document.js';

export function resolveNames(row, who, user) {
    return row.replace(/\{\{(char|user)\}\}(이(?=\s|$|[.,!?])|[와과은는가을를])?/gi, (_, k, suffix='') => {
        const name = k.toLowerCase()==='char' ? who : user || '플레이어';
        const last = name.at(-1);
        const pair = suffix && ['와과','는은','가이','를을'].find(s=>s.includes(suffix));
        return name + (pair && /[가-힣]/.test(last) ? pair[(last.charCodeAt(0)-44032)%28 ? 1 : 0] : suffix);
    });
}
// 인물 구역과 대화 화자를 따로 추적한다. 검토 목록은 확정본과 모델 입력에 넣지 않는다.
export const thirdPerson=/^(?:(?:성격|과거|배경|설정|관계)\s*[:：]\s*)?(?:(?:그의|그녀의|자신의|\S+의)\s*)?(?:친구|동료|언니|오빠|형|동생|누나|스승|부모|아버지|어머니|라이벌|친형|여동생|남동생)(?:인?\s+[가-힣A-Za-z]{1,20})?(?:이|가|은|는)\s/;
// 이름 일부가 겹치더라도 한국어 조사나 어절 경계가 있어야 플레이어로 본다.
export function mentionsPlayer(text,user) {
    if (!user) return false;
    for (let at=text.indexOf(user);at>=0;at=text.indexOf(user,at+user.length)) {
        const rest=text.slice(at+user.length);
        if ((!at || !/[\p{L}\p{N}_]/u.test(text[at-1])) &&
            /^(?:(?:이(?:와|랑|의|에게|한테)|에게|한테|와|과|의|을|를|은|는|이|가|랑|도|만|아|야)(?:는|은|도|만)?)?(?:$|[^\p{L}\p{N}_])/u.test(rest)) return true;
    }
    return false;
}

// 대상이 명시된 화법·행동은 성격 자료다. 이미 성립한 관계나 공유한 과거를 말할 때만 분리한다.
const player=/(?:\{\{user\}\}|플레이어|유저|사용자|당신|(?:^|[\s:：])너)(?:에게|한테|와|과|의|을|를|은|는|이|가|랑|만|도|\s|$)|\{\{user\}\}|(?:^|[\s:：])(?:네게|너한테|널\s|넌\s|너만)/i;
const pair=/(?:우리[는가]|우린|둘[은이]|두 사람[은이]?|너랑|너와)/;
const intimate=/(?:^|[\s:：“"「])(?:여보|자기야)(?=$|[\s,.?!…“”"」])|내 (?:남편|아내)|신혼부부|\b(?:we (?:live together|lived together|are married)|darling|honey|your (?:(?:childhood|old|best|close|former|longtime) )?(?:friend|lover|partner|wife|husband))\b/i;
const kin='연인|애인|소꿉친구|배우자|남편|아내|부부|가족|친구|동료|약혼자|형제|자매|남매|부모|아버지|어머니|누나|오빠|언니|동생';
const status=new RegExp('(?:'+kin+')(?:이(?:다|었|며|고|라|자|지|야|죠|에요|었습니다)|였다|였어|다|입니다|로 지내|였|지만|사이|인 사이|[.!。]|$)');
const history=/(?:동거|교제|결혼|약혼|사[귀귄겼]|연애\s*중|함께\s*여행했|(?:함께|같이)\s*(?:살[았던아]|살고|사는|산[다지]|삽니다|자랐|자란|보냈)|알고\s*(?:있었|지내|지낸|지냈|지낸다)|알아 왔|알던|학창\s*시절을\s*보냈|둘이.{0,32}부른다|dating|boyfriend|girlfriend)/i;
const hypothetical=/(?:된다면|라면|였다면|된다 해도|될\s*수|될지도|되고 싶|사귄다면|결혼한다면)/;
function priorBond(text,user,who) {
    if (intimate.test(text)) return true;
    if (hypothetical.test(text) && !/(?:오랜|오래전|어릴 때부터|소꿉친구|\d+년째)/.test(text)) return false;
    if (/^(?:관계\s*[:：]\s*)?(?:연인|애인|소꿉친구|배우자|교제 중|dating|boyfriend|girlfriend)(?:이[다었지며]|였|[.!。]|$)/i.test(text)) return true;
    const international=/\b(?:(?:childhood|longtime|best|old|close|former) friends?|friends? since|grew up (?:together|with)|married|engaged|lovers?|spouse|wife|husband|ex-partner)\b|幼馴染|幼なじみ|青梅竹[馬马]|恋人|戀人|婚約者|未婚[夫妻]|交際中|夫妻|曾经交往|一起长大/i;
    const named=mentionsPlayer(text,user) || !!(user && user!==who && international.test(text) && text.includes(user));
    const self=named && who===user && text.startsWith(who) && /^(?:은|는|이|가)\s/.test(text.slice(who.length)) && !mentionsPlayer(text.slice(who.length),user);
    if (!(player.test(text) || pair.test(text) || (named && !self))) return false;
    return international.test(text) || status.test(text) || history.test(text) || /(?:당신|너|플레이어|유저|\{\{user\}\})(?:을|를|만)\s*사랑(?:한|했|하)/i.test(text);
}

const classify=(text,user,who)=>({text,kind:priorBond(text,user,who)?'bond':'trait'});
// 원문을 보존하다가 주어 또는 관계의 범위가 바뀌는 경계에서만 나눈다.
function* clauses(sentence,user,who,foreign) {
    const boundary=/([,，;；]|하고|하지만|지만|고|며|는데|반면)\s+/g;
    let start=0;
    for(const m of sentence.matchAll(boundary)) {
        if (m.index<=start || /\s/.test(sentence[m.index-1])) continue;
        const end=m[1], left=sentence.slice(start,m.index), rest=sentence.slice(m.index+m[0].length);
        if(!rest) continue;
        const comma=/[,，;；]/.test(end);
        const head=comma ? left : left+end;
        const previous=priorBond(head,user,who), next=priorBond(rest,user,who);
        const changes=foreign?.(rest) || (foreign?.(head) && (rest.startsWith(who) || /^\{\{char\}\}/i.test(rest)));
        const independent=/^(?:\S+(?:에|을|를)\s+|(?:성격|외형|말투|특기|능력)\s*[:：]|\S+\s+(?:성격|화법|말투|기질|능력))/.test(rest);
        if(!changes && !(!previous && next) && !(previous && !next && independent)) continue;
        let text=head;
        if (end==='하고' || end==='하지만') text=left+'하다.';
        else if ((end==='며' || end==='지만') && /이$/.test(left)) text=left+'다.';
        else if(end==='지만' && previous) text=left+'다.';
        yield {text,kind:previous?'bond':'trait'};
        start=m.index+m[0].length;
    }
    if(start<sentence.length)yield classify(sentence.slice(start),user,who);
}
export function* relationParts(line,user,dialogue=false,who='',foreign) {
    if (dialogue) { yield classify(line,user,who); return; }
    for(const sentence of line.split(/(?<=[.!?。！？])\s+/))yield* clauses(sentence,user,who,foreign);
}
export function partnerText(value,{keep=false,user='',who='',accept,excluded,background=false}={}) {
    const result=[];
    for (const row of documentRows(value)) {
        if (row.world && !background) continue;
        const parts=[...relationParts(row.text,user,false,who)];
        const omitted=!keep && parts.some(p=>p.kind==='bond');
        if (omitted && excluded) for(const p of parts) if(p.kind==='bond')excluded.add(plain(resolveNames(p.text,who,user)));
        const text=omitted ? parts.filter(p=>p.kind==='trait').map(p=>p.text).join(' ') : row.text;
        const resolved=plain(resolveNames(text,who,user));
        if (resolved && (!accept || accept(parts,resolved))) result.push(resolved);
    }
    return result.join('\n');
}
export function firstMeeting(value,user='') { return partnerText(value,{user}); }
