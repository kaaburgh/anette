import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';import {AgentSession} from './agent-api.mjs';
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-api-')),p=new MerkleProject(root),f=fixture(20,5);p.publish(p.bootstrap(f.nodes,f.certificates));t.after(()=>{p.close();fs.rmSync(root,{recursive:true,force:true});});return {root,p};}
const req=(api,method,params={})=>api.dispatch({id:1,method,params});
function result(api,method,params={}){const r=req(api,method,params);assert.ok(r.result,JSON.stringify(r));return r.result;}
test('stable context package omits dependency implementation and survives equivalent callee edit',t=>{
 const {p}=setup(t),api=new AgentSession(p),target=id(1),leaf=id(0),ctx=result(api,'context',{symbol:target}),leafCtx=result(api,'context',{symbol:leaf});
 assert.equal(ctx.payload.dependencies.length,1);assert.deepEqual(Object.keys(ctx.payload.dependencies[0]).sort(),['assumption','contract','id','interface']);
 const proposal=result(api,'propose',{baseGeneration:1,edits:[edit(100)]});assert.equal(proposal.status,'verified_and_tested');assert.deepEqual(proposal.impact.verify,[leaf]);assert.equal(proposal.impact.test.length,5);assert.equal(p.head(),1);
 assert.equal(req(api,'publish',{proposal:proposal.proposal,expectedGeneration:1}).error.code,'forbidden');
 api.publishApproved(proposal.proposal,1);const after=result(api,'context',{symbol:target});assert.equal(after.digest,ctx.digest);assert.deepEqual(after.payload,ctx.payload);assert.notEqual(after.snapshot,ctx.snapshot);assert.notEqual(result(api,'context',{symbol:leaf}).digest,leafCtx.digest);
 assert.deepEqual(result(api,'context',{symbol:target,generation:1}),ctx);
 assert.equal(result(api,'run',{symbol:target,args:[5]}).value,6);
});
test('prefix pagination, independent changes, validation and structured conflict',t=>{
 const {p}=setup(t),api=new AgentSession(p,{allowPublish:true}),a=result(api,'search',{prefix:'f0000',limit:3}),b=result(api,'search',{prefix:'f0000',limit:3,after:a.next});
 assert.deepEqual(a.ids,[id(0),id(1),id(2)]);assert.deepEqual(b.ids,[id(3),id(4),id(5)]);
 const first=result(api,'context',{symbol:id(1)}),x=result(api,'propose',{baseGeneration:1,edits:[edit(100,5)]}),y=result(api,'propose',{baseGeneration:1,edits:[edit(101,10)]});
 result(api,'publish',{proposal:x.proposal,expectedGeneration:1});assert.equal(result(api,'context',{symbol:id(1)}).digest,first.digest);
 assert.equal(req(api,'publish',{proposal:y.proposal,expectedGeneration:1}).error.code,'conflict');assert.equal(req(api,'propose',{baseGeneration:1,edits:[edit(102)]}).error.code,'conflict');
 const bad=req(api,'propose',{baseGeneration:2,edits:[{...edit(100),certificate:[['999','0']]}]});assert.equal(bad.error.code,'certificate');assert.equal(p.head(),2);
 assert.equal(req(api,'propose',{baseGeneration:2,edits:[{...edit(100),contract:{}}]}).error.code,'invalid_or_failed');
 result(api,'discard',{proposal:y.proposal});assert.equal(req(api,'discard',{proposal:y.proposal}).error.code,'invalid_or_failed');
});
test('bounded proposals, malformed methods and no implicit publication',t=>{
 const {p}=setup(t),api=new AgentSession(p,{maxCandidates:1}),x=result(api,'propose',{baseGeneration:1,edits:[edit(100)]});assert.equal(req(api,'propose',{baseGeneration:1,edits:[edit(101)]}).error.code,'invalid_or_failed');
 result(api,'discard',{proposal:x.proposal});assert.equal(p.head(),1);assert.equal(req(api,'bad').error.code,'method_not_found');assert.equal(api.dispatch({method:'head',params:{}}).error.code,'invalid_request');assert.equal(req(api,'context',{symbol:'../bad'}).error.code,'invalid_or_failed');
});
test('actual JSON-lines subprocess protocol with persisted project',t=>{
 const {root}=setup(t),cli=fileURLToPath(new URL('./serve.mjs',import.meta.url)),input=[{id:'a',method:'head',params:{}},{id:'b',method:'context',params:{symbol:id(1)}},{id:'c',method:'run',params:{symbol:id(1),args:[5]}}].map(x=>JSON.stringify(x)).join('\n')+'\nnot-json\n';
 const r=spawnSync(process.execPath,[cli,'--root',root],{input,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);const out=r.stdout.trim().split('\n').map(JSON.parse);assert.equal(out.length,4);assert.equal(out[0].result.generation,1);assert.equal(out[1].result.payload.target.id,id(1));assert.equal(out[2].result.value,6);assert.equal(out[3].error.code,'invalid_request');
});
