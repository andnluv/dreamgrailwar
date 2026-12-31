// 전쟁에 확정된 값만 읽는다. 원본 카드, 현재 페르소나, 갱신된 풀 및 GM 프롬프트를 참조하지 않는다.
import { STATS } from './persona.js';
import { alignText, className } from './roster.js';
import { zoneName, woundName } from './engine.js';
import { npcFaces } from './masters.js';
import { PORTRAITS } from './portraits.js';
import { safePicture } from './bot-source.js';

const rawKeys=['strength','endurance','agility','magic','luck'];
const ranges={person:'대인',army:'대군',fort:'대성',fortress:'대성',nation:'대국',world:'대계',other:'기타'};
const rank=v=>typeof v==='number' ? ['','E','D','C','B','A','EX'][v] : v;
const list=v=>Array.isArray(v)?v:[];
const text=v=>typeof v==='string' || typeof v==='number' ? String(v) : '';
const esc=v=>text(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const join=(...a)=>a.map(text).filter(Boolean).join(' · ');
const row=(label,v)=>text(v)?'<dt>'+esc(label)+'</dt><dd>'+esc(v)+'</dd>':'';
const roles={master:'마스터',servant:'서번트'};

function sheet(type,p,camp,own=false) {
    const s=p.story ?? {}, d=p.detail ?? {};
    const servant=type==='servant';
    const fields=[
        row(servant?'진명':'이름',p.ko ? join(p.ko,p.name) : p.name),
        servant && row('클래스',(p.cls || camp?.cls) && className(p.cls || camp.cls)),
        row('성별',p.gender==='male'?'남성':p.gender==='female'?'여성':p.gender),
        row('성향',list(p.align).some(Boolean) && alignText(p.align)),
        row('기질',join(...list(p.keywords)) || p.temperament),
    ];
    if (servant) {
        const stats=STATS.map(([k,l],i)=>{
            const value=rank(p.stats?.[k] ?? p.stats?.[rawKeys[i]] ?? d.stats?.[rawKeys[i]] ?? camp?.stats?.[k]);
            return value ? l+' '+value : '';
        });
        fields.push(row('능력치',join(...stats)));
        const nps=list(p.nps).length ? p.nps : [p.np ?? camp?.np];
        for (const [i,np] of nps.entries()) {
            fields.push(row('보구',join(np?.name,rank(np?.rank),ranges[np?.range] || np?.range)),
                row('효과',np?.effect || (!i && (s.npDesc || d.npDetail))),row('진명 해방 대사',np?.chant || (!i && s.chant)));
        }
        for (const skill of list(p.skills ?? d.skills)) fields.push(row('스킬',join(skill?.name ?? skill?.n ?? skill,skill?.rank,skill?.effect ?? skill?.d)));
        fields.push(row('클래스 스킬',join(...list(d.passives))),row('약점',join(...list(p.weaknesses ?? camp?.weaknessList))),
            row('전투 방식',s.style),row('소원',s.wish),row('생전의 과거',s.past));
        if (own) fields.push(row('진명의 단서',s.clue));
    } else {
        fields.push(row('마술 회로',p.circuits),row('특기',p.specialty),row('소원',p.wish),
            row('가문과 배경',s.family),row('마술 계통',s.magecraft),row('예장과 전투 방식',s.style),
            row('참전 이유·소속',join(s.reason,p.affiliation)),row('출전',p.warLabel));
    }
    fields.push(row('소환 촉매',s.relic));
    if (own) fields.push(row('외모',s.look),row('성격',s.nature),row('말투',s.speech));
    return '<dl>'+fields.filter(Boolean).join('')+'</dl>';
}
export function campDetails(st) {
    const role=st?.player?.role;
    if (!st?.war || !['master','servant'].includes(role) || !st.player.campId) return '';
    const camps=list(st.camps);
    const c=camps.find(x=>x?.id===st.player.campId);
    if (!c) return '';
    const m=c.master ?? {}, servant=role==='master', type=servant?'servant':'master';
    const bot=st.bot?.profile?.type===type ? st.bot : null;
    const entry=servant && c.servantNo!=null ? list(st.entries).find(e=>e?.no===c.servantNo) : null;
    const p=bot?.profile ?? (servant ? entry ?? {} : m);
    const id=servant ? 's-'+c.servantNo : 'm-'+(m.kind==='canon'?m.key:npcFaces(camps.map(x=>x?.master ?? {}))[camps.indexOf(c)]);
    const pic=bot ? safePicture(bot.picture) : PORTRAITS.includes(id) ? new URL('portraits/'+id+'.webp',import.meta.url).href : '';
    const status=join(st.war.ended?'전쟁 종료':'',c.contractKind==='irregular'?'이레귤러':'',
        bot && typeof bot.keep==='boolean' ? (bot.keep?'기존 관계 유지':'초면으로 시작'):'',
        m.alive===false?'마스터 사망':m.alive && woundName(m.wound)?'마스터 '+woundName(m.wound):'',
        c.alive===false?'서번트 소멸':c.alive && woundName(c.wound)?'서번트 '+woundName(c.wound):'',
        Number.isFinite(m.seals)?'영주 '+m.seals+'획':'',Number.isFinite(c.mana)?'마력 '+c.mana+' / 100':'',
        c.zone && zoneName(c.zone));
    const self=st.persona?.type===role ? sheet(role,st.persona,null,true) : '<small>이 전쟁에 저장된 페르소나가 없습니다.</small>';
    return `<details class="gw-camp"><summary>내 진영 상세 정보</summary>
        <p>${esc(status)}</p>
        <details open><summary>파트너 ${roles[type]}</summary>
        ${pic?'<img alt="파트너 초상화" loading="lazy" src="'+esc(pic)+'">':''}
        ${sheet(type,p,servant?c:null)}</details>
        <details><summary>내 전쟁용 페르소나 · ${roles[role]}</summary>${self}</details>
        <small>이 전쟁에 저장된 항목만 표시합니다.</small></details>`;
}
