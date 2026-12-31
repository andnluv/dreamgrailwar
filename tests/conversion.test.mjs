import assert from 'node:assert/strict';
import test from 'node:test';
import { draftPersona,personaSource,putSummary } from '../persona.js';
import { conversionData,convert,blankProfile,snapshotPartner,partnerPrompt } from '../partner.js';
import { diagnostic } from '../draft-response.js';
import { profile } from './fixtures.mjs';
import { REGULAR,OUTSIDER } from '../pool.js';

const draft=(type='servant')=>({profile:blankProfile(type,'리엔','saber'),manual:[],
    identity:{basic:'오로라 종족',past:'서쪽 섬에서 태어나 항구 거주',ability:'달빛을 먹고 부활하면 저녁 기억을 잃는다.'}});
const answer=(type='servant',cls='caster')=>({...profile(type,'리엔',cls),identity:{},classReason:'달빛의 각색',statReason:'공급 구조'});
const opts={playerRole:'master'};
const run=(raw,o={})=>draftPersona('servant','수정창',async()=>JSON.stringify(raw),o);
test('첫 요청과 재생성에 추천값·AI 값·진단이 섞이지 않는다',async()=>{
    let d=draft();
    for (const cls of ['caster','lancer','caster']) {
        const {next}=await convert(d,opts,{generateRaw:({prompt})=>{
            for(const k of REGULAR) assert.ok(prompt.includes(k+' '));
            assert.deepEqual(conversionData(d).reference,{name:'리엔',type:'servant'});
            assert.match(prompt,/기능 중복/);
            assert.match(prompt,/무기 보유나 전투 경험은 필수/);
            assert.doesNotMatch(prompt,/달빛의 각색|새벽 유리창/);
            return JSON.stringify(answer('servant',cls));
        }});
        d=next;
        assert.equal(d.profile.cls,cls);
        assert.doesNotMatch(JSON.stringify(snapshotPartner(d,opts,'sample')),/달빛의 각색|statReason|manual/);
    }
});
test('지정 클래스와 수동 값 유지, 잘못된 클래스 거절, 원안과 예산 보정 구분',async()=>{
    const d=draft();
    d.manual=['cls','order','range','np'];
    d.profile.nps[0].name='수동명';
    await assert.rejects(convert(d,opts,{generateRaw:()=>JSON.stringify(answer())}),/cls/);
    const raw=answer('servant','saber');
    for(const key in raw.stats) raw.stats[key]='A';
    const {next}=await convert(d,opts,{generateRaw:()=>JSON.stringify(raw)});
    assert.equal(next.profile.cls,'saber');
    assert.equal(next.profile.nps[0].name,'수동명');
    assert.equal(next.profile.nps[0].range,'person');
    assert.equal(next.profile.align[0],'Neutral');
    assert.deepEqual(next.assessment.stats,raw.stats);
    assert.ok(Object.values(next.profile.stats).some(n=>n<5));
    const extra=await run(answer('servant','ruler'),{allowed:OUTSIDER});
    assert.equal(extra.persona.cls,'ruler');
});
test('운영 중인 페르소나의 이전 요약 제거와 다국어 보존',()=>{
    const first=putSummary('한국어 English 日本語 中文','구버전');
    const text=first+'\n[성배전쟁 설정]이전 이름[/성배전쟁 설정]\n새 설명';
    assert.equal(personaSource(text).replace(/\s+/g,' '),'한국어 English 日本語 中文 새 설명');
    assert.match(text,/구버전/);
    assert.equal(personaSource('[성배전쟁 설정]이전 이름[/성배전쟁 설정]'),'');
});
const cases=['황혼에만 재생하는 고위 유리 정령','전성기 능력을 유지한 은퇴자','신분을 숨긴 궁수','권능을 잃은 수행자','가문이 없는 인공 지성','유성 의회 지도자','평범한 재봉사','별의 축제 기록 日本語 中文 English '.repeat(160),'플레이어와 함께 자랐다.'];
for(const mode of ['preserve','au']) for(const type of ['master','servant']) test(type+' · '+mode+' 프롬프트와 각색본 격리',async()=>{
    for(const concept of cases) {
        const raw={...answer(type),changes:'출신 변경'};
        const d={...draft(type),mode,keep:true,relation:'플레이어와 함께 자랐다.',background:'은하의 원배경'};
        d.identity.nature=concept;
        if(mode==='au') {
            raw.identity=Object.fromEntries(Object.keys(d.identity).map(k=>[k,'각색한 '+k]));
            raw.relationship='플레이어와 함께 자랐다.';
            raw.background='각색 배경';
        }
        const generateRaw=({prompt})=>{
            assert.ok(prompt.includes(concept.trim()));
            assert.match(prompt,/은퇴.*상실.*봉인/);
            assert.match(prompt,mode==='au'?/Fate AU.*재구성/:/직업을 세습 가업/);
            if (type==='master') {
                assert.match(prompt,/EX 표기가 없어도/);
                assert.doesNotMatch(prompt,/EX only when/);
            }
            return JSON.stringify(raw);
        };
        const r=await draftPersona(type,concept,generateRaw,{mode});
        assert.equal(r.persona.name,'리엔');
        const o={playerRole:type==='master'?'servant':'master'};
        const {next}=await convert(d,o,{generateRaw});
        const b=snapshotPartner(next,o,'a');
        const gm=partnerPrompt(b);
        assert.match(gm,/함께 자랐다/);
        assert.match(gm,/배경 참고 전용/);
        assert.equal(gm.includes('오로라 종족'),mode==='preserve');
        assert.equal(gm.includes('은하의 원배경'),mode==='preserve');
        assert.equal(gm.includes('각색한 basic'),mode==='au');
        assert.doesNotMatch(gm,/출신 변경/);
        assert.match(JSON.stringify(conversionData(next)),/오로라 종족/);
    }
});
test('신규 창작 경로 분리',async()=>{
    let prompt;
    await draftPersona('master','종을 만드는 사람',o=>{prompt=o.prompt;return JSON.stringify(answer('master'))},{mode:'create'});
    assert.match(prompt,/신규 창작/);
    assert.doesNotMatch(prompt,/원본 유지형|세계관 각색형/);
});
test('대소문자와 동등한 코드, 앞뒤 설명 및 코드 블록, 누락된 선택 필드',async()=>{
    const a=answer();
    a.cls=' 캐스터 ';a.nps[0].range='Anti-Army';a.nps[0].rank='b';a.stats.mag='a';a.align=['lawful','선'];
    delete a.skills;
    const r=await draftPersona('servant','x',()=> '설명\n```json\n'+JSON.stringify(a)+'\n```\n끝');
    assert.equal(r.persona.cls,'caster');
    assert.equal(r.persona.nps[0].range,'army');
    assert.equal(r.persona.stats.mag,5);
    assert.equal(r.diagnostic.count,1);
});
for(const [code,value,count] of [
    ['auth',Error('401 secret'),1],['network',Error('Failed to fetch secret'),1],['stopped',Error('Cancelled by stop event'),1],
    ['timeout',Error('timeout'),1],['long',Error('context too long'),1],['rejected',Error('429'),1],
    ['truncated','{"name":"unfinished',1],['json','{bad}',2],['empty','',2],
    ['cls',JSON.stringify({...answer(),cls:'not-a-class'}),2],['missing',JSON.stringify({...answer(),stats:{}}),2],
    ['rank',JSON.stringify({...answer(),stats:{str:'S'}}),2],['invalid',JSON.stringify({...answer(),align:['A','B']}),2],
]) test('진단 · '+code,async()=>{
    const r=await draftPersona('servant','secret',()=>{if(value instanceof Error)throw value;return value});
    assert.equal(r.source,code);
    assert.equal(r.diagnostic.count,count);
    assert.doesNotMatch(diagnostic(r),/secret|unfinished/);
    assert.match(diagnostic(r),/요청/);
});
test('파트너 빈 응답 및 잘못된 필드의 재시도, 컨텍스트와 전환 취소',async()=>{
    for(const first of ['',JSON.stringify({...answer(),stats:{}})]) {
        const progress=[],prompts=[];
        const result=await convert(draft(),opts,{generateRaw:({prompt})=>{
            prompts.push(prompt);return prompts.length===1?first:JSON.stringify(answer());
        }},{progress:v=>progress.push(v)});
        assert.equal(result.next.profile.cls,'caster');
        assert.equal(prompts.length,2);
        assert.match(progress[1],/재시도/);
        if(first)assert.match(prompts[1],/stats.str/);
    }
    assert.equal((await run(answer(),{room:()=>100})).diagnostic.count,0);
    assert.equal((await run(answer(),{current:()=>false})).diagnostic.count,0);
});
