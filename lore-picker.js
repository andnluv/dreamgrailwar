import { formKey, loreLabels } from './bot-source.js';

// 선택은 체크박스에만 보관한다. 검색과 분류는 항목을 숨기기만 한다.
export function mountLore(box, options, used, who, esc, append) {
    const labels=Object.entries(loreLabels);
    const rows=options.map((x,i)=>{
        const done=used.includes(x.id), world=x.kind==='world';
        const label=esc(x.label);
        return `<div class="gw-lore-item">
          <input type="checkbox" data-lore="${i}" aria-label="${label} 선택" ${done?'disabled checked':''}>
          <div><details><summary>${label}<small>${loreLabels[x.kind]}${done?' · 반영됨':''}</small></summary>
          ${x.keys.length?'<small>키워드 · '+esc(x.keys.join(' · '))+'</small>':''}<pre></pre></details>
          ${done?'':world?'<small>배경 참고 전용</small>':`<div class="gw-lore-use" hidden>
          <label><input type="checkbox" data-confirm> ${x.person?esc(x.person)+' 구역을 ':''}${esc(who)} 본인의 설정으로 확인</label>
          <label><input type="checkbox" data-background> 배경으로만 사용</label></div>`}
          </div></div>`;
    });
    box.innerHTML=`<div class="gw-bot-grid"><label>제목·키워드·본문 검색<input class="text_pole" type="search"></label>
        <label>분류<select class="text_pole"><option value="">전체 자료</option>${labels.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')}</select></label></div>
        <div class="gw-lore-scroll">${rows.join('')}</div>
        <div class="gw-p-line"><output aria-live="polite"></output><button type="button" class="menu_button" data-act="append">선택한 내용 추가</button></div>
        <small class="gw-lore-feedback" role="alert"></small>`;
    const items=[...box.querySelectorAll('.gw-lore-item')];
    const feedback=box.querySelector('small[role=alert]');
    const checks=items.map((el,i)=>{
        const details=el.querySelector('details');
        details.ontoggle=()=>{ if(details.open) details.querySelector('pre').textContent=options[i].text; };
        return el.querySelector('[data-lore]');
    });
    function refresh(e) {
        feedback.textContent='';
        const term=formKey(box.querySelector('input[type=search]').value), kind=box.querySelector('select').value;
        let count=0, shown=0;
        items.forEach((el,i)=>{
            const x=options[i], check=checks[i];
            el.hidden=!!((kind && x.kind!==kind) || !x.search.includes(term));
            if (!el.hidden) shown++;
            if (check.disabled) return;
            if (check.checked) count++;
            const use=el.querySelector('.gw-lore-use');
            if (!use) return;
            use.hidden=!check.checked;
            for (const n of use.querySelectorAll('input'))
                if (!check.checked || (use.contains(e?.target) && n!==e.target)) n.checked=false;
        });
        box.querySelector('output').textContent=shown+'개 표시 · '+count+'개 선택';
        box.querySelector('button').disabled=!count;
    }
    box.oninput=refresh;
    box.querySelector('button').onclick=()=>{
        const picked=[];
        for (const [i,check] of checks.entries()) {
            if (!check.checked || check.disabled) continue;
            const item=options[i], el=items[i];
            const background=item.kind==='world' || el.querySelector('[data-background]').checked;
            if (!background && !el.querySelector('[data-confirm]').checked) {
                feedback.textContent=item.label+' · 본인 설정인지 배경 자료인지 확인해 주세요.';
                return;
            }
            picked.push({...item,background});
        }
        if (picked.length) append(picked);
    };
    refresh();
}
