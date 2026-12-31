import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../summon.js';
import { handleSend,undoTurn } from '../loop.js';
import { campDetails } from '../camp-details.js';
import { buildPrompt } from '../roster.js';
import { pool,partner,options } from './fixtures.mjs';

for (const role of ['master','servant','supervisor']) {
    for (const kind of role==='supervisor'?['none']:role==='master'?['bot','normal']:['bot','npc','canon']) {
        test(role+' / '+kind+' · 전쟁 확정본, 복원, 종료',async()=>{
            const bot=kind==='bot'?partner(role==='master'?'servant':'master','은결'):null;
            const o=options(role,bot);
            if (kind==='canon') o.masterPolicy='random';
            const {st}=await start(o,pool,'',null,null,()=>0.01);
            const map=new Map(st.entries.map(e=>[e.no,e]));
            if(role==='supervisor') return assert.equal(campDetails(st),'');
            st.camps[1].master.name='상대비공개';
            st.entries.at(-1).name='비밀진명';
            st.resultPrompt='GM전용';
            if(st.bot) { st.bot.identity.past='GM전용'; st.bot.picture='javascript:evil'; }
            const saved=JSON.stringify(st), html=campDetails(st);
            assert.equal(JSON.stringify(st),saved);
            assert.equal(campDetails(JSON.parse(saved)),html);
            assert.match(html,/하얀 등불/);
            assert.doesNotMatch(html,/상대비공개|비밀진명|GM전용|javascript:|<input/);
            if(bot) {
                assert.match(html,/은결/);
                assert.match(html,/은음/);
                assert.match(html,/모래별 출신/);
                assert.match(html,/창을 열어라/);
                assert.match(buildPrompt(st,map),/책임감/);
            } else if(role==='master') {
                for (const part of ['유리방패','은색 파도','근력 D+','칠색편지','여명']) assert.ok(html.includes(part));
            } else {
                assert.equal(st.camps[0].master.kind,kind);
                assert.ok(html.includes(st.camps[0].master.name));
            }
            const turn=handleSend(st,String(st.pending.menu[0].id),map,()=>0.1);
            assert.ok(turn.res?.ok);
            assert.equal(campDetails(undoTurn(st,map)),html);
            st.war.ended={};
            assert.match(campDetails(st),/전쟁 종료/);
            st.camps[0].master.alive=false;
            assert.match(campDetails(st),/마스터 사망/);
        });
    }
}

test('상세가 없는 전쟁과 특수문자',()=>{
    const state={war:{},player:{role:'master',campId:'c1'},camps:[{id:'c1',servantNo:1}],
        entries:[{no:1,name:'<img src=x onerror="x">&',detail:null}]};
    assert.match(campDetails(state),/&lt;img/);
    assert.doesNotMatch(campDetails(state),/<img src=x|undefined|null|NaN/);
    delete state.entries;
    assert.doesNotThrow(()=>campDetails(state));
    assert.equal(campDetails(null),'');
});
