import { REGULAR } from '../pool.js';
import { recommendedStats } from '../persona.js';

export const pool=REGULAR.map((cls,i)=>({
    cls,no:10001+i,regular:true,rarity:3,tags:[],name:'유리탑 '+cls,gender:'female',
    align:['Neutral','Good'],stats:{strength:'D+',endurance:'B',agility:'A',magic:'C',luck:'E'},
    np:{name:'칠색편지',rank:'B',range:'army'},
    detail:{npDetail:'은색 파도',skills:[{n:'유리방패',d:'빛을 굴절한다.'}],passives:['여명']},
}));
export function profile(type,name='리엔',cls='caster') {
    const p={name,type,align:['Lawful','Good'],keywords:[],gender:'여성'};
    return type==='servant' ? {...p,cls,stats:recommendedStats(cls),
        nps:[{name:'새벽 유리창',rank:'B',range:'army'}],
        skills:[{name:'달빛 채집',rank:'C',effect:'빛을 모은다.'},{name:'은음',rank:'B',effect:'공명을 감지한다.'}],
        weaknesses:['종소리를 들으면 망설인다.'],story:{npDesc:'거리를 접는다.',chant:'창을 열어라.',wish:'빛의 복원',style:'유격전'}} :
        {...p,circuits:'EX',specialty:'달빛 보관',wish:'마지막 밤',story:{family:'모래별 출신',magecraft:'저장술',reason:'폐관한 극장',style:'천칭'}};
}
export const partner=(type,name)=>({v:1,id:'sample',profile:profile(type,name),identity:{nature:'책임감'},keep:false,relation:'',same:[]});
export function options(role,bot) {
    return {playerRole:role,method:bot?'bot':'none',bot,persona:profile(role,'하얀 등불'),mode:'random',
        masterPolicy:'npc-only',size:7,warType:'standard'};
}
