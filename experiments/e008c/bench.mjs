import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,req} from './fixture.mjs';import {fixture as multi} from '../e008b/fixture.mjs';
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)/2)],r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-outbox-bench-')),projects=[];
try{
 for(const mode of ['transactional-multi-components','transactional-outbox-components']){const dir=path.join(r,mode);fs.mkdirSync(dir);const p=new MerkleProject(dir,{executable:mode}),f=mode.includes('outbox')?fixture():multi();p.publish(p.bootstrap(f.nodes,f.certificates,f.policy));const pin=p.pin();projects.push({mode,p,pin,s:p.stateSession(pin,{read:['a','b'],invoke:['move','back']}),effects:mode.includes('outbox')?p.effectSession(pin,{deliver:['movement','balance']}):null,raw:[],claim:[],ack:[]});}
 for(let i=0;i<110;i++)for(const x of i%2?projects.slice().reverse():projects){
  const request=req('r'+i,[i,i],1,i%2?'back':'move'),t=performance.now(),v=x.s.invoke(x.pin,request),end=performance.now();if(v.changes[0].version!==i+1)throw Error('wrong receipt');
  if(i>=10)x.raw.push(end-t);
  if(x.effects){for(let j=0;j<(i%2?1:2);j++){const a=performance.now(),item=x.effects.claim(),b=performance.now();if(!item)throw Error('missing effect');x.effects.ack(item.deliveryKey,item.leaseToken);const c=performance.now();if(i>=10){x.claim.push(b-a);x.ack.push(c-b);}}}
 }
 for(const x of projects){const audit=x.p.auditState(x.pin);if(audit.receipts!==110||x.effects&&audit.effects.delivered!==165)throw Error('audit');console.log(JSON.stringify({mode:x.mode,cpu:os.cpus()[0].model,invokeP50Ms:median(x.raw),claimP50Ms:x.claim.length?median(x.claim):null,ackP50Ms:x.ack.length?median(x.ack):null,audit,raw:x.raw,claim:x.claim,ack:x.ack}));}
}finally{for(const x of projects)x.p.close();fs.rmSync(r,{recursive:true,force:true});}
