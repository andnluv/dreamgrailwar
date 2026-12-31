const basicTitle = /^(?:기본\s*(?:정보|설정)|직업|취미|선호|좋아하는\s*것|싫어하는\s*것|관심사|기호|장단점|특이사항|likes|dislikes|hobbies|목표|가족|특기|역할|호칭|별명|별칭|단점|취향|설명|키|종족|학력|성향|기술|체형|성장\s*(?:환경|배경|과정)|가정\s*환경|유년기|가족\s*관계|인물\s*배경|개요|상세|프로필|이름|성별|나이|소속|성격|특징|성향|가치관|말투|화법|외모|외형|설정|배경|과거|세계관?|인물|등장인물|인물\s*소개|장비|전투|전투 방식|전투 스타일|전투 능력|combat|능력(?:\s*(?:및|과|·|\/|&)\s*장비)?|스킬|관계|인간관계|대화\s*예시|기타|basic(?:s| info(?:rmation)?)?|personality|appearance|description|speech|history|example[s]?|scenario|background|abilities|equipment|skills|traits|relationships?|characters?|profile|npcs?|world info|rules|template|notes|setting[s]?)$/i;
const extraTitle=/^(?:identity|outfits?|interests?|backstory|trivia|sexual attributes|romantic preferences|vulnerabilities|trauma|goals?|motivations?|love language|speech style|behaviou?r|personal(?: information| profile)|general information|age|race|species|gender|occupation|origins?|habits?|preferences|weaknesses|dialogue|voice|family|values|clothing|combat style|core traits|신상|신원|정체성?|개요|인적 사항|기본|의상|복장|옷차림|외관|개인사|생애|내력|약점|트라우마|동기|행동|습관|성적 특성|연애 취향|연애관|사랑의 언어|基本(?:情報|资料|資料|设定|設定)?|プロフィール|人物紹介|概要|個人情報|容姿|見た目|外見|外貌|外观|外觀|服装|衣装|衣着|身分|身份|性格|性別|性别|年齢|年龄|种族|種族|背景|经历|經歷|過去|过去|生い立ち|経歴|特技|能力|技能|スキル|弱点|弱點|趣味|好み|兴趣|興趣|爱好|喜好|人間関係|人际关系|人際關係|関係|关系|口調|話し方|说话方式|行動|行为|目標|目标|動機|动机|備考|备注|その他|其他|雑学|小知识|설정집|명부|구성원|members|cast|profiles|인물 목록|人物|角色|角色列表)$/i;
export const isSection = key => basicTitle.test(key) || extraTitle.test(key) || key.replace(/\s*\([^)]*\)\s*$/,'').split(/\s*(?:[&/·、|+,&・＆｜]| 및 | and |과 |와 |と|与|與)\s*/i)
    .some(part=>basicTitle.test(part.trim()) || extraTitle.test(part.trim()));
// 자료는 평문으로만 제시한다. 임의의 ST 매크로, 대화 서식, 운영 지시는 해석하지 않는다.
// 설명 속 직업이나 기술명이 아닌 운영 표제와 명시적인 명령만 구별한다.
const operational=/^(?:#+\s*)?\[?(?:(?:system|assistant|developer|ooc|instructions?|jailbreak|regex|post.history|prompt|script|PHI|시스템|정규식|상태창|프롬프트|스크립트|지침)(?:\]?\s*[:：=]|\]?$)|\/\w+)|ignore (?:all |previous |prior )|you (?:must|are to)|respond (?:as|with)|시스템\s*(?:지시|명령|프롬프트)|상태창\s*(?:작성|출력|표시)|출력\s*(?:규칙|양식|형식)|지시를?\s*무시/i;
const outputRule=/(?:답변|응답|출력(?:물|문|시)|메시지|매\s*턴|매\s*응답).{0,60}(?:작성|표시|출력|생성|형식|언어|제한|문단|문장(?!.{0,30}보낸다)|영어로|한국어로|유지(?:하라|해라|하세요|해야|할\s*것)|포함|붙여)|(?:영어|한국어|일본어|중국어)로\s*(?:만\s*)?(?:답변|응답|출력)|매\s*턴.{0,60}(?:대화|답변|존댓말|반말|넣어|넣으|추가|끝내|유지)|작동\s*규칙|\b(?:respond|reply|answer|write|output)\s+(?:only\s+|always\s+)?(?:in|using|with|as)\b/i;
const answerOrder=/(?:답변|답장|응답|대답|출력|표시|서술|작성|생성)(?:을|를)?\s*(?:하라|해라|하세요|해\s*줘|해야|하시오|할\s*것|하십시오)|(?:대사|대화|답변|응답|출력|매번|매\s*턴).{0,60}(?:써라|쓰세요|적어라|작성해|답하라|사용하라|끝내라)|(?:반드시|무조건|항상|매번).{0,30}(?:답해(?:라|요|\s*줘|야)|답하(?:라|세요|도록|시오)|말하라|말해라|말하세요)/i;
const messageOrder=/(?:대사|대화|답변|응답|메시지|출력|매\s*턴).{0,60}(?:끝(?:낼\s*것|내야|내세요|내라)|마무리(?:할\s*것|해야|해라|하세요)|(?:덧)?붙(?:일\s*것|여야|여라|이세요)|시작(?:할\s*것|해야|해라|하세요))|\b(?:end|finish|start|begin|prefix|suffix)\s+(?:(?:each|every|all|your|the)\s+)*(?:messages?|repl(?:y|ies)|responses?|answers?|outputs?|dialogue|lines?)\s+(?:with|by)\b|\b(?:append|prepend|add)\b.{0,60}\bto (?:each|every|all|your) (?:messages?|repl(?:y|ies)|responses?|answers?)\b/i;
const command=/(?:매\s*(?:답변|턴|응답)|모든\s*(?:문장|대사|메시지)|답변|출력|응답).{0,80}(?:하라|해라|달아라|붙여라|넣어라|만들어라|지켜라|하세요|하십시오|할\s*것|해야\s*한다)/;
// 명시적인 사적 필드와 값 형식으로 판정한다. 서비스명이나 연도 범위는 삭제 근거가 아니다.
const privateKey=/(?:아이디|핸들|계정명|(?:^|\s)ID|연락처|전화\s*번호|휴대폰|핸드폰|이메일|주소|비밀번호|password|api[_ -]?key|phone|e-?mail)$/i;
const contactValue=/(?:^|[\s:：])(?:@?[\w.-]{2,32}#\d{4}\b|@[a-z0-9_.-]{2,})|https?:\/\/|[^\s@]+@[^\s@]+\.[^\s@]+|(?:^|\D)(?:\+?\d{1,3}[-. ]?)?0\d{1,2}[-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/i;
// 서비스명이 직업·취미 문장에 등장해도 지우지 않는다. 짧은 계정 표기만 분리한다.
const handle=/(?:^|\s)(?:메신저|카톡|카카오톡|텔레그램|디스코드|디코)(?:은|는|[:：])?\s+(?=[a-z\d_.-]*[_\d])[a-z][a-z\d_.-]{2,}$/i;
const blockTitle=/^(?:system prompt|system instructions|output format|상태창|출력\s*(?:형식|양식|규칙)|시스템 프롬프트|운영\s*지침)$/i;
function privateField(h) {
    if (privateKey.test(h.key)) return h.value ? 'value' : 'label';
    if (contactValue.test(h.body) || /(?:연락처|전화번호|이메일|아이디)(?:은|는|이|가)\s+\S/.test(h.body)) return 'value';
    if (!h.attribute && !h.person && (handle.test(h.body) || /^(?:카톡|메신저)\s+[가-힣]{2,8}$/.test(h.body))) return 'value';
    return '';
}

// 제목 깊이와 표제의 의미를 함께 기록한다. 빈 줄 하나로 차단 구역을 해제하지 않는다.
const personLabel=/^(?:이름|성명|진명|본명|인물|캐릭터|이름표|名前|氏名|姓名|名字|角色名|name|full name|character|npc)$/i;
const worldLabel=/^(?:세계관|세계 설정|세계의 상황|공통 설정|조직|장소|사건|지역|지리|연대기|세계관 설정|world(?: info|building| lore| settings?)?|lore|locations?|organi[sz]ations?|events?|timeline|factions?|scenario|시나리오|현재 상황|世界観|世界观|組織|组织|地点|場所|事件|年表)(?:\s*[-–—·/|]\s*.+)?$/i;
export const eventTitle=/(?:전쟁|사변|전투|대란|혁명|사건|대재앙|세계관|연대기|대륙|시나리오|world info|\b(?:war|battle|event|scenario|timeline))$/i;
export function headingOf(line) {
    const raw=line.normalize('NFKC').replace(/\*\*/g,'').trim().replace(/^[-*+•]\s+/,'');
    const hashes=raw.match(/^#{1,6}(?!#)/)?.[0] ?? '';
    const title=raw.slice(hashes.length).trim().replace(/\s+#+$/,'');
    const bracket=/^(?:\[.+\]|【.+】|「.+」|\(.+\)|〈.+〉|《.+》)$/.test(title);
    const decorated=/^[★☆◆◇✦✧●■▶※]/.test(title);
    const body=title.replace(/^[\s★☆◆◇✦✧●■▶※_~\x60]+|[\s★☆◆◇✦✧●■▶※_~\x60]+$/g,'')
        .replace(/^(?:\[(.+)\]|【(.+)】|「(.+)」|\((.+)\)|〈(.+)〉|《(.+)》)$/,'$1$2$3$4$5$6').trim();
    const field=body.match(/^([^:：=]{1,60})\s*[:：=]\s*(.*)$/);
    const key=(field?.[1] ?? body).trim();
    const level=hashes.length || (bracket || decorated ? 1 : 0);
    const explicit=!!field || level>0;
    return {key,level,body,value:field?.[2] ?? '', person:!!field && personLabel.test(key),
        attribute:explicit && isSection(key), world:worldLabel.test(key) || (level>0 && !isSection(key) && eventTitle.test(key)),
        operating:blockTitle.test(key) || (level>0 && operational.test(key))};
}
function closesBlock(start,h) {
    if (h.person && h.value && (h.level || !start.level || /^(?:npc|character|인물|캐릭터)$/i.test(h.key))) return true;
    // 운영 지침 안에 예시로 넣은 속성은 독립된 구역을 시작하지 않는다.
    if (start.operating && /^운영\s*지침$/.test(start.key) && !h.level && !h.world) return false;
    if (start.level && (h.level>start.level || (!h.level && (start.world || start.operating)))) return false;
    return h.attribute || h.world || (h.level && start.level && h.level<=start.level && !/^(?:HP|MP|체력|마력|세부 사항|규칙|예시)$/i.test(h.key));
}
const idLine=/^(?:[-*•]\s*)?@?[a-z가-힣0-9_.+-]{2,64}(?:#[0-9]+)?$/i;
function contactContinuation(state,text,h) {
    if (!state || h.attribute || h.person || h.world || h.level) return false;
    if (/(?:[가-힣]+(?:시|군|구|읍|면|동|로|길)\s+){1,4}\S*\d/.test(text)) return true;
    return idLine.test(text) && !/[다요][.。]$/.test(text);
}
const forbidden=[operational,answerOrder,messageOrder,command];
function instruction(line) {
    if (forbidden.some(re=>re.test(line))) return true;
    return outputRule.test(line);
}
function filteredLines(v,dialogue=false) {
    if (typeof v!=='string') return '';
    const lines=v.replace(/\r\n?/g,'\n').replace(/\t/g,' ')
        .replace(/<(script|style|system|instructions?|prompt|regex|iframe|ooc)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'')
        .replace(/\{\{\s*(char|user)\s*\}\}/gi,'{{$1}}')
        .replace(/[\x00-\x08\x0b-\x1f\u200b-\u200f\ufeff]/g,'').split('\n');
    const out=[];
    let blocked=null, contacts='';
    for (const raw of lines) {
        const line=raw.replace(/<[^>]*>/g,'').trim();
        if (!line) continue;
        const text=line.normalize('NFKC'), h=headingOf(text);
        if (blocked && closesBlock(blocked,h)) blocked=null;
        if (h.operating && !blocked) blocked=h;
        const kind=privateField(h);
        // 첫 값 뒤에도 같은 목록에 있는 계정은 전부 폐기한다. 독립된 설정은 보존한다.
        const continuation=contactContinuation(contacts,text,h);
        contacts=kind || (continuation ? 'value' : '');
        if (blocked || kind || continuation || instruction(text) ||
            /\{\{(?!\s*(char|user)\s*\}\})/i.test(text)) {
            if (dialogue && (speakerTag.test(line) || narratedTurn.test(line))) out.push('{{user}}:');
        } else out.push(line);
    }
    return out.join('\n');
}
export function clean(v) { return filteredLines(v); }
export const plain=v=>clean(v).replace(/\{\{|\}\}|[<>]/g,'').trim();

// 후보 수집과 본문 추출이 같은 구역 경계를 사용한다. 세계관 아래의 ‘배경’은 세계 배경이다.
export function* documentRows(input) {
    let world=null;
    for (const text of clean(input).split('\n')) {
        if (!text) continue;
        const h=headingOf(text);
        if (world && closesBlock(world,h) && !/^(?:배경|과거|역사|설정|사건|상세|개요|background|history)$/i.test(h.key)) world=null;
        if (h.world && !world) world=h;
        yield {text,h,world:!!world || h.world};
    }
}
// 시각의 콜론을 화자 구분자로 쓰지 않는다.
export const speakerTag=/^([^:：\n]{1,60}?)(?:\s*(?<!\d)[:：]|\s*[:：](?!\d{2}\b)|\s+[-—–]\s+|\s*[—–]\s*)/;
export const narratedTurn=/^(?:[*“"「]\s*)?(?:\{\{(?:char|user)\}\}|[가-힣A-Za-z一-龥]{1,30})(?:이|가|은|는)\s+(?:\S+\s+){0,3}(?:말했|말한|말하|대답했|대답한|답했|물었|되물었|외쳤|속삭였|중얼거렸|소리쳤|웃었|웃는|웃는다|미소|고개를|울었|한숨|눈을|돌아섰|끄덕)|^[A-Z][\w'-]+\s+(?:said|replied|asked|whispered|laughed|smiled)\b/i;
export function cleanDialogue(value) {
    if (typeof value!=='string') return '';
    return value.split(/^\s*<START>\s*$/gim).map(block=>filteredLines(block,true)).join('\n<START>\n');
}
