import {compile} from './ir.mjs';import {tasks} from './tasks.mjs';import os from 'node:os';
const refs=tasks.flatMap(t=>[{id:t.id,arity:t.params.length,format:'sexpr',source:t.ir},{id:t.id,arity:t.params.length,format:'json',source:compile(t.ir,t.params.length).json}]);
for(let r=0;r<50;r++)for(const p of refs)compile(p.source,p.arity,p.format);
const samples=Object.fromEntries(refs.map(p=>[p.id+'-'+p.format,[]]));for(let r=0;r<200;r++)for(const p of refs){const t=performance.now();compile(p.source,p.arity,p.format);samples[p.id+'-'+p.format].push(performance.now()-t);}
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
const totals=Object.fromEntries(['sexpr','json'].map(f=>[f,summary(refs.filter(p=>p.format===f).flatMap(p=>samples[p.id+'-'+f]))]));console.log(JSON.stringify({env:{node:process.version,v8:process.versions.v8,cpu:os.cpus()[0].model,release:os.release(),arch:os.arch()},warmupPerTask:50,samplesPerTask:200,totals,perTask:Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,summary(v)])),raw:samples}));
