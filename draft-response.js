// AI 초안에만 적용한다. 전쟁 진행용 rawGen의 재시도와 판정에는 관여하지 않는다.
import { rawGen } from './decisions.js';

const failures={
    off:'사용할 수 있는 AI 연결이 없습니다.', auth:'API 인증 또는 접근 권한을 확인하세요.',
    network:'모델에 연결하지 못했습니다. 네트워크와 API 주소를 확인하세요.',
    rejected:'모델이 요청을 거절했습니다. 요청 제한과 연결 설정을 확인하세요.',
    timeout:'응답 시간이 초과되었습니다.', long:'컨텍스트가 부족합니다. 입력을 줄이거나 컨텍스트 설정을 확인하세요.',
    truncated:'출력이 끝나기 전에 끊겼습니다. 출력 한도와 입력 길이를 확인하세요.',
    empty:'빈 응답을 받았습니다.', json:'JSON을 읽을 수 없습니다.', missing:'필수 항목이 없습니다.',
    invalid:'데이터 검증에 실패했습니다.', rank:'허용되지 않은 등급입니다.', cls:'허용되지 않은 클래스입니다.',
    stopped:'사용자가 요청을 중지했습니다.', changed:'변환 대상이 바뀌어 요청을 취소했습니다.',
    length:'모델이 요청한 출력 길이를 지원하지 않습니다.', request:'모델 요청 중 오류가 발생했습니다.',
    apply:'화면에 변환 결과를 적용할 수 없습니다.',
};
export function modelName(c) {
    let name;
    try { name=c.mainApi==='openai' ? c.getChatCompletionModel?.() : c.model; } catch { /* 제공하지 않는 연결 */ }
    return typeof name==='string' && /^[\p{L}\p{N}_.:/+ -]{1,96}$/u.test(name) && !/https?:|sk-|key|token/i.test(name) ?
        name : '모델명 미확인';
}
export function diagnostic(r) {
    const d=r.diagnostic;
    const why=failures[r.source];
    return [why,r.field,d && [d.model,d.stage,'요청 '+d.count+'회',d.count>1?'재시도 '+(d.count-1)+'회':'',
        d.limit?'출력 요청 '+d.limit+'토큰':''].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
}
function requestError(err) {
    const msg=[err?.name,err?.status,err?.message ?? err].join(' ');
    if (/abort|cancel|stopped|중지/i.test(msg)) return 'stopped';
    if (/timeout|timed out|시간 초과/i.test(msg)) return 'timeout';
    if (/401|403|api.?key|authenticat|unauthorized|forbidden/i.test(msg)) return 'auth';
    if (/context|input too long|prompt.*too (large|long)|컨텍스트/i.test(msg)) return 'long';
    if (/max[_ ]?(?:output|completion)?[_ ]?tokens|response.?length|output limit/i.test(msg)) return 'length';
    if (/network|fetch|ECONN|ENOTFOUND|connection|연결 실패/i.test(msg)) return 'network';
    if (/no message generated/i.test(msg)) return 'empty';
    if (/\b[45]\d\d\b|reject|refus|rate limit|content.filter|denied/i.test(msg)) return 'rejected';
    return 'request';
}

// JSON 문자열에 들어 있는 괄호와 이스케이프를 고려해 첫 객체만 분리한다.
export function responseObject(body) {
    const start=body.indexOf('{');
    if (start>=0 && /\[\s*$/.test(body.slice(0,start))) return {source:'json'};
    if (start<0) return {source:/^.{0,50}(?:cannot comply|can't help|refuse|거절|도와드릴 수 없)/i.test(body)?'rejected':'json'};
    let depth=0, quoted=false;
    for (let i=start;i<body.length;i++) {
        const ch=body[i];
        if (quoted && ch==='\\') { i++; continue; }
        if (ch==='"') quoted=!quoted;
        if (quoted) continue;
        if (ch==='{') depth++;
        if (ch==='}' && --depth===0) {
            if (/^\s*,?\s*\{/.test(body.slice(i+1))) return {source:'json'};
            try { return {raw:JSON.parse(body.slice(start,i+1))}; }
            catch { return {source:'json'}; }
        }
    }
    return {source:'truncated'};
}

export async function requestDraft(prompt,generate,validate,{room,wait,model='모델명 미확인',progress,current}) {
    const d={model,count:0,stage:'요청 준비'};
    const done=r=>({...r,diagnostic:{...d}});
    if (!generate) return done({source:'off'});
    let retry='', fixed=false, cap=Infinity;
    for (let length=8192; d.count<3;) {
        const message=prompt+retry;
        d.stage='입력 길이 확인';
        let left;
        try { left=await room?.(message); } catch { return done({source:'request'}); }
        if (Number.isFinite(left) && left<1536) return done({source:'long'});
        if (current && !current()) return done({source:'changed'});
        d.limit=Math.min(cap,length,Number.isFinite(left)?Math.floor(left):Infinity);
        d.stage='요청';
        d.count++;
        progress?.((d.count>1?'재시도 중':'작성 중')+' · '+diagnostic({diagnostic:d}));
        let failure;
        const request=async opts=>{
            try {
                const value=await generate(opts);
                if (value?.finish_reason==='length') failure='truncated';
                if (value?.finish_reason==='content_filter') failure='rejected';
                return value?.text ?? value;
            } catch (err) { failure=requestError(err); throw err; }
        };
        const answer=await rawGen(request,message,wait,[d.limit]);
        if (current && !current()) return done({source:'changed'});
        const source=failure || (!answer.body && answer.source);
        d.stage=source==='empty' || source==='truncated'?'응답 수신':'요청';
        if (source==='length' && length>2048 && d.limit>2048) { cap=d.limit-1; length/=2; continue; }
        let result={source};
        if (!source) {
            d.stage='JSON 파싱';
            result=responseObject(answer.body);
            if (result.raw) {
                d.stage='항목 검증';
                try { result=validate(result.raw); }
                catch { return done({source:'invalid',field:'검증 처리 중 예외가 발생했습니다.'}); }
                if (result.persona) { d.stage='검증 완료'; return done(result); }
            }
        }
        if (fixed || d.count===3 || !['empty','truncated','json','missing','rank','cls','invalid'].includes(result.source)) return done(result);
        fixed=true;
        retry='\n이전 응답 오류 · '+diagnostic(result)+' 설명을 줄이고 위 형식에 맞춰 누락 없이 간결한 JSON 객체 하나를 다시 출력한다.';
    }
    return done({source:'length'});
}
