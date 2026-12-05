import os from 'node:os';
import {Runtime} from './runtime.mjs';
const r=new Runtime(),warmup=200,samples=1000,raw=[];
for(let i=0;i<warmup+samples;i++){
  const t=performance.now(),c=r.stage({transform:1000+i}),staged=performance.now();r.activate(c);const done=performance.now();
  if(r.pin()(5)!==1015+i)throw Error('wrong result');
  if(i>=warmup)raw.push({stageMs:staged-t,activationMs:done-staged,totalMs:done-t,compileMs:c.compileMs,validationMs:c.validationMs,instantiateMs:c.instantiateMs});
}
function summary(key){const a=raw.map(x=>x[key]).sort((a,b)=>a-b);return {p50:a[Math.ceil(a.length*.5)-1],p95:a[Math.ceil(a.length*.95)-1],p99:a[Math.ceil(a.length*.99)-1]};}
console.log(JSON.stringify({environment:{node:process.version,v8:process.versions.v8,os:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0]?.model},warmup,samples,counts:r.counts,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(k)])),raw},null,2));
