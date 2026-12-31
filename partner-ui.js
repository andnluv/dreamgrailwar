// 전쟁 탭 안의 파트너 편집기. 이 창에서는 실리태번의 페르소나 저장 API를 호출하지 않는다.
import { mountLore } from './lore-picker.js';
import { listBots, readBot, linkedLore, personOptions, personSource, loreOptions, formKey, extract, appendSections as addSources, thumbnail, identityLabels, plain } from './bot-source.js';
import { normalizedPartner, conversionData, blankProfile, matches, convert, snapshotPartner, partnerPrompt } from './partner.js';
import { STATS, recommendedStats, MODES, modeHelp, modeName } from './persona.js';
import { partnerClasses } from './special.js';
import { ko, validateServantPersona } from './engine.js';
import { rosterNP } from './roster.js';
import { KEYWORDS } from './summon.js';

const esc = v => String(v ?? '').replace(/[&<>"]/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x]));
const btn = (act,label) => `<button type="button" class="menu_button" data-act="${act}">${label}</button>`;
const opts = (items,v) => items.map(x => {
    const [k,l] = Array.isArray(x) ? x : [x,x];
    return `<option value="${esc(k)}"${String(v)===String(k)?' selected':''}>${esc(l)}</option>`;
}).join('');
const field = (key,label,v,list=null) => `<label>${label}${list ? `<select class="text_pole" data-b="${key}">${opts(list,v)}</select>` :
    `<input type="text" class="text_pole" data-b="${key}" value="${esc(v)}">`}</label>`;
const area = (k,label,v) => `<label>${label}<textarea rows="2" class="text_pole" data-b="${k}">${esc(v)}</textarea></label>`;
const img = src => src ? `<img alt="" loading="lazy" src="${esc(src)}">` : '<i aria-hidden="true">◇</i>';
const ranks = ['E','D','C','B','A','EX'];
const story = type => type === 'master' ?
    { relic:'소환 촉매', family:'가문·출신', magecraft:'마술 계통', style:'예장과 전투 방식', reason:'소속과 참전 이유' } :
    { relic:'소환 촉매', npDesc:'보구 효과', chant:'진명 해방 대사', style:'전투 방식', wish:'성배에 거는 소원' };

export function partnerEditor({ctx, settings, servants, chatKey, refresh, isActiveCard, savedPersona}) {
    const el = document.getElementById('gw_bot');
    const method = document.getElementById('gw_method'), other = document.getElementById('gw_bot_method');
    const q = s => el.querySelector(s), all = s => [...el.querySelectorAll(s)];
    const val = k => q('[data-b="'+k+'"]')?.value.trim() ?? '';
    const role = () => settings().playerRole;
    const playerName = () => savedPersona(role())?.name || ctx().name1 || '플레이어';
    const type = () => role() === 'master' ? 'servant' : 'master';
    const active = () => role() === 'master' ? method.value === 'bot' : role() === 'servant' && other.value === 'bot';
    const signature = () => [chatKey(ctx()),role(),savedPersona(role())?.name,ctx().name1].join('|');
    let pendingLines=[], allowed='', candidates=[], aliases=[], review=[], supplements=[], savedContext;
    let stamp='', generation=0, source, draft, saved, undo, listing=[], lore=[], people=[], who='', note='', editing=false;
    const alert = message => { const n=q('[role=status]'); if(n) n.textContent=message; };
    const valid = id => id === generation && signature() === stamp && active();
    function clear() {
        generation++; pendingLines=[]; candidates=[]; aliases=[]; review=[]; supplements=[]; savedContext=source=draft=saved=undo=null; listing=[]; lore=[]; people=[]; who=note=''; editing=false; el.replaceChildren();
    }
    function reset() {
        clear(); stamp=''; method.value=settings().method; other.value='normal';
    }
    function sync() {
        document.getElementById('gw_bot_method_row').hidden=role()!=='servant';
        if (stamp!==signature()) { clear(); stamp=signature(); }
        el.hidden=!active();
        if (el.hidden) { if (el.childElementCount) clear(); return; }
        const next=partnerClasses(settings()).join();
        if (next!==allowed && type()==='servant' && draft && (q('.gw-bot-preview') || (!editing && saved))) {
            draft=editing ? read() : structuredClone(savedContext.editor);
            draft.profile.cls='';
            draft.manual=draft.manual.filter(k=>k!=='cls');
            draft.assessment=null; draft.state='기본값';
            undo=null;
            note='전쟁 유형이 바뀌었습니다. 새 클래스와 능력치를 확인하고 다시 확정하세요.';
            saved=null; edit();
        }
        allowed=next;
        if (!el.childElementCount) browse();
    }
    function selected() {
        if (!active()) return null;
        if (!saved || editing || stamp!==signature()) throw Error('기존 봇 설정을 검토한 뒤 파트너 확정을 눌러 주세요.');
        return structuredClone(saved);
    }
    function browse() {
        generation++; editing=true;
        el.innerHTML=`<div class="gw-bot-stack"><b>파트너로 불러올 캐릭터</b>
            <input type="search" data-b="search" class="text_pole" placeholder="이름 검색" aria-label="캐릭터 이름 검색">
            <div class="gw-bot-list"></div><small role="status"></small>
            <div class="gw-p-line">${saved ? btn('cancel','변경 취소') : ''}${btn('clear','선택 해제')}</div></div>`;
        search();
    }
    function search() {
        listing = listBots(ctx(), val('search'));
        q('.gw-bot-list').innerHTML=listing.map((x,i) => `<button type="button" data-choose="${i}" class="gw-bot-id">${img(x.thumbnail)}<span>${esc(x.name)}<small>${esc(x.avatar)}</small></span></button>`).join('') || '<small>조건에 맞는 캐릭터가 없습니다.</small>';
        alert(listing.length+'명 · 이름이 같으면 그림과 파일명으로 구분하세요.');
    }
    async function choose(x) {
        if (!isActiveCard()) return alert('꿈의 성배전쟁 채팅에서 선택해 주세요.');
        const id=++generation;
        alert('카드를 읽고 있습니다.');
        try {
            const [s,picture]=await Promise.all([readBot(ctx(),x.avatar),thumbnail(x.thumbnail)]);
            if (!valid(id)) return;
            source=s; candidates=personOptions(s); lore=[]; undo=null;
            who=candidates[0]?.name || s.name;
            draft={ picture, keep:false, relation:'', identity:{}, same:[], profile:blankProfile(type(),who,'') };
            if (candidates.length>1) return pickPerson();
            loadFields(candidates[0]);
        } catch { if (valid(id)) alert('카드를 읽지 못했습니다. 목록에서 다시 선택해 주세요.'); }
    }
    function pickPerson(back=false) {
        generation++;
        candidates=personOptions(source);
        el.innerHTML=`<div class="gw-bot-stack"><b>파트너로 참여할 한 사람을 선택하세요</b>
            <small>같은 이름도 출처와 내용을 확인하세요. 새로 작성하면 현재 편집 중인 설정이 바뀝니다.</small>
            ${source.book || source.embedded.length ? btn('find','연결 로어북에서도 인물 찾기') : ''}
            <small role="status"></small>
            ${field('filter','이름·별칭 검색','')}${field('person','인물과 출처','',[])}
            <small class="gw-person-evidence"></small>
            ${field('custom','목록에 없으면 이름 직접 입력','')}
            <div class="gw-p-line">${btn('person','이 인물로 작성')}${back ? btn('back','편집으로 돌아가기') : ''}${btn('browse','다시 선택')}</div></div>`;
        showPeople();
    }
    function showPeople() {
        const query=formKey(val('filter'));
        const list=candidates.flatMap((p,i)=>[p.name,...p.aliases].some(n=>formKey(n).includes(query))
            ? [[String(i),p.name+' · '+p.origin+' #'+(i+1)]] : []);
        q('[data-b=person]').innerHTML=opts(list,val('person'));
        alert(list.length+'명 · 이 목록은 모델로 전송되지 않습니다.');
        evidence();
    }
    function evidence() {
        const p=candidates[val('person')];
        q('.gw-person-evidence').textContent=p ? [
            p.aliases.length ? '다른 표기 · '+p.aliases.join(', ') : '',
            p.rows.join('\n').slice(0,220) || '이름만 확인했습니다. 특징은 직접 작성해 주세요.'
        ].filter(Boolean).join('\n') : '일치하는 후보가 없습니다. 직접 이름을 입력할 수 있습니다.';
    }
    async function scan() {
        const id=++generation;
        alert('선택한 카드의 연결 로어북을 확인하고 있습니다.');
        try {
            const missing=[], books=await linkedLore(ctx(),source,missing);
            if (!valid(id)) return;
            candidates=personOptions(source,books);
            showPeople();
            if (missing.length) alert('후보 '+candidates.length+'명 · 읽지 못한 연결 로어북 '+missing.length+'개');
        } catch { if(valid(id)) alert('연결 로어북을 읽지 못했습니다. 카드에서 선택하거나 직접 작성하세요.'); }
    }
    function loadFields(person,custom=false) {
        const user=playerName();
        review=[];
        aliases=person?.aliases ?? [];
        const selected=person ? personSource(source,candidates,person) : {...source,custom};
        supplements=selected.supplements ?? [];
        people=candidates.map(p=>p.name);
        const {relation,...core}=extract(selected,who,user,[],people,review);
        draft={ picture:draft.picture, state:'기본값', manual:[], used:person?.id ? [person.id] : [], identity:core, relation, approvedLines:[], keep:false, profile:blankProfile(type(),who,''), same:[] };
        undo=null; note=!person && who!==source.name ? '직접 입력한 인물입니다. 원본 특징을 확인해 작성하세요.' : ''; edit();
    }
    const header = p => `<div class="gw-bot-id">${img(draft.picture)}<span>${esc(p.name)}<small>${p.type==='master'?'계약 마스터':'계약 서번트 · '+(p.cls?ko(p.cls):'자동 판정')} · ${draft.keep?'기존 관계 유지':'초면'}${draft.picture?'':' · 초상화 없음'}</small></span></div>`;
    function summary() {
        editing=false; generation++;
        el.innerHTML=`<div class="gw-bot-stack">${header(saved.profile)}<div class="gw-p-line">${btn('edit','설정 확인·수정')}${btn('browse','변경')}${btn('clear','해제')}</div><small>로스터를 생성하면 이 채팅의 전쟁에 저장됩니다.</small></div>`;
    }
    function edit() {
        generation++; editing=true;
        const p=draft.profile, m=p.type==='master', np=p.nps?.[0], classes=partnerClasses(settings());
        el.innerHTML=`<div class="gw-bot-stack">
          ${header(p)}
          <div class="gw-p-line">${btn('browse','다른 봇') + btn('pick','인물 구분') + btn('clear','해제')}</div>
          <b>원본 설정 검토</b>
          ${aliases.length ? '<small>다른 이름 · '+esc(aliases.join(', '))+'</small>' : ''}
          <small>선택한 인물만 남기세요. 다른 인물, 첫 장면, 운영 지시와 초면에 어울리지 않는 호칭은 지워 주세요. 긴 자료는 아래 미리보기에서 분량을 확인하세요.</small>
          ${additionalFields()}
          ${review.length ? '<details><summary>자동 반영에서 제외한 문장 '+review.length+'개</summary><small>아래 목록 자체는 전송하거나 저장하지 않습니다. 인물·화자·배경을 확인해 필요한 문장만 옮기세요. 다른 인물의 설명으로 감지되면 옮긴 문장도 따로 체크해야 합니다.</small><small>'+esc(review.join('\n'))+'</small></details>' : ''}
          ${field('name',m?'이름':'진명',p.name)}
          ${field('keep','플레이어와의 관계',draft.keep?'yes':'no',[['no','초면으로 시작'],['yes','기존 관계 유지']])}
          <details class="gw-bot-prior" hidden><summary>초면에서 분리한 기존 인연</summary><small>아래 문장은 초면으로 전송·저장하지 않습니다. 관계를 유지하려면 위에서 ‘기존 관계 유지’를 선택하세요.</small><pre></pre></details>
          <div class="gw-bot-subjects" hidden></div>
          <small class="gw-bot-filter" aria-live="polite"></small>
          <div class="gw-bot-rel" ${draft.keep?'':'hidden'}>${area('relation','기존 관계·호칭·거리감',draft.relation)}</div>
          <details open><summary>인물 설정 · 원본에서 추출</summary>
            ${Object.entries(identityLabels).map(([k,l]) => area('i_'+k,l,draft.identity[k])).join('')}
          </details>
          ${source.book || source.embedded.length ? `<details><summary>연결 로어북</summary><small>인물 설정과 배경 자료를 구분해 추가하세요. 체크만 한 항목은 전송하지 않습니다.</small>${btn('lore','항목 보기')}<div class="gw-bot-lore-list"></div></details>`:''}
          ${area('background','배경 참고 전용 · 세계관·조직·장소·사건',draft.background)}
          <b>성배전쟁 설정</b><div class="gw-conversion" aria-live="polite"></div>
          <small>직접 지정한 칸은 변환 후에도 유지됩니다. 재생성 시 이전 AI 결과와 기본값은 참고 자료에서 제외합니다. 수동 확정 시에는 화면의 값을 사용합니다.</small><small>직접 작성하거나 검토한 설정을 현재 연결된 모델에 보내 초안을 받습니다. 전송 전 아래에서 선택한 인물의 설정과 말투가 남았는지 확인하고 사적인 정보는 지워 주세요.</small>
          ${draft.adapted ? `<details class="gw-adapted" open><summary>Fate AU · GM에게 보낼 각색본</summary>
            <small>위 원본 자료는 재변환용으로만 남습니다. 아래 각색본을 검토하세요.</small>
            <label class="gw-au-review" ${draft.reviewAdaptation?'':'hidden'}><input type="checkbox" data-au-ok> 원본 또는 관계 변경 후 각색본을 확인했습니다. 새 자료는 재변환하거나 직접 반영하세요.</label>
            ${Object.entries(identityLabels).map(([k,l])=>area('au_'+k,l,draft.adapted.identity[k])).join('')}
            ${area('au_relation','기존 관계 유지 시 적용할 관계',draft.adapted.relation)}
            ${area('au_background','각색한 배경 참고',draft.adapted.background)}</details>` : ''}
          ${field('mode','AI 변환 방식',draft.mode || 'preserve',MODES)}<small>${modeHelp}</small>
          <details class="gw-bot-transfer"><summary>AI 변환에 보낼 설정 확인</summary><small>아래 인물 자료와 전쟁용 작성 지침을 보냅니다. 그림과 후보 목록은 포함하지 않습니다.</small><dl></dl><details><summary>전송 자료 원문</summary><pre></pre></details></details>
          <div class="gw-p-line">${btn('ai',undo?'AI 재생성':'AI 자동 변환')}${undo?btn('undo','변환 전 복원'):''}</div>
          <small role="status">${esc(note)}</small>
          <div class="gw-bot-grid">${field('gender','성별',p.gender)}${field('order','성향',p.align[0],[['Lawful','질서'],['Neutral','중립'],['Chaotic','혼돈']])}${field('moral','가치관',p.align[1],[['Good','선'],['Balanced','중립'],['Evil','악']])}</div>
          <div>기질 · 최대 3개</div><div class="gw-p-keys">${KEYWORDS.map(k => `<label><input type="checkbox" data-key value="${k}" ${p.keywords.includes(k)?'checked':''}>${k}</label>`).join('')}</div>
          ${m ? field('circuits','마술 회로',p.circuits,ranks)+field('specialty','특기',p.specialty)+area('wish','성배에 거는 소원',p.wish) :
          `${field('cls','클래스',draft.manual?.includes('cls')?p.cls:'',[['','자동 판정'],...classes.map(k=>[k,ko(k)])])}
          <div class="gw-bot-grid">${STATS.map(([k,l])=>field(k,l,p.stats[k],[[0,"미작성"],...ranks.map((r,i)=>[i+1,r])])).join('')}</div>
          <div class="gw-p-line">${btn('stats','추천 능력치')}<small class="gw-bot-cost"></small></div>
          ${field('np','보구명',np.name)}
          <div class="gw-bot-grid">${field('rank','보구 랭크',np.rank,ranks)}${field('range','종류',np.range,[['person','대인'],['army','대군'],['fortress','대성'],['nation','대국'],['world','대계']])}</div>
          ${area('weak','약점 · 한 줄에 하나',p.weaknesses.join('\n'))}
          <details><summary>스킬 · 최대 3개</summary>${[0,1,2].map(i=>`<div class="gw-bot-grid">${field('sn'+i,'스킬 '+(i+1),p.skills[i]?.name)}${field('sr'+i,'등급',p.skills[i]?.rank || 'C',ranks)}</div>${area('se'+i,'효과',p.skills[i]?.effect)}`).join('')}</details>`}
          ${Object.entries(story(p.type)).map(([k,l])=>area('s_'+k,l,p.story?.[k])).join('')}
          <div class="gw-bot-dupes"></div>
          <label><input type="checkbox" data-b="alwaysFull" ${draft.alwaysFull?'checked':''}> 일반 진행에서도 상세 설정 전부 전달</label>
          <small>성격과 고유 능력, 말투와 판단 기준, 유지한 관계는 매번 전달합니다. 나머지 긴 항목도 전부 보내면 매 턴 입력 분량이 늘어납니다.</small>
          <details class="gw-bot-preview"><summary>GM에게 전달할 내용 미리보기</summary><small></small><pre></pre></details>
          <div class="gw-p-line">${btn('confirm','파트너 확정')}${saved ? btn('cancel','변경 취소'):''}</div><small class="gw-bot-error" aria-live="polite"></small></div>`;
        pendingLines=[];
        duplicates(); status(); cost(); preview(draft.approvedLines??[]);
    }
    function status() {
        const a=draft.assessment;
        const lines=[draft.state || '기본값'];
        if (a) {
            lines.push('적용 방식 · '+modeName(a.mode));
            if (a.changes) lines.push('주요 변경 · '+a.changes);
            if (a.circuits) lines.push('AI 회로 원안 · '+a.circuits+' · '+(a.statReason || '근거 미작성'));
        }
        if (a?.cls && a.stats) {
            lines.push('AI 판정 · '+ko(a.cls)+' — '+(a.classReason || '근거 미작성'));
            lines.push('AI 원안 · '+STATS.map(([k,l])=>l+' '+a.stats[k]).join(' · '));
            if (a.statReason) lines.push(a.statReason);
            lines.push('현재 적용 · '+STATS.map(([k,l])=>l+' '+(ranks[+val(k)-1] || '미작성')).join(' · '));
        }
        q('.gw-conversion').textContent=lines.join('\n');
        for (const node of all('[data-b]')) {
            const k=node.dataset.b;
            if (!/^(cls|order|moral|str|end|agi|mag|luk|rank|range|circuits)$/.test(k)) continue;
            const label=node.closest('label');
            const badge=label.querySelector('small') || label.appendChild(document.createElement('small'));
            badge.textContent=draft.manual.includes(k) ? '직접 지정' : draft.generated && (k!=='cls' || a?.cls) ? 'AI 변환값' : '기본값';
        }
    }
    function duplicates() {
        const options=matches([who,val('name'),...aliases],servants());
        q('.gw-bot-dupes').innerHTML=options.length ? '<b>이름이 같은 원작 후보</b><small>같은 인물로 체크한 경우에만 다른 진영에서 제외합니다.</small>'+
            options.map(([k,l])=>`<label><input type="checkbox" data-same value="${esc(k)}" ${draft.same.includes(k)?'checked':''}>${esc(l)}</label>`).join('') : '';
    }
    function read() {
        const p={ type:type(), name:val('name'), gender:val('gender'), align:[val('order'), val('moral')], keywords:all('[data-key]:checked').map(n=>n.value),
            story:Object.fromEntries(Object.keys(story(type())).map(k=>[k,val('s_'+k)])) };
        if (p.type==='master') Object.assign(p,{circuits:val('circuits'),specialty:val('specialty'),wish:val('wish')});
        else Object.assign(p,{cls:val('cls') || draft.assessment?.cls || '',stats:Object.fromEntries(STATS.map(([k])=>[k,+val(k)])),
            nps:[{name:val('np'),rank:val('rank'),range:val('range')}],
            skills:[0,1,2].map(i=>({name:val('sn'+i),rank:val('sr'+i),effect:val('se'+i)})),
            weaknesses:val('weak').split('\n').map(x=>x.trim()).filter(Boolean) });
        const adapted=draft.adapted && {identity:Object.fromEntries(Object.keys(identityLabels).map(k=>[k,val('au_'+k)])),
            relation:val('au_relation'),background:val('au_background')};
        return { profile:p, mode:val('mode'), adapted, reviewAdaptation:!!draft.reviewAdaptation && !q('[data-au-ok]')?.checked, manual:[...draft.manual], generated:draft.generated, generatedWeaknesses:draft.generatedWeaknesses, assessment:draft.assessment, state:draft.state,
            used:[...draft.used], background:val('background'), playerName:playerName(), aliases, alwaysFull:q('[data-b="alwaysFull"]').checked,
            approvedLines:all('[data-subject]:checked').map(n=>pendingLines[n.dataset.subject]),
            identity:Object.fromEntries(Object.keys(identityLabels).map(k=>[k,val('i_'+k)])),
            picture:draft.picture, keep:val('keep')==='yes', relation:val('relation'), same:all('[data-same]:checked').map(n=>n.value) };
    }
    function cost() {
        if (!q('.gw-bot-cost')) return;
        const profile=read().profile;
        if (!profile.cls || Object.values(profile.stats).includes(0)) {
            q('.gw-bot-cost').textContent='클래스 또는 능력치 미작성';
            return;
        }
        const v=validateServantPersona(profile);
        q('.gw-bot-cost').textContent='능력치 점수 '+v.total+' / '+v.budget;
    }
    function renderTransfer(box,data) {
        const {source,relationship,reference:p}=data;
        const row=(label,value)=>value ? '<dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd>' : '';
        const core=Object.entries(identityLabels).map(([k,l])=>row(l,source[k])).join('');
        const manual=Object.entries(p).filter(([k])=>!['type','name'].includes(k));
        box.querySelector('dl').innerHTML=row('변환 방식',modeName(data.mode))+row(p.type==='master'?'마스터':'서번트',p.name)+core+
            row('기존 관계',relationship)+row('배경 참고 전용',data.background)+
            (p.type==='servant' ? row('클래스',p.cls?ko(p.cls):'자동 판정')+row('지정 보구',p.nps?.[0]?.name || '미작성') : '')+
            row('직접 지정한 값',manual.length ? JSON.stringify(Object.fromEntries(manual)) : '없음');
        box.querySelector('pre').textContent=JSON.stringify(data,null,2);
    }
    function preview(restored) {
        const box=q('.gw-bot-preview'), transfer=q('.gw-bot-transfer');
        if (!box || !transfer) return;
        const current=read(), pending=new Set(), excluded=new Set();
        if (restored) current.approvedLines=restored;
        const d=normalizedPartner(current,{pending,excluded});
        if (current.adapted) normalizedPartner({...current,adapted:null},{pending,excluded});
        if (!current.keep && current.relation) {
            for (const line of plain(current.relation).split('\n')) if (line) excluded.add(line);
        }
        const prior=q('.gw-bot-prior');
        prior.hidden=current.keep || !excluded.size;
        prior.querySelector('pre').textContent=[...excluded].join('\n');
        // 체크한 문장이 바뀌거나 사라지면 해당 승인도 폐기한다.
        const rows=[...pending], panel=q('.gw-bot-subjects');
        if (rows.length!==pendingLines.length || rows.some((line,i)=>line!==pendingLines[i])) {
            pendingLines=rows;
            panel.hidden=!rows.length;
            panel.innerHTML=rows.length ? '<b>다른 인물의 설명인지 확인해 주세요</b><small>인물 설정 또는 별도 배경 자료로 확인한 문장만 체크하세요. 체크하지 않은 문장은 전송·저장하지 않습니다.</small>'+
                rows.map((line,i)=>`<label><input type="checkbox" data-subject="${i}" ${current.approvedLines.includes(line)?'checked':''}>${esc(line)}</label>`).join('') : '';
        }
        const applied=current.adapted ?? current;
        const shown={...current.profile};
        if (shown.skills) shown.skills=shown.skills.filter(s=>s.name || s.effect);
        const hidden=Object.keys(identityLabels).some(k=>applied.identity[k] !== (d.identity[k] || '')) ||
            JSON.stringify(shown)!==JSON.stringify(d.profile) || (current.keep && applied.relation!==d.relation);
        q('.gw-bot-filter').textContent=hidden ? (current.keep ? '' : '초면에서는 기존 인연을 제외하고 상대에 따른 말투와 행동은 유지합니다. ')+
            '정제 후 전송·저장할 내용은 아래 미리보기에서 확인하세요.' : '';
        if (transfer.open) renderTransfer(transfer,conversionData(current));
        if (!box.open) return;
        if (d.profile.stats) {
            for (const [k,v] of Object.entries(d.profile.stats)) if (!v) d.profile.stats[k]='미작성';
        }
        const skipped=[], full=partnerPrompt(d,true,true), brief=partnerPrompt(d,false,true,skipped);
        box.querySelector('small').textContent='불러온 자료 '+source.fields.join('').length+'자 · 소환·대화·결말 '+full.length+'자 · 일반 '+brief.length+'자';
        const row=d.profile.type==='servant' ? '[로스터] '+(d.profile.cls?ko(d.profile.cls):'자동 판정')+' / '+(d.profile.nps[0].name?rosterNP(d.profile.nps[0]):'보구 미작성')+'\n\n' : '';
        box.querySelector('pre').textContent=row+(brief===full ? full : '[일반 진행]\n'+brief+'\n\n[일반 진행에서 줄이거나 생략한 원문]\n'+skipped.join('\n\n')+'\n\n[소환·대화·결말]\n'+full);
    }
    async function runAI() {
        const before=read(), id=++generation;
        if (!before.profile.name || !Object.values(before.identity).some(Boolean)) return alert('대상 이름과 인물 자료를 확인해 주세요.');
        const controls=all('input,textarea,select,button').filter(n=>!n.disabled && !['clear','browse'].includes(n.dataset.act));
        controls.forEach(n=>n.disabled=true);
        alert('검토한 자료를 바탕으로 작성 중입니다.');
        try {
            const {next,notes}=await convert(before,settings(),ctx(),{progress:alert,current:()=>valid(id)});
            if (!valid(id)) { if (id===generation) alert('대상이 바뀌어 변환을 취소했습니다.'); return; }
            undo=before; draft=next; note=['초안을 검토한 뒤 확정하세요.',...notes].join(' · ');
            try { edit(); }
            catch {
                draft=before; undo=null; draft.state='변환 실패 · 이전 입력 유지';
                note='화면에 반영하지 못해 변경 전 입력으로 복원했습니다.'; edit(); return;
            }
            q('[role=status]').scrollIntoView({block:'center'});
        } catch (error) {
            if (valid(id)) { draft.state='변환 실패 · 이전 입력 유지'; status(); alert(error.message); }
            else if (id===generation) alert('대상이 바뀌어 변환을 취소했습니다.');
        }
        finally { controls.forEach(n=>n.disabled=false); }
    }
    function additionalFields() {
        if (!supplements.length) return '';
        return `<details class="gw-bot-extra"><summary>보충할 카드 설정 · ${supplements.length}개</summary>
          <small>선택한 인물에게 해당하는 내용만 확인해 추가하세요. 체크하지 않은 내용은 모델로 보내거나 저장하지 않습니다.</small>
          <div class="gw-bot-lore">${supplements.map((x,i)=>`<label><input type="checkbox" data-supplement="${i}">${esc(x.label)} · ${x.named?'같은 인물로 확인':'이 인물에 적용'}\n${esc(x.text)}</label>`).join('')}</div>
          ${btn('supplement','확인한 설정 추가')}</details>`;
    }
    function appendSections(items) {
        const before=read();
        const count=addSources(before,items,people,review);
        draft=before;
        if (count) {
            before.state=before.adapted?'원본 자료 추가 · 각색본 확인 필요':'자료 추가 · 변환 전 확인';
            undo=null;
        }
        note=count+'개 추가 · 이미 반영됐거나 적용할 문장이 없는 항목 '+(items.length-count)+'개. 내용과 제외한 문장을 확인하세요.';
        edit();
    }
    async function showLore() {
        const id=++generation, box=q('.gw-bot-lore-list');
        box.textContent='읽는 중입니다.';
        try {
            const missing=[], rows=await linkedLore(ctx(),source,missing);
            if (!valid(id)) return;
            lore=loreOptions(rows,val('name'),aliases);
            if (lore.length) mountLore(box,lore,draft.used,val('name'),esc,appendSections);
            else box.textContent='추가할 항목이 없습니다.';
            if (missing.length) box.prepend('읽지 못한 연결 로어북 '+missing.length+'개 · ');
        } catch { if (valid(id)) box.textContent='연결 로어북을 읽지 못했습니다.'; }
    }
    el.addEventListener('error',e=>{ if(e.target.tagName==='IMG') e.target.replaceWith(Object.assign(document.createElement('i'),{textContent:'◇'})); },true);
    el.addEventListener('toggle',e=>{ if(e.target.matches('.gw-bot-preview,.gw-bot-transfer')) preview(); },true);
    el.addEventListener('input',e=>{
        if (e.target.closest('.gw-bot-lore-list')) return;
        if (e.target.dataset.b==='filter') return showPeople();
        if (e.target.dataset.b==='person') return evidence();
        if (e.target.dataset.b==='search') { generation++; return search(); }
        if (!q('.gw-bot-preview')) return;
        let k=e.target.hasAttribute('data-key')?'keywords':e.target.dataset.b;
        if (draft.adapted && (/^(i_|name$|keep$|relation$|background$)/.test(k) || e.target.hasAttribute('data-subject'))) {
            draft.reviewAdaptation=true;
            q('.gw-au-review').hidden=false;
            q('[data-au-ok]').checked=false;
        }
        if (k==='mode') { preview(); return; }
        if (k) {
            draft.state='직접 수정';
            if (!draft.manual.includes(k)) draft.manual.push(k);
            if (k==='cls') {
                if (draft.assessment) draft.assessment={...draft.assessment,cls:'',classReason:''};
                if (!val(k)) draft.manual=draft.manual.filter(x=>x!==k);
            }
            status();
        }
        if (e.target.dataset.b==='name') {
            generation++; q('.gw-bot-lore-list')?.replaceChildren();
            for (const n of all('[data-subject]')) n.checked=false;
            duplicates();
        }
        q('.gw-bot-rel').hidden=val('keep')!=='yes';
        const label=q('.gw-bot-id small');
        if (label) label.textContent=(type()==='master'?'계약 마스터':'계약 서번트 · '+(read().profile.cls ? ko(read().profile.cls) : '자동 판정'))+' · '+(val('keep')==='yes'?'기존 관계 유지':'초면')+(draft.picture?'':' · 초상화 없음');
        cost(); preview();
    });
    el.addEventListener('click',e=>{
        const target=e.target.closest('button');
        if (!target) return;
        if (stamp!==signature()) { reset(); refresh(); return; }
        if (target.dataset.choose!=null) return void choose(listing[target.dataset.choose]);
        switch (target.dataset.act) {
            case 'browse': browse(); break;
            case 'clear': reset(); refresh(); break;
            case 'cancel': draft=structuredClone(saved); ({source,who,people,aliases,review,supplements}=savedContext); review=[...review]; undo=null; summary(); break;
            case 'edit':
                // 전쟁 시작 전 다시 편집하면 초면에서 제외한 원문도 되돌릴 수 있다.
                draft=structuredClone(savedContext.editor);
                note=''; edit(); break;
            case 'pick': draft=read(); pickPerson(true); break;
            case 'back': edit(); break;
            case 'find': void scan(); break;
            case 'person': {
                const typed=plain(val('custom'));
                if (val('custom') && !typed) return alert('직접 입력한 이름을 확인하세요.');
                const matchesName=candidates.filter(p=>[p.name,...p.aliases].some(n=>formKey(n)===formKey(typed)));
                if (typed && matchesName.length>1) return alert('같은 이름이 여러 명입니다. 직접 입력을 비우고 위 목록에서 선택하세요.');
                const choice=typed ? matchesName[0] : candidates[val('person')];
                if (!choice && !typed) return alert('인물을 선택하거나 이름을 입력하세요.');
                who=choice?.name || typed; loadFields(choice,!!typed && !choice); break;
            }
            case 'stats':
                draft=read();
                if (!draft.profile.cls) return alert('추천 능력치를 넣으려면 먼저 클래스를 선택하세요.');
                draft.profile.stats=recommendedStats(draft.profile.cls);
                draft.manual=[...new Set([...draft.manual,...STATS.map(([k])=>k)])];
                draft.state='직접 수정 · 추천 능력치 적용'; edit(); break;
            case 'lore': void showLore(); break;
            case 'supplement': {
                const items=all('[data-supplement]:checked').map(n=>supplements[n.dataset.supplement]);
                if (items.length) appendSections(items);
                else alert('추가할 설정을 먼저 체크하세요.');
                break;
            }
            case 'ai': void runAI(); break;
            case 'undo': draft=undo; undo=null; note='변환 전 입력을 복원했습니다.'; edit(); break;
            case 'confirm':
                try {
                    const editor=read();
                    saved=snapshotPartner(editor,settings());
                    savedContext={source,who,people,aliases,supplements,editor,review:[...review]};
                    draft=structuredClone(saved); undo=null; summary(); el.scrollIntoView({block:'nearest'});
                } catch (err) { q('.gw-bot-error').textContent=err.message; }
                break;
        }
    });
    return {sync,reset,selected};
}
