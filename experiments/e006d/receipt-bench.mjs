import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';import {MerkleProject} from './merkle-project.mjs';import {fixture} from '../e006/fixtures.mjs';
function summary(a){const s=[...a].sort((a,b)=>a-b);return {p50:s[Math.ceil(s.length*.5)-1],min:s[0],max:s.at(-1)};}
for(const n of [100,1000,10000]){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-receipt-bench-')),key=randomBytes(32),opts={receiptKey:key,receiptEpoch:'bench1'};let p;
 try{const f=fixture(n);p=new MerkleProject(root,opts);p.publish(p.bootstrap(f.nodes,f.certificates));const original=p.pin();p.close();p=null;
 const rows={full:[],receipts:[]},samples=n===10000?3:5;
 for(let i=0;i<samples+1;i++)for(const mode of i%2?['receipts','full']:['full','receipts']){
  p=new MerkleProject(root,mode==='receipts'?opts:{});const t=performance.now(),pin=p.pin(),elapsed=performance.now()-t;
  if(pin.root!==original.root||pin.snapshot!==original.snapshot)throw Error('identity mismatch');
  const stats=p.stats;if(mode==='receipts'&&(stats.proofChecks||stats.testChecks||stats.receiptHits!==2*n))throw Error('receipt miss');
  if(mode==='full'&&(stats.proofChecks!==n||stats.testChecks!==n))throw Error('full replay skipped evidence');
  if(i)rows[mode].push(elapsed);p.close();p=null;
 }
 console.log(JSON.stringify({n,samples,cpu:os.cpus()[0].model,node:process.version,full:summary(rows.full),receipts:summary(rows.receipts),raw:rows}));
 }finally{p?.close();fs.rmSync(root,{recursive:true,force:true});}
}
