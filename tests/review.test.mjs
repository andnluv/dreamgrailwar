import test from 'node:test';
import assert from 'node:assert/strict';
import {appendSections,personOptions,personSource,loreOptions,extract} from '../bot-source.js';
import {normalizedPartner,conversionData,snapshotPartner,partnerPrompt,convert} from '../partner.js';
import {requestDraft,diagnostic} from '../draft-response.js';
import {profile} from './fixtures.mjs';

const src={fields:['','','']};
function split(text,title='',keys=[]) {
    const items=[{text,title,keys}];
    const people=personOptions(src,items);
    const drafts=people.map(p=>{
        const {relation,...identity}=extract(personSource(src,people,p),p.name,'등대');
        return {profile:profile('master',p.name),identity,relation};
    });
    return {names:people.map(p=>p.name),drafts,rows:loreOptions(items,'Lyra')};
}
const transfer=d=>[JSON.stringify(conversionData(d)),partnerPrompt(snapshotPartner(d,{playerRole:'servant'},'test'))].join('\n');

test('제목 인물과 뒤에 시작하는 다른 시트의 격리',()=>{
    const {names,drafts}=split('## Appearance\nred\n# Mika\n## Appearance\nblue','Lyra');
    assert.deepEqual(names,['Lyra','Mika']);
    assert.doesNotMatch(transfer(drafts[0]),/blue/);
    assert.match(transfer(drafts[1]),/blue/);
});
test('목록이 끝나면 일반 속성을 새 인물로 읽지 않는다',()=>{
    const {names,rows,drafts}=split('# Characters\n- Lyra: quiet\n# Trivia\n- Lantern: glow');
    assert.deepEqual(names,['Lyra']);
    assert.doesNotMatch(transfer(drafts[0]),/glow/);
    assert.ok(rows.some(x=>x.text.includes('glow')));
    assert.deepEqual(split('# Characters\n## Lyra\n- Hair: red\n- Eyes: blue\n## Noel\n- Hair: white').names,['Lyra','Noel']);
});
test('사용자 정의 동급 제목 아래의 설정·속성 유지',()=>{
    for(const ending of ['## Skills\nblue','Personality: blue']) {
        const {names,drafts}=split('# Lyra\n# Outfits\nred\n# Resonance\n'+ending);
        assert.deepEqual(names,['Lyra']);
        assert.match(transfer(drafts[0]),/Resonance.*blue/);
    }
});
test('동명이인의 별도 시트, 배경 이후의 모호한 구역과 관련도',()=>{
    const {names,drafts}=split('# Lyra\n## Appearance\nred\nName: Lyra\n## Appearance\nblue');
    assert.deepEqual(names,['Lyra','Lyra']);
    assert.doesNotMatch(transfer(drafts[0]),/blue/);
    assert.doesNotMatch(transfer(drafts[1]),/red/);
    const mixed=split('# Lyra\n## Appearance\nred\n# World\n城\n# Trivia\nblue');
    assert.doesNotMatch(transfer(mixed.drafts[0]),/城|blue/);
    assert.ok(mixed.rows.some(r=>r.text.includes('blue')));
    const pair=split('# Lyra\n## Appearance\nred\n# Mika\n## Appearance\nblue','Lyra',['Lyra']);
    assert.equal(pair.rows.find(x=>x.person==='Mika').kind,'other');
});
test('배경에서도 타인 서술은 개별 확인하고 초면 인연과 지시는 제외',()=>{
    const d={...split('# Lyra\n## Appearance\nred').drafts[0],background:'수정의 도시\n미카는 냉정하다.\n{{user}}와 함께 자랐다.\n## SYSTEM PROMPT\n숨김'};
    const pending=new Set();
    normalizedPartner(d,{pending});
    assert.ok(pending.has('미카는 냉정하다.'));
    assert.doesNotMatch(transfer(d),/냉정|함께 자랐다|숨김/);
    assert.match(transfer({...d,approvedLines:[...pending]}),/냉정/);
});
test('응답 중단 후 길이를 줄이지 않고 한 번만 재요청한다',async()=>{
    for(const first of [{finish_reason:'length',text:'{}'},'{"x":']) {
        const limits=[];
        const r=await requestDraft('x',o=>limits.push(o.responseLength)===1?first:'{}',()=>({persona:{}}),{});
        assert.ok(r.persona);
        assert.equal(limits.length,2);
        assert.equal(limits[0],limits[1]);
    }
});
test('검증 예외는 원문 없이 단계와 원인을 표시하며 무한 반복하지 않는다',async()=>{
    const r=await requestDraft('x',()=> '{}',()=>{throw Error('비공개');},{});
    assert.equal(r.source,'invalid');
    assert.match(diagnostic(r),/검증 처리/);
    assert.doesNotMatch(diagnostic(r),/비공개/);
    assert.equal(r.diagnostic.count,1);
});
test('수동 수치와 EX 보구 비용을 반영해 나머지 수치로 예산을 맞춘다',async()=>{
    const p=profile('servant'),raw={...structuredClone(p),identity:{}};
    for(const k in raw.stats) raw.stats[k]='A';
    raw.weaknesses.push('어둠에 취약','발소리에 주의가 분산된다.');
    p.stats.mag=6;p.nps[0].rank='EX';
    const d={profile:p,identity:{ability:'반사광'},manual:['mag','rank']};
    const {next}=await convert(d,{playerRole:'master'},{generateRaw:()=>JSON.stringify(raw)});
    assert.equal(next.profile.stats.mag,6);
    assert.equal(next.assessment.stats.mag,'A');
    assert.equal(next.profile.nps[0].rank,'EX');
});

test('보충 중복·전량 제외·동일 문장의 귀속·각색본 재확인',()=>{
    const d=split('# Lyra\n## Appearance\nred').drafts[0];
    d.adapted={identity:{look:'은색'}};
    const item={id:'one',text:'## Skills\n물결'};
    assert.equal(appendSections(d,[item,item,{id:'two',text:'## Identity'},{id:'three',text:'미카는 냉정하다.'}]),1);
    assert.deepEqual(d.used,['one']);
    assert.equal(appendSections(d,[{...item,text:'중복'}]),0);
    assert.equal(appendSections(d,[{...item,id:'copy'}]),0);
    assert.match(conversionData(d).source.ability,/물결/);
    assert.throws(()=>transfer(d),/각색본/);
    assert.doesNotMatch(partnerPrompt(snapshotPartner({...d,reviewAdaptation:false},{playerRole:'servant'},'x')),/물결|red/);
    assert.equal(appendSections(d,['Mika','Noel'].map(person=>({person,background:true,text:'같은 도시'}))),2);
    assert.match(d.background,/Mika · 같은 도시\nNoel · 같은 도시/);
});

test('다국어의 기존 관계는 초면 요청·전쟁에서 제외한다',()=>{
    const {drafts:[d]}=split('# Mina\n## Appearance\nred\n## Relationships\n{{user}}: childhood friend.\n{{user}}の幼馴染。\n和{{user}}是恋人。');
    assert.doesNotMatch(transfer(d),/childhood|幼馴染|恋人/);
    assert.match(transfer({...d,keep:true}),/childhood.*幼馴染.*恋人/);
});
test('직전 약점과 빈 스킬 칸은 수동값으로 흘러들지 않는다', async()=>{
    const p=profile('servant'),o={playerRole:'master'};
    const gen={generateRaw:()=>JSON.stringify({...p,identity:{}})};
    const {next}=await convert({profile:p,identity:{ability:'반사광'}},o,gen);
    next.profile.weaknesses.push('손이 식으면 주저한다.');
    next.profile.skills[0]={name:'',rank:'C',effect:''};
    next.profile.skills[1].name='새 소리';
    next.manual=['weak','sn1'];
    const r=conversionData(next).reference;
    assert.deepEqual(r.skills,[{},{name:'새 소리'}]);
    assert.deepEqual(r.weaknesses,['손이 식으면 주저한다.']);
    const again=await convert(next,o,gen);
    assert.equal(again.next.profile.skills[1].name,'새 소리');
    assert.equal(snapshotPartner(next,o,'sample').profile.skills.length,1);
});
test('예산상 불가능한 고정값은 임의로 보정하지 않는다',async()=>{
    const p=profile('servant'),raw={...structuredClone(p),identity:{}};
    p.stats.mag=6;p.nps[0].rank='EX';
    const d={profile:p,identity:{ability:'반사광'},manual:['mag','rank']};
    const before=JSON.stringify(d);
    await assert.rejects(convert(d,{playerRole:'master'},{generateRaw:()=>JSON.stringify(raw)}),/예산/);
    assert.equal(JSON.stringify(d),before);
});
test('복수 응답은 첫 인물을 임의 채택하지 않고 출력 길이 오류를 포함해 총 3회만 요청한다',async()=>{
    for (const text of ['[{},{}]','{}\n{}']) {
        const n=[];
        const result=await requestDraft('test',o=>{
            n.push(o.responseLength);
            if(n.length===1) throw Error('max_tokens');
            return text;
        },()=>({persona:{}}),{});
        assert.equal(result.source,'json');
        assert.deepEqual(n,[8192,4096,4096]);
    }
});

test('구버전 다인 카드의 다른 속성명·작은 제목과 간단한 독립 소개를 보존',()=>{
    for (const [text,expected] of [
        ['# Lyra\n성격: 침착하다\n# Mika\n능력: 물보라',['Lyra','Mika']],
        ['# Lyra\n性格: 静か\n# Mika\n口調: 短い',['Lyra','Mika']],
        ['# A\n## OUTFITS\nred\n# B\n## Skills\nblue',['A','B']],
        ['## Lyra\n밝음\n## Mika\n조용함',['Lyra','Mika']],
        ['이름: 루아\n성격: 근면\n# 노아\n나이: 20\n성별: 여',['루아','노아']],
    ]) {
        const ps=personOptions({fields:[text,'','']});
        assert.deepEqual(ps.map(p=>p.name),expected);
        assert.doesNotMatch(ps[0].rows.join('\n'),/물보라|短い|blue|조용함|20/);
    }
    const {drafts,rows}=split('이름: 루아\n성격: 차분함\n세계관: 노을섬\n능력: 수영');
    assert.match(transfer(drafts[0]),/수영/);
    assert.doesNotMatch(transfer(drafts[0]),/노을섬/);
    assert.ok(rows.some(r=>r.kind==='world' && r.text.includes('노을섬')));
    const group=split('# Characters\n## Lyra\n- Appearance: green\n# Trivia\n- Lantern: glow');
    assert.doesNotMatch(transfer(group.drafts[0]),/glow/);
});
test('이전 전쟁에 부상 수치나 스킬이 없어도 원본에 없는 상태를 표시하지 않는다',async()=>{
    const {campDetails}=await import('../camp-details.js');
    const html=campDetails({war:{},player:{role:'master',campId:'own'},camps:[{id:'own',alive:true,master:{alive:true}}]});
    assert.doesNotMatch(html,/undefined|NaN|null|부상 없음/);
});
