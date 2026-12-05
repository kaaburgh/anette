import os from 'node:os';import {ProofProject} from './project.mjs';
const iface={params:1,result:'i32'},contract={inputs:[[0,100]],affine:['1','1'],output:[1,101]};
const original={ops:[{op:'const',value:1},{op:'add',args:[0,1]}],result:2},cert=[['1','0'],['1','1']];
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
for(const n of [100,1000,10000]){
 const nodes=Array.from({length:n},(_,i)=>({id:'f'+i,interface:iface,contract,implementation:original,tests:[{args:[5],expected:6}],dependencies:[]}));
 // Same leaf semantics shared across functions, but unique initial programs to avoid proof-cache dedup across all.
 for(let i=0;i<n;i++)nodes[i].implementation={ops:[{op:'const',value:i},{op:'const',value:1-i},{op:'add',args:[1,2]},{op:'add',args:[0,3]}],result:4};
 const p=new ProofProject(nodes),b=p.bootstrap,t0=performance.now();for(let i=0;i<n;i++)p.verify(b,'f'+i,[ [String(i),'0'],[String(1-i),'0'],['1','0'],['1','1'] ]);const initialProofMs=performance.now()-t0;
 // test() scans all required proofs per call; avoid O(N^2) setup by not publishing large pilot graph.
 // Measure stage + proof on a smaller published single-node graph, and full pending scan here.
 const t1=performance.now();if(p.pending(b).verify.length)throw Error('missing proof');const scanMs=performance.now()-t1;
 console.log(JSON.stringify({kind:'initial',n,initialProofMs,scanMs,cpu:os.cpus()[0].model,node:process.version}));
}
const leaf={id:'f',interface:iface,contract,implementation:original,tests:[{args:[5],expected:6}],dependencies:[]};
const p=new ProofProject([leaf]),b=p.bootstrap;p.verify(b,'f',cert);p.test(b,'f');const v=p.publish(b),raw=[];
for(let i=0;i<250;i++){
 const code={ops:[{op:'const',value:i+100},{op:'const',value:-i-99},{op:'add',args:[1,2]},{op:'add',args:[0,3]}],result:4},w=[[String(i+100),'0'],[String(-i-99),'0'],['1','0'],['1','1']];
 const t0=performance.now(),{candidate:c}=p.stage(v,[{id:'f',implementation:code}]),t1=performance.now();p.verify(c,'f',w);const t2=performance.now();if(p.test(c,'f').status!=='passed')throw Error('test failed');const t3=performance.now();
 if(i>=50)raw.push({stageMs:t1-t0,proofMs:t2-t1,testMs:t3-t2,readyMs:t3-t0});
}
console.log(JSON.stringify({kind:'local',samples:raw.length,warmup:50,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(raw.map(r=>r[k]))])),raw}));
