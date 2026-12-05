import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,id,edit} from '../e006/fixtures.mjs';import {AgentSession} from './agent-api.mjs';
function median(a){const s=[...a].sort((a,b)=>a-b);return s[Math.ceil(s.length/2)-1];}
for(const n of [100,1000,10000]){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-context-'));let p;
 try{
  const f=fixture(n),leaf=f.nodes[0],cert=f.certificates[0].certificate,ops=leaf.implementation.ops;
  // Same affine behavior, longer dependency implementation. Exact certificate for every added op.
  ops.push({op:'const',value:0});cert.push(['0','0']);let prev=leaf.implementation.result;
  for(let i=0;i<64;i++){ops.push({op:'add',args:[prev,5]});prev=ops.length;cert.push(['1','1']);}leaf.implementation.result=prev;
  p=new MerkleProject(root);p.publish(p.bootstrap(f.nodes,f.certificates));const api=new AgentSession(p,{allowPublish:true});
  const call=(method,params)=>{const r=api.dispatch({id:1,method,params});if(r.error)throw Error(JSON.stringify(r));return r.result;};
  for(const target of n>=1000?[id(1),id(101)]:[id(1)]){
   const times=[];let ctx;for(let i=0;i<110;i++){const t=performance.now();ctx=call('context',{symbol:target});if(i>=10)times.push(performance.now()-t);}
   const pin=p.pin(),node=p.inspect(pin,target).node,selected=[node,...node.dependencies.map(d=>p.inspect(pin,d.id).node)],fileEquivalentBytes=Buffer.byteLength(JSON.stringify(selected)),projectBytes=Buffer.byteLength(JSON.stringify(p.exportManifest(pin).nodes));
   console.log(JSON.stringify({n,target,dependencyOps:selected[1].implementation.ops.length,contextBytes:ctx.bytes,fileEquivalentBytes,wholeProjectNodeBytes:projectBytes,contextLatencyP50Ms:median(times),raw:times}));
  }
 }finally{p?.close();fs.rmSync(root,{recursive:true,force:true});}
}
