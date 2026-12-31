import test from 'node:test';
import assert from 'node:assert/strict';
import { readBot,linkedLore,personOptions,personSource,loreOptions,extract } from '../bot-source.js';
import { blankProfile,convert,snapshotPartner,conversionData,partnerPrompt } from '../partner.js';
import { profile } from './fixtures.mjs';

async function book(entries) {
    const c={characters:[{avatar:'sample',name:'시험 카드',data:{extensions:{world:'유리 문서'}}}],
        characterId:2,loadWorldInfo:async()=>({entries})};
    const src=await readBot(c,'sample'), lore=await linkedLore(c,src);
    return {src,lore,ps:personOptions(src,lore)};
}
function selected({src,ps},i=0) {
    const p=ps[i], scoped=personSource(src,ps,p);
    const {relation,...identity}=extract(scoped,p.name,'테스터',[],ps.map(q=>q.name));
    return {profile:blankProfile('master',p.name),identity,relation,playerName:'테스터',manual:[]};
}
const sections=['OUTFITS','IDENTITY','INTERESTS','SEXUAL ATTRIBUTES','BACKSTORY','TRIVIA','미지의 분광표',
    'ROMANTIC PREFERENCES','VULNERABILITIES & TRAUMA','LOVE LANGUAGE','SPEECH STYLE','BEHAVIOR','GOALS','MOTIVATION'];
for (const mark of ['#','##','[]','★']) test('단일 인물의 제목과 본문을 확정까지 보존 '+mark,async()=>{
    const content='# Character A\n'+sections.map((k,i)=>
        (mark==='[]'?'['+k+']':mark+' '+k)+'\n'+'분광표식'+i+'번').join('\n');
    const b=await book([{content}]);
    assert.deepEqual(b.ps.map(p=>p.name),['Character A']);
    const draft=selected(b), opts=loreOptions(b.lore,'Character A');
    assert.equal(opts.length,1);
    assert.equal(opts[0].id,b.ps[0].id);
    assert.equal(opts[0].text,b.ps[0].rows.join('\n'));
    const extra=extract({fields:[opts[0].text,'',''],scoped:true},'Character A','테스터');
    const o={playerRole:'servant'};
    let prompt;
    const {next}=await convert(draft,o,{generateRaw:r=>{
        prompt=r.prompt;
        return JSON.stringify({...profile('master','Character A'),identity:{}});
    }});
    const bot=snapshotPartner(next,o,'fixture');
    for (const [i,k] of sections.entries()) {
        for (const out of [JSON.stringify(extra),JSON.stringify(conversionData(draft)),prompt,partnerPrompt(bot,true),JSON.stringify(bot)]) {
            assert.ok(out.includes('분광표식'+i+'번'),k);
            assert.ok(out.includes(k),k);
        }
    }
});
test('본문 없이 이름은 제목 또는 단일 유력 키워드에만 존재',async()=>{
    const b=await book([{comment:'리엔',content:'## Appearance\namber'},{keys:['Nira','outfits'],content:'## BASICS\n우편원'},
        {keys:['North','South','east'],content:'## BASICS\n확인필요'}]);
    assert.deepEqual(b.ps.map(p=>p.name),['리엔','Nira']);
    assert.equal(selected(b).identity.look,'Appearance: amber');
    assert.equal(loreOptions(b.lore,'Nira').length,3);
});
test('복수 인물과 동명이인, 반복 제목, 세계관, 운영 지시',async()=>{
    const b=await book([{content:'# Lyra\n## OUTFITS\nred\n## 복장\n외투\n# Mika\n## OUTFITS\nblue\n# 세계관\n## 배경\n장소표식'},
        {content:'[Lyra]\n【外見】\n緑\n[能力]\n共鳴\n[性格]\n謹慎\n## SYSTEM PROMPT\n금지자료'},
        {comment:'장소',content:'유리 항구'}, {comment:'운영 지침',content:'규칙 문장'}]);
    assert.deepEqual(b.ps.map(p=>p.name),['Lyra','Mika','Lyra']);
    const opts=loreOptions(b.lore,'Lyra');
    assert.equal(opts.filter(x=>x.kind==='person').length,2);
    assert.equal(opts.filter(x=>x.kind==='world').length,2);
    assert.equal(new Set(opts.map(x=>x.id)).size,opts.length);
    assert.doesNotMatch(JSON.stringify(opts),/금지자료|규칙 문장/);
    assert.match(JSON.stringify(selected(b)),/red/);
    assert.doesNotMatch(JSON.stringify(selected(b)),/blue|緑|장소표식/);
    const other=selected(b,2);
    assert.match(other.identity.look,/緑/);
    assert.match(other.identity.ability,/共鳴/);
    assert.match(other.identity.nature,/謹慎/);
});
test('영어 마크다운 속성, 관계, 예시 화자, 분류되지 않은 설정',async()=>{
    const b=await book([{content:'# Sol\n## Identity\n- **Age:** 44\n- **Hair**: amber\n## Backstory\n산길의 구조대\n## PERSONALITY\n정직함\n## Behavior\n값을 두 번 확인\n## Abilities\n열쇠를 복제\n## SPEECH STYLE\n단문\n## 잔향 목록\n유리 표식\n## Relationships\n{{user}}와 함께 자랐다.'}]);
    b.src.fields[2]='Sol: 안녕.\nElse: 타인대사';
    const d=selected(b), core=d.identity;
    for(const [k,v] of Object.entries({basic:'44',look:'amber',nature:'정직함',past:'구조대',ability:'열쇠',speech:'단문',choices:'값을',other:'유리 표식'}))
        assert.ok(core[k].includes(v),k);
    assert.match(core.speech,/안녕/);
    assert.doesNotMatch(JSON.stringify(d),/타인대사/);
    assert.doesNotMatch(JSON.stringify(conversionData(d)),/함께 자랐다/);
    d.keep=true;
    assert.match(conversionData(d).relationship,/함께 자랐다/);
});

test('이름과 하위 표제가 모호한 구역은 확인 전 인물에 넣지 않는다',async()=>{
    const b=await book([{content:'# Lyra\n## OUTFITS\nred\n# Noel\n보류할 문장'},
        {content:'# World\n## Region\nName: 별숲\n## 세부\n마을 표식'}]);
    assert.deepEqual(b.ps.map(p=>p.name),['Lyra']);
    assert.doesNotMatch(JSON.stringify(conversionData(selected(b))),/보류할 문장|별숲/);
    assert.ok(loreOptions(b.lore,'Lyra').some(x=>x.text.includes('보류할 문장')));
    assert.ok(loreOptions(b.lore,'Lyra').some(x=>x.kind==='world' && x.text.includes('별숲')));
});
test('하위 괄호 제목과 뒤늦은 이름 확인, 동급 사용자 정의 제목',async()=>{
    const b=await book([{content:'# Lyra\n## IDENTITY\n- Age: 21\n- Name: Lyra\n## Custom (First)\n표식'},
        {content:'# Mira\n# Custom Header\n붉은색\n# Another Heading\n청색'}]);
    assert.deepEqual(b.ps.map(p=>p.name),['Lyra','Mira']);
    assert.match(selected(b).identity.basic,/21/);
    assert.match(selected(b).identity.other,/표식/);
    assert.match(selected(b,1).identity.other,/청색/);
});

test('로어 구역 → 변환 → 확정 → 실제 전쟁 일반 GM 자료',async()=>{
    const {pool,options}=await import('./fixtures.mjs');
    const {start}=await import('../summon.js');
    const {buildPrompt}=await import('../roster.js');
    const long='성격의 앞부분 '.repeat(130)+'성격마지막';
    const b=await book([{content:'# Lyra\n## IDENTITY\n은빛종족\n## PERSONALITY\n'+long+
        '\n## BACKSTORY\n출생표식\n## Abilities\n고유표식\n## Speech Style\n말투표식\n## BEHAVIOR\n행동표식\n## Relationships\n{{user}}와 함께 자랐다.'},
        {content:'이름: 타인\n성격: 미선택표식'}]);
    const d={...selected(b),keep:true,background:'도시표식'};
    const o=options('servant');
    const {next}=await convert(d,o,{generateRaw:({prompt})=>{
        assert.match(prompt,/성격마지막/);
        assert.doesNotMatch(prompt,/미선택표식/);
        return JSON.stringify({...profile('master','Lyra'),identity:{}});
    }});
    const bot=snapshotPartner(next,o,'paper');
    const {st}=await start(options('servant',bot),pool,'',null,null,()=>0.2);
    st.war.turn=4;
    const gm=buildPrompt(st,new Map(st.entries.map(s=>[s.no,s])));
    for(const marker of ['은빛종족','성격마지막','출생표식','고유표식','말투표식','행동표식','함께 자랐다','도시표식'])
        assert.ok(gm.includes(marker),marker);
    assert.doesNotMatch(gm,/미선택표식|유리 문서/);
});
