import os from 'node:os';import {IncrementalGraph} from './incremental.mjs';import {env,grouped,node} from './fixtures.mjs';
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
const configs=[[1000,100],[10000,100],[50000,100],[3000,0]];
for(const [n,g] of configs){
 const nodes=g?grouped(n,g):Array.from({length:n},(_,i)=>node('f'+String(i).padStart(6,'0'),i?[{id:'f'+String(i-1).padStart(6,'0'),assumption:'contract'}]:[]));
 const t=performance.now(),graph=new IncrementalGraph(nodes,env),initMs=performance.now()-t;const base=graph.initial,raw=[],samples=n===50000?8:15,warmup=2;
 // Same graph, same single-root change. Affected nodes = group or whole chain.
 for(let i=0;i<samples+warmup;i++){
  const patch={implementation:{body:'edit-'+i}},start=performance.now(),r=graph.update(base,[{id:'f000000',patch}]),incMs=performance.now()-start;
  const next=nodes.map((v,j)=>j===0?{...v,...patch}:v),fullStart=performance.now(),full=new IncrementalGraph(next,env),fullMs=performance.now()-fullStart;
  if(r.snapshot.id!==full.initial.id||r.stats.visited!==(g||n))throw Error('differential mismatch');
  if(i>=warmup)raw.push({incMs,fullMs,...r.stats});
 }
 const out={n,g,initMs,samples,warmup,cpu:os.cpus()[0].model,node:process.version,platform:os.platform(),arch:os.arch(),release:os.release(),incremental:summary(raw.map(r=>r.incMs)),full:summary(raw.map(r=>r.fullMs)),visited:raw[0].visited,raw};
 console.log(JSON.stringify(out));console.error('n='+n+' g='+g+' visited='+out.visited+' incremental p50='+out.incremental.p50.toFixed(3)+'ms full p50='+out.full.p50.toFixed(3)+'ms');
}
