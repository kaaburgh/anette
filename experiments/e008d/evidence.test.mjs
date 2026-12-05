import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {ProofProject} from '../e005/project.mjs';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,edit} from '../e006/fixtures.mjs';
test('one-entry reusable cache cannot evict current candidate obligations or inherited evidence',()=>{
 const f=fixture(20,5),p=new ProofProject(f.nodes,{maxEvidenceEntries:1}),c=p.bootstrap;
 for(const x of f.certificates)p.verify(c,x.id,x.certificate);
 assert.equal(p.evidenceUsage.proofs,1);assert.deepEqual(p.pending(c).verify,[]);
 for(const n of f.nodes)assert.equal(p.test(c,n.id).status,'passed');
 assert.deepEqual(p.pendingFull(c),{verify:[],test:[]});const v=p.publish(c);
 const {candidate,impact}=p.stage(v,[{id:edit(100).id,implementation:edit(100).implementation}]);
 assert.deepEqual(p.pendingFull(candidate),p.pending(candidate));
 for(const id of impact.verify)p.verify(candidate,id,p.derive(candidate,id));
 for(const id of impact.test)assert.equal(p.test(candidate,id).status,'passed');
 assert.deepEqual(p.pendingFull(candidate),{verify:[],test:[]});const next=p.publish(candidate);assert.equal(p.run(next,f.nodes[1].id,[5]),6);assert.deepEqual(p.evidenceUsage,{proofs:1,tests:1,maxEntriesPerKind:1});
});
test('bounded durable cache across many edits, discards, old pins and cold replay',t=>{
 const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-evidence-cap-'));let p=new MerkleProject(r,{executable:'components',maxPins:2,maxCandidates:2,maxEvidenceEntries:2});t.after(()=>{p.close();fs.rmSync(r,{recursive:true,force:true});});const f=fixture(20,5);p.publish(p.bootstrap(f.nodes,f.certificates));const old=p.pin();
 for(let i=0;i<50;i++){
  const pin=p.pin(),c=p.stage(pin,[edit(100+i)]);if(i%2)p.publish(c);else p.discardCandidate(c);p.releasePin(pin);
  assert.ok(p.evidenceUsage(old).proofs<=2);assert.ok(p.evidenceUsage(old).tests<=2);assert.equal(p.resourceUsage().candidates,0);
 }
 const head=p.pin();assert.equal(head.generation,26);assert.equal(p.run(head,f.nodes[1].id,[5]),6);assert.equal(p.run(old,f.nodes[1].id,[5]),6);p.close();
 p=new MerkleProject(r,{executable:'components',maxPins:2,maxCandidates:2,maxEvidenceEntries:1});const q=p.pin();assert.equal(q.root,head.root);assert.equal(p.run(q,f.nodes[1].id,[5]),6);assert.deepEqual(p.evidenceUsage(q),{proofs:1,tests:1,maxEntriesPerKind:1});p.audit();p.releasePin(q);
});
