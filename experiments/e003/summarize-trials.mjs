import {pairedComparisons} from './paired-statistics.mjs';
import fs from 'node:fs';import path from 'node:path';import {validatePlan} from './trial-runner.mjs';
const out=path.resolve(process.argv[2]||'.'),rows=validatePlan(fs.readFileSync(path.join(out,'plan.jsonl'),'utf8').split(/\r?\n/).filter(l=>l.trim()).map(JSON.parse));
const prices=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3],'utf8')):null;
function cost(r){
 const p=prices?.[r.model],u=r.usage;
 if(!p||!u||![p.input,p.cachedInput,p.output].every(x=>Number.isFinite(x)&&x>=0)||u.input===null||u.output===null||(u.cached===null&&p.input!==p.cachedInput))return null;
 const cached=u.cached??0;return ((u.input-cached)*p.input+cached*p.cachedInput+u.output*p.output)/1e6;
}
const results=new Map();
for(const row of rows){const file=path.join(out,row.trialId,'result.json');if(!fs.existsSync(file)){results.set(row.trialId,{...row,status:fs.existsSync(path.join(out,row.trialId))?'interrupted':'not_started'});continue;}
 const r=JSON.parse(fs.readFileSync(file,'utf8'));if(['trialId','model','task','rep','format'].some(k=>r[k]!==row[k]))throw Error('result identity mismatch');results.set(row.trialId,r);}
const groups=new Map(),blocks=new Map();
for(const row of rows){const r=results.get(row.trialId),k=JSON.stringify([row.model,row.format]),b=JSON.stringify([row.model,row.task,row.rep]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);if(!blocks.has(b))blocks.set(b,[]);blocks.get(b).push(r);}
const metrics=[];
function usageBreakdown(done,attempted,accepted){
 const out={};
 for(const field of ['input','output','cached','reasoning','total']){
  const known=done.filter(r=>Number.isSafeInteger(r.usage?.[field])&&r.usage[field]>=0);
  const sum=known.reduce((s,r)=>s+r.usage[field],0);
  out[field]={knownTokens:sum,unknownTrials:attempted.length-known.length,perAccepted:known.length===attempted.length&&accepted?sum/accepted:null};
 }
 return out;
}
for(const [k,rs] of groups){
 const [model,format]=JSON.parse(k),done=rs.filter(r=>!['interrupted','not_started'].includes(r.status)),attempted=rs.filter(r=>r.status!=='not_started'),accepted=done.filter(r=>r.status==='accepted').length,counts={};
 for(const r of rs)counts[r.status]=(counts[r.status]||0)+1;
 const tokenKnown=done.filter(r=>r.usage?.total!==null&&r.usage?.total!==undefined),tokenTotal=tokenKnown.reduce((s,r)=>s+r.usage.total,0),allKnown=attempted.length===done.length&&tokenKnown.length===done.length;
 const cs=done.map(cost),costKnown=cs.filter(x=>x!==null),totalCost=costKnown.reduce((s,x)=>s+x,0),allCost=attempted.length===done.length&&costKnown.length===done.length;
 const publicTimeouts=done.flatMap(r=>r.attempts??[]).filter(a=>['timeout','compile_timeout'].includes(a.public?.code)).length;
 const holdoutTimeouts=done.filter(r=>['timeout','compile_timeout'].includes(r.holdout?.code)).length;
 metrics.push({model,format,usageBreakdown:usageBreakdown(done,attempted,accepted),publicTimeouts,holdoutTimeouts,planned:rs.length,attempted:attempted.length,completed:done.length,accepted,counts,acceptedPerAttempted:attempted.length?accepted/attempted.length:null,knownTokens:tokenTotal,unknownUsageTrials:attempted.length-tokenKnown.length,tokensPerAccepted:allKnown&&accepted?tokenTotal/accepted:null,knownCost:prices?totalCost:null,costPerAccepted:prices&&allCost&&accepted?totalCost/accepted:null,wallMsPerAccepted:attempted.length===done.length&&accepted?done.reduce((s,r)=>s+r.wallMs,0)/accepted:null});
}
const paired={};for(const [k,rs] of blocks){const [model]=JSON.parse(k);if(!paired[model])paired[model]={planned:0,complete:0,allAccepted:0};paired[model].planned++;if(rs.every(r=>!['interrupted','not_started'].includes(r.status))){paired[model].complete++;if(rs.every(r=>r.status==='accepted'))paired[model].allAccepted++;}}
console.log(JSON.stringify({metrics,paired,comparisons:pairedComparisons([...results.values()]),notes:'Costs use optional user-supplied rates per million tokens, not provider invoices. Reasoning tokens are already part of completion tokens; cached tokens are a subset of input. Interrupted requests may have unreported billed usage. No claim from incomplete blocks.'},null,2));
