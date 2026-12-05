import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {AgentSession} from '../e004h4/agent-api.mjs';import {fixture,req,edit} from '../e008c/fixture.mjs';
function setup(t,opts={}){const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-lifetime-')),p=new MerkleProject(root,{executable:'transactional-outbox-components',maxPins:2,maxCandidates:2,...opts}),f=fixture();p.publish(p.bootstrap(f.nodes,f.certificates,f.policy));t.after(()=>{p.close();fs.rmSync(root,{recursive:true,force:true});});return p;}
const dispatch=(s,method,params={})=>s.dispatch({id:1,method,params});
test('bounded pins, explicit release, stale handles and independent candidate lifetime',t=>{
 const p=setup(t),old=p.pin(),second=p.pin();assert.equal(p.resourceUsage().pins,2);
 assert.throws(()=>p.pin(),e=>e.code==='resource');const c=p.stage(old,[edit(1)]);p.releasePin(old);
 assert.throws(()=>p.run(old,'debit',[600,400,1]),/unknown pinned/);assert.throws(()=>p.releasePin(old),/unknown pinned/);
 const next=p.publish(c);assert.equal(next.generation,2);assert.equal(p.resourceUsage().candidates,0);assert.ok(p.proposalDetails(c).impact);
 assert.throws(()=>p.publish(c),e=>e.code==='conflict');
 const pin=p.pin();assert.equal(p.run(second,'debit',[600,400,1]),599);assert.equal(p.run(pin,'debit',[600,400,1]),599);p.releasePin(second);p.releasePin(pin);assert.equal(p.resourceUsage().pins,0);
});
test('candidate limits checked before heavy work; discard and failed proposal leave capacity available',t=>{
 let calls=0;const p=setup(t,{maxCandidates:1,beforeExecutable:()=>calls++}),pin=p.pin(),c=p.stage(pin,[edit(1)]),before=calls;
 assert.throws(()=>p.stage(pin,[edit(2)]),e=>e.code==='resource');assert.equal(calls,before);p.discardCandidate(c);assert.equal(p.resourceUsage().candidates,0);
 assert.throws(()=>p.publish(c),/unknown candidate/);assert.throws(()=>p.stage(pin,[{...edit(1),certificate:[]}]));
 assert.equal(p.resourceUsage().candidates,0);p.publish(p.stage(pin,[edit(2)]));assert.equal(p.resourceUsage().candidates,0);p.releasePin(pin);
});
test('all agent reads release scoped pin, global proposal limit across sessions, close discards pending',t=>{
 const p=setup(t,{maxPins:1,maxCandidates:1}),a=new AgentSession(p),b=new AgentSession(p);
 for(let i=0;i<100;i++){
  assert.ok(dispatch(a,'head').result);assert.ok(dispatch(a,'inspect',{symbol:'debit'}).result);assert.ok(dispatch(a,'context',{symbol:'debit'}).result);
  assert.ok(dispatch(a,'search',{prefix:'d'}).result);assert.ok(dispatch(a,'run',{symbol:'debit',args:[600,400,1]}).result);
  assert.ok(dispatch(a,'inspect',{symbol:'missing'}).error);assert.equal(p.resourceUsage().pins,0);
 }
 const x=dispatch(a,'propose',{baseGeneration:1,edits:[edit(1)]}).result;assert.ok(x);assert.equal(p.resourceUsage().pins,0);assert.equal(p.resourceUsage().candidates,1);
 assert.equal(dispatch(b,'propose',{baseGeneration:1,edits:[edit(2)]}).error.code,'resource');
 a.close();assert.equal(p.resourceUsage().candidates,0);assert.equal(dispatch(a,'head').error.code,'closed');
 const y=dispatch(b,'propose',{baseGeneration:1,edits:[edit(2)]}).result;assert.ok(y);assert.equal(b.publishApproved(y.proposal,1).generation,2);assert.equal(p.resourceUsage().candidates,0);
 const z=dispatch(b,'propose',{baseGeneration:2,edits:[edit(3)]}).result;assert.ok(z);assert.ok(dispatch(b,'discard',{proposal:z.proposal}).result);assert.equal(p.resourceUsage().candidates,0);b.close();
});
test('explicit state/effect revocation independent of released code pin; project close invalidates all handles',t=>{
 const p=setup(t),pin=p.pin(),s=p.stateSession(pin,{read:['a'],invoke:['move']}),e=p.effectSession(pin,{deliver:['movement']}),a=new AgentSession(p);
 s.invoke(pin,req('a',[0,0]));p.releasePin(pin);assert.equal(s.read(['a']).cells[0].value,599);
 const item=e.claim();assert.ok(item);e.close();assert.throws(()=>e.ack(item.deliveryKey,item.leaseToken),x=>x.code==='closed');s.close();assert.throws(()=>s.read(['a']),x=>x.code==='closed');
 const q=p.pin(),s2=p.stateSession(q,{read:['a'],invoke:['move']}),e2=p.effectSession(q,{deliver:[]}),c=p.stage(q,[edit(1)]);
 p.close();p.close();assert.deepEqual(p.resourceUsage(),{closed:true,pins:0,maxPins:2,candidates:0,maxCandidates:2});
 for(const fn of [()=>p.pin(),()=>p.run(q,'debit',[600,400,1]),()=>p.publish(c),()=>s2.read(['a']),()=>e2.claim()])assert.throws(fn,x=>x.code==='closed');
 assert.equal(dispatch(a,'inspect',{symbol:'debit'}).error.code,'closed');a.close();
});
test('legacy weak handles can still release explicitly and publication keeps only lightweight diagnostics',t=>{
 const p=setup(t,{maxPins:undefined,maxCandidates:undefined}),pin=p.pin(),c=p.stage(pin,[edit(1)]);assert.equal(p.resourceUsage().pins,null);p.publish(c);assert.ok(p.proposalDetails(c).stats);assert.throws(()=>p.publish(c));p.releasePin(pin);
});
