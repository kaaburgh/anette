import test from 'node:test';import assert from 'node:assert/strict';
import {ProofProject} from './project.mjs';import {verifyCertificate,Rejected} from './proof.mjs';
const iface={params:1,result:'i32'};
const spec=(c,k,lo=0,hi=100)=>({inputs:[[lo,hi]],affine:[String(c),String(k)],output:[c+k*lo,c+k*hi]});
const plusOne={ops:[{op:'const',value:1},{op:'add',args:[0,1]}],result:2};
const equivalent={ops:[{op:'const',value:0},{op:'add',args:[0,1]},{op:'const',value:1},{op:'add',args:[2,3]}],result:4};
const plusTwo={ops:[{op:'const',value:2},{op:'add',args:[0,1]}],result:2};
const leaf={id:'leaf',interface:iface,contract:spec(1,1),implementation:plusOne,tests:[{args:[0],expected:1},{args:[100],expected:101}],dependencies:[]};
const caller={id:'caller',interface:iface,contract:spec(2,2),implementation:{ops:[{op:'call',callee:'leaf',args:[0]},{op:'scale',arg:1,factor:2}],result:2},tests:[{args:[10],expected:22},{args:[100],expected:202}],dependencies:[{id:'leaf',assumption:'contract'}]};
const ok=(p,c)=>{for(const id of p.pending(c).verify)p.verify(c,id,p.derive(c,id));for(const id of p.pending(c).test)assert.equal(p.test(c,id).status,'passed');return p.publish(c);};
const rejects=(f,code)=>assert.throws(f,e=>e instanceof Rejected&&e.code===code);
test('manually supplied certificates establish exact relations and conditional call proofs',()=>{
 const p=new ProofProject([leaf,caller]),c=p.bootstrap;
 assert.equal(p.verify(c,'caller',[['1','1'],['2','2']]).status,'verified');
 assert.throws(()=>p.test(c,'caller'),/conditional proofs missing/);assert.throws(()=>p.publish(c),/evidence missing/);
 assert.equal(p.verify(c,'leaf',[['1','0'],['1','1']]).status,'verified');
 assert.equal(p.test(c,'leaf').status,'passed');assert.equal(p.test(c,'caller').status,'passed');
 const r=p.publish(c);assert.equal(p.run(r,'caller',[5]),12);rejects(()=>p.run(r,'leaf',[101]),'precondition');
});
test('equivalent replacement reuses caller certificate but not behavioral tests',()=>{
 const p=new ProofProject([leaf,caller]),v1=ok(p,p.bootstrap);
 const {candidate:c,impact}=p.stage(v1,[{id:'leaf',implementation:equivalent}]);
 assert.deepEqual(impact,{codegen:['leaf'],verify:['leaf'],test:['caller','leaf']});
 assert.deepEqual(p.pending(c),{verify:['leaf'],test:['caller','leaf']});
 p.verify(c,'leaf',[['0','0'],['0','1'],['1','0'],['1','1']]);assert.throws(()=>p.publish(c),/evidence missing/);
 p.test(c,'leaf');p.test(c,'caller');const v2=p.publish(c);
 assert.equal(p.run(v1,'caller',[5]),12);assert.equal(p.run(v2,'caller',[5]),12);assert.notEqual(v1.snapshot.id,v2.snapshot.id);
});
test('wrong implementation cannot publish despite cached valid caller proof',()=>{
 const p=new ProofProject([leaf,caller]),v1=ok(p,p.bootstrap),c=p.stage(v1,[{id:'leaf',implementation:plusTwo}]).candidate;
 rejects(()=>p.verify(c,'leaf',[['2','0'],['2','1']]),'postcondition');
 rejects(()=>p.verify(c,'leaf',[['2','0'],['1','1']]),'certificate');
 assert.deepEqual(p.pending(c).verify,['leaf']);assert.throws(()=>p.publish(c),/evidence missing/);assert.equal(p.active,v1);
});
test('stale candidates rejected after publish and ABA rollback',()=>{
 const p=new ProofProject([leaf,caller]),v1=ok(p,p.bootstrap),a=p.stage(v1,[{id:'leaf',implementation:equivalent}]).candidate,b=p.stage(v1,[]).candidate;
 const v2=ok(p,a);const v3=p.rollback(v1,v2.generation);assert.equal(v3.snapshot.id,v1.snapshot.id);assert.notEqual(v3.generation,v1.generation);
 assert.throws(()=>p.publish(b),/stale candidate/);assert.throws(()=>p.rollback(v2,v1.generation),/stale rollback/);assert.throws(()=>p.publish({...b}),/unknown candidate/);
});
test('no silent contract/test changes; actual contract edit invalidates caller certificate',()=>{
 const p=new ProofProject([leaf,caller]),v=ok(p,p.bootstrap);
 assert.throws(()=>p.stage(v,[{id:'leaf',implementation:plusTwo,contract:spec(2,1)}]),/implementation edits only/);
 const c=p.reviseRequirements(v,[{id:'leaf',patch:{contract:spec(2,1)}}]).candidate;
 assert.deepEqual(p.pending(c).verify,['caller','leaf']);rejects(()=>p.verify(c,'caller',[['2','1'],['4','2']]),'postcondition');
});
test('well-proved incorrect requirement fails an independent acceptance example',()=>{
 const wrong={...leaf,contract:spec(2,1),implementation:plusTwo};const p=new ProofProject([wrong]),c=p.bootstrap;
 p.verify(c,'leaf',[['2','0'],['2','1']]);assert.equal(p.test(c,'leaf').status,'failed');assert.throws(()=>p.publish(c),/evidence missing/);
});
test('reject overflow, out-of-domain call, undeclared/unused dependencies and forged witnesses',()=>{
 const overflow={interface:iface,contract:spec(0,0,0,100),implementation:{ops:[{op:'scale',arg:0,factor:2147483647},{op:'sub',args:[1,1]}],result:2}};
 rejects(()=>verifyCertificate(overflow,new Map(),[['0','2147483647'],['0','0']]),'overflow');
 const wider={...caller,contract:spec(2,2,0,101)};rejects(()=>verifyCertificate(wider,new Map([['leaf',leaf]]),[['1','1'],['2','2']]),'precondition');
 rejects(()=>verifyCertificate(caller,new Map(),[['1','1'],['2','2']]),'dependency');
 rejects(()=>verifyCertificate(leaf,new Map([['unused',leaf]]),[['1','0'],['1','1']]),'dependency');
 rejects(()=>verifyCertificate(leaf,new Map(),[['01','0'],['1','1']]),'certificate');
 rejects(()=>verifyCertificate(leaf,new Map(),undefined),'certificate');
});
test('actual execution checked independently for every domain point of small composition',()=>{
 const p=new ProofProject([leaf,caller]),r=ok(p,p.bootstrap);
 for(let i=0;i<=100;i++){assert.equal(p.run(r,'leaf',[i]),i+1);assert.equal(p.run(r,'caller',[i]),2*i+2);}
});
