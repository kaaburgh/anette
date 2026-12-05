import os from 'node:os';import {ProofProject} from './project.mjs';
const iface={params:1,result:'i32'},contract={inputs:[[0,100]],affine:['1','1'],output:[1,101]};
const implementation=i=>({ops:[{op:'const',value:i},{op:'const',value:1-i},{op:'add',args:[1,2]},{op:'add',args:[0,3]}],result:4});
const witness=i=>[[String(i),'0'],[String(1-i),'0'],['1','0'],['1','1']];
const id=i=>'f'+String(i).padStart(6,'0');
const g=100;
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
for(const n of [100,1000,10000]){
 const t=performance.now(),p=new ProofProject(Array.from({length:n},(_,i)=>({id:id(i),interface:iface,contract,implementation:i%g?{ops:[{op:'call',callee:id(i-i%g),args:[0]}],result:1}:implementation(i),tests:[{args:[5],expected:6}],dependencies:i%g?[{id:id(i-i%g),assumption:'contract'}]:[]}))),b=p.bootstrap;
 const initGraphMs=performance.now()-t,t0=performance.now();for(const k of p.pending(b).verify)p.verify(b,k,p.derive(b,k));for(const k of p.pending(b).test)if(p.test(b,k).status!=='passed')throw Error('bootstrap tests failed');let v=p.publish(b);const initEvidenceMs=performance.now()-t0,raw=[];
 const warmup=5,samples=40;
 for(let i=0;i<samples+warmup;i++){
  const x=100000+i,a=performance.now(),r=p.stage(v,[{id:id(0),implementation:implementation(x)}]),c=r.candidate,b0=performance.now(),dirty=p.pending(c),b1=performance.now(),full=p.pendingFull(c),b2=performance.now();
  if(JSON.stringify(dirty)!==JSON.stringify(full)||dirty.verify.length!==1||dirty.test.length!==g)throw Error('frontier mismatch');
  const c0=performance.now();p.verify(c,id(0),witness(x));const c1=performance.now();for(const k of dirty.test)if(p.test(c,k).status!=='passed')throw Error('test failed');const c2=performance.now(),old=v;v=p.publish(c);const c3=performance.now();
  if(p.run(old,id(1),[5])!==6||p.run(v,id(1),[5])!==6)throw Error('pinned result mismatch');
  if(i>=warmup)raw.push({stageMs:b0-a,frontierPendingMs:b1-b0,fullPendingMs:b2-b1,proofMs:c1-c0,testMs:c2-c1,publishMs:c3-c2,readyMs:(b1-a)+(c3-c0)});
 }
 console.log(JSON.stringify({n,group:g,warmup,samples,cpu:os.cpus()[0].model,node:process.version,initGraphMs,initEvidenceMs,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(raw.map(r=>r[k]))])),raw}));
}
