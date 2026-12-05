import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,req,edit} from './fixture.mjs';import {fixture as affine} from '../e006/fixtures.mjs';
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)/2)];
for(const n of [100,1000,10000]){
 const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-multi-bench-'));let p;
 try{const f=fixture(),a=affine(n-f.nodes.length);p=new MerkleProject(r,{executable:'transactional-multi-components'});p.publish(p.bootstrap([...f.nodes,...a.nodes],[...f.certificates,...a.certificates],f.policy));
  let pin=p.pin(),s=p.stateSession(pin,{read:['a','b'],invoke:['move','back']}),raw=[],retry=[];
  for(let i=0;i<110;i++){
   const request=req('r'+i,[i,i],1,i%2?'back':'move'),start=performance.now(),v=s.invoke(pin,request),end=performance.now();if(v.changes[0].version!==i+1||v.changes[0].value!==(i%2?400:599)||v.changes[0].value+v.changes[1].value!==1000)throw Error('state mismatch');
   const t=performance.now(),replayed=s.invoke(pin,request),t2=performance.now();if(!replayed.replayed||replayed.changes[0].version!==i+1)throw Error('retry mismatch');if(i>=10){raw.push(end-start);retry.push(t2-t);}
  }
  const auditStart=performance.now(),audit=p.auditState(pin),auditMs=performance.now()-auditStart;if(audit.receipts!==110)throw Error('audit mismatch');
  const t=performance.now(),c=p.stage(pin,[edit(1)]);p.publish(c);const editMs=performance.now()-t;pin=p.pin();if(s.read(['a','b']).cells.some(x=>x.version!==110))throw Error('lost state');
  console.log(JSON.stringify({n,cpu:os.cpus()[0].model,invokeP50Ms:median(raw),retryP50Ms:median(retry),auditMs,editMs,raw,retry}));
 }finally{p?.close();fs.rmSync(r,{recursive:true,force:true});}
}
