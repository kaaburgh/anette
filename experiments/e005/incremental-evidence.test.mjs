import test from 'node:test';import assert from 'node:assert/strict';import {ProofProject} from './project.mjs';
const iface={params:1,result:'i32'},contract={inputs:[[0,100]],affine:['1','1'],output:[1,101]};
const implementation=i=>({ops:[{op:'const',value:i},{op:'const',value:1-i},{op:'add',args:[1,2]},{op:'add',args:[0,3]}],result:4});
function make(n,g=10){return Array.from({length:n},(_,i)=>({id:'f'+String(i).padStart(6,'0'),interface:iface,contract,implementation:i%g?{ops:[{op:'call',callee:'f'+String(i-i%g).padStart(6,'0'),args:[0]}],result:1}:implementation(i),tests:[{args:[5],expected:6}],dependencies:i%g?[{id:'f'+String(i-i%g).padStart(6,'0'),assumption:'contract'}]:[]}));}
function audit(p,c){assert.deepEqual(p.pending(c),p.pendingFull(c));}
function finish(p,c){audit(p,c);for(const id of p.pending(c).verify)p.verify(c,id,p.derive(c,id));audit(p,c);for(const id of p.pending(c).test)assert.equal(p.test(c,id).status,'passed');audit(p,c);return p.publish(c);}
test('frontier evidence agrees with full scan through edits, rollback and branching',()=>{
 const p=new ProofProject(make(100)),v0=finish(p,p.bootstrap);let v=v0;
 for(let i=0;i<20;i++){
  const id='f'+String(10*(i%10)).padStart(6,'0'),c=p.stage(v,[{id,implementation:implementation(1000+i)}]).candidate;
  audit(p,c);assert.equal(p.pending(c).verify.length,1);assert.equal(p.pending(c).test.length,10);
  const old=v;v=finish(p,c);assert.equal(p.run(v,id,[5]),6);assert.equal(p.run(old,id,[5]),6);
 }
 const staged=p.stage(v,[{id:'f000000',implementation:implementation(900)}]).candidate;
 const restored=p.rollback(v0,v.generation);assert.throws(()=>p.publish(staged),/stale/);
 const c=p.stage(restored,[]).candidate;audit(p,c);assert.deepEqual(p.pending(c),{verify:[],test:[]});p.publish(c);
});
test('cache hits across independent candidates never waive remaining proof or test obligations',()=>{
 const p=new ProofProject(make(20)),v=finish(p,p.bootstrap),a=p.stage(v,[{id:'f000000',implementation:implementation(100)}]).candidate,b=p.stage(v,[{id:'f000000',implementation:implementation(100)},{id:'f000010',implementation:implementation(101)}]).candidate;
 p.verify(a,'f000000',p.derive(a,'f000000'));audit(p,b);assert.deepEqual(p.pending(b).verify,['f000010']);
 assert.throws(()=>p.test(b,'f000000'),/conditional proofs missing/);p.verify(b,'f000010',p.derive(b,'f000010'));
 p.test(a,'f000000');audit(p,b);assert.equal(p.pending(b).test.length,19);
 assert.throws(()=>p.publish(b),/evidence missing/);finish(p,b);
});
test('trusted requirements change invalidates exact obligation frontier and cannot be bypassed',()=>{
 const p=new ProofProject(make(20)),v=finish(p,p.bootstrap),c=p.reviseRequirements(v,[{id:'f000000',patch:{contract:{...contract,inputs:[[0,99]],output:[1,100]}}}]).candidate;
 audit(p,c);assert.equal(p.pending(c).verify.length,10);assert.equal(p.pending(c).test.length,10);
 p.verify(c,'f000000',p.derive(c,'f000000'));assert.throws(()=>p.derive(c,'f000001'),/affine range/);assert.throws(()=>p.publish(c),/evidence missing/);
});
