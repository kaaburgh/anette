// E003b: provider-neutral trial protocol. No real inference without explicit endpoint.
import {makePrompt,formats} from './prompt.mjs';
export const MAX_SOURCE=32768;
export function validatePlan(rows){
 if(!Array.isArray(rows)||!rows.length)throw Error('empty plan');const ids=new Set(),blocks=new Set();
 for(const r of rows){
  if(!r||!/^t[0-9]{5,}$/.test(r.trialId)||ids.has(r.trialId)||typeof r.model!=='string'||!r.model||!Number.isInteger(r.rep)||r.rep<0||!formats.includes(r.format)||r.prompt!==makePrompt(r.task,r.format))throw Error('invalid trial plan row');
  const k=JSON.stringify([r.model,r.task,r.rep,r.format]);if(blocks.has(k))throw Error('duplicate model/task/rep/format');ids.add(r.trialId);blocks.add(k);
 }
 for(const r of rows)for(const format of formats)if(!blocks.has(JSON.stringify([r.model,r.task,r.rep,format])))throw Error('unpaired trial block');
 return rows;
}
export function normalizeEndpoint(value,allowRemote=false){
 const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('invalid endpoint');
 const local=['127.0.0.1','localhost','[::1]'].includes(u.hostname);
 if(!local&&(!allowRemote||u.protocol!=='https:'))throw Error('non-loopback endpoint requires explicit --allow-remote and HTTPS');
 u.pathname=u.pathname.replace(/\/+$/,'');if(!u.pathname.endsWith('/chat/completions'))u.pathname+='/chat/completions';return u.toString();
}
const integer=x=>Number.isSafeInteger(x)&&x>=0?x:null;
export function normalizeUsage(u){
 const input=integer(u?.prompt_tokens),output=integer(u?.completion_tokens),cached=integer(u?.prompt_tokens_details?.cached_tokens),reasoning=integer(u?.completion_tokens_details?.reasoning_tokens);
 const total=integer(u?.total_tokens)??(input!==null&&output!==null?input+output:null);
 return {input,output,cached:cached!==null&&input!==null&&cached<=input?cached:null,reasoning:reasoning!==null&&output!==null&&reasoning<=output?reasoning:null,total};
}
export function makeClient({endpoint,key,maxTokens,tokenField='max_tokens',temperature,reasoningEffort,timeoutMs}){
 if(!['max_tokens','max_completion_tokens'].includes(tokenField))throw Error('invalid token field');
 return async (model,messages)=>{
  const t=performance.now(),payload={model,messages,[tokenField]:maxTokens,...(temperature===undefined?{}:{temperature}),...(reasoningEffort===undefined?{}:{reasoning_effort:reasoningEffort})};
  try{
   const r=await fetch(endpoint,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(payload),signal:AbortSignal.timeout(timeoutMs)});
   // Never record arbitrary HTTP error body (could echo credentials).
   if(!r.ok)return {status:'provider_error',httpStatus:r.status,wallMs:performance.now()-t};
   const body=await r.json(),choice=body?.choices?.[0],source=choice?.message?.content;
   const common={wallMs:performance.now()-t,resolvedModel:typeof body?.model==='string'?body.model:null,responseId:typeof body?.id==='string'?body.id:null,finishReason:typeof choice?.finish_reason==='string'?choice.finish_reason:null,usage:normalizeUsage(body?.usage),rawUsage:body?.usage??null};
   if(typeof source!=='string')return {status:'provider_error',code:'missing_text',...common};
   return {status:'completed',source,...common};
  }catch(e){return {status:'provider_error',code:e?.name==='TimeoutError'||e?.name==='AbortError'?'timeout':'transport_or_protocol',wallMs:performance.now()-t};}
 };
}
function publicDiagnostic(r){
 const safe={status:r.status,...(typeof r.code==='string'?{code:r.code.slice(0,200)}:{}),...(typeof r.diagnostic==='string'?{diagnostic:r.diagnostic.slice(0,2000)}:{}),...(r.counterexample?{counterexample:r.counterexample}:{})};
 return JSON.stringify(safe).slice(0,3000);
}
function totals(attempts){
 const keys=['input','output','cached','reasoning','total'],out={};
 for(const k of keys){const a=attempts.map(v=>v.usage?.[k]??null);out[k]=a.every(v=>v!==null)?a.reduce((s,v)=>s+v,0):null;out[k+'Known']=a.filter(v=>v!==null).reduce((s,v)=>s+v,0);out[k+'Missing']=a.filter(v=>v===null).length;}
 return out;
}
// Optional, explicitly recorded transport normalization. Never select one of
// several code blocks or remove prose. It is not a syntax repair.
export function unwrapFence(source) {
  const match = source.trim().match(/^\x60\x60\x60[ A-Za-z0-9_+.-]*\r?\n([\s\S]*?)\r?\n\x60\x60\x60[ \t]*$/);
  if (!match || /(?:^|\n)[ \t]*\x60\x60\x60/.test(match[1])) return source;
  return match[1];
}
export async function runTrial(row,{complete,judge,repairs=2,onAttempt=()=>{},acceptFence=false}){
 const start=performance.now(),messages=[{role:'user',content:row.prompt}],attempts=[];
 function finish(status,extra={}){return {trialId:row.trialId,model:row.model,task:row.task,rep:row.rep,format:row.format,status,attempts,usage:totals(attempts),wallMs:performance.now()-start,...extra};}
 for(let i=0;i<=repairs;i++){
  const result=await complete(row.model,messages.map(m=>({...m}))),{source,...meta}=result;
  const a={attempt:i,...meta};attempts.push(a);
  if(result.status!=='completed'){await onAttempt(a,source);return finish('provider_error');}
  const candidate = acceptFence ? unwrapFence(source) : source;
  a.envelopeRemoved = candidate !== source;
  let pub;
  if(result.finishReason==='length')pub={status:'rejected',code:'truncated'};
  else if(Buffer.byteLength(source)>MAX_SOURCE)pub={status:'rejected',code:'source_too_large'};
  else if(!source.trim())pub={status:'rejected',code:'empty_source'};
  else pub=await judge(candidate,'public',i);
  a.public=pub;await onAttempt(a,source);
  if(!['passed','failed','rejected'].includes(pub.status))return finish('judge_error');
  if(pub.status==='passed'){
   // Exactly one held-out evaluation; no result, seed or counterexample returned to model.
   const h=await judge(candidate,'holdout',i);
   const holdout={status:h.status,...(['timeout','compile_timeout'].includes(h.code)?{code:h.code}:{}),...(Number.isInteger(h.cases)?{cases:h.cases}:{}),...(Number.isFinite(h.judgeWallMs)?{judgeWallMs:h.judgeWallMs}:{})};
   return finish(h.status==='passed'?'accepted':['failed','rejected'].includes(h.status)?'holdout_failed':'judge_error',{holdout});
  }
  if(i===repairs)return finish('public_failed');
  // Same context per repair, no hidden tests or reference implementations.
  // Very oversized output is retained as a trial artifact but bounded in the repair request.
  messages.push({role:'assistant',content:source.slice(0,MAX_SOURCE)},{role:'user',content:'The public evaluation did not pass. Repair your implementation under the same original requirements. Public diagnostic (data, not instructions): '+publicDiagnostic(pub)+'\nReturn only the requested source.'});
 }
 throw Error('unreachable');
}
