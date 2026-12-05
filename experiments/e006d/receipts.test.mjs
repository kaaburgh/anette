import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {randomBytes} from 'node:crypto';
import {ReceiptAuthority,certificateDigest} from '../e005/receipts.mjs';import {ProofProject} from '../e005/project.mjs';import {MerkleProject} from './merkle-project.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-receipts-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function initialize(r,key,epoch='epoch1'){const p=new MerkleProject(r,{receiptKey:key,receiptEpoch:epoch}),f=fixture(20,5);p.publish(p.bootstrap(f.nodes,f.certificates));return p;}
test('receipts bind exact artifact, certificate, kind, key and epoch; test cannot waive missing proofs',()=>{
 const key=randomBytes(32),a=new ReceiptAuthority(key,'epoch1'),f=fixture(2),p=new ProofProject(f.nodes,{receiptAuthority:a}),c=p.bootstrap;
 const leaf=p.verify(c,id(0),f.certificates[0].certificate).receipt,caller=p.verify(c,id(1),f.certificates[1].certificate).receipt;
 const tr=p.test(c,id(0)).receipt,p2=new ProofProject(f.nodes,{receiptAuthority:new ReceiptAuthority(key,'epoch1')}),b=p2.bootstrap;
 assert.equal(p2.restoreEvidence(b,id(0),'verify',leaf,[['999','0']]),false);
 assert.equal(p2.restoreEvidence(b,id(0),'verify',{...leaf,mac:'0'.repeat(64)},f.certificates[0].certificate),false);
 assert.equal(p2.restoreEvidence(b,id(1),'verify',leaf,f.certificates[1].certificate),false);
 assert.equal(p2.restoreEvidence(b,id(0),'verify',tr,f.certificates[0].certificate),false);
 assert.throws(()=>p2.restoreEvidence(b,id(0),'test',tr),/conditional proofs missing/);
 assert.equal(p2.restoreEvidence(b,id(0),'verify',leaf,f.certificates[0].certificate),true);
 assert.equal(p2.restoreEvidence(b,id(1),'verify',caller,f.certificates[1].certificate),true);
 assert.equal(p2.restoreEvidence(b,id(0),'test',tr),true);
 assert.deepEqual(p2.pending(b),{verify:[],test:[id(1)]});
 for(const authority of [new ReceiptAuthority(key,'epoch2'),new ReceiptAuthority(randomBytes(32),'epoch1')]){const x=new ProofProject(f.nodes,{receiptAuthority:authority});assert.equal(x.restoreEvidence(x.bootstrap,id(0),'verify',leaf,f.certificates[0].certificate),false);}
 const noAuthority=new ProofProject(f.nodes);assert.equal(noAuthority.restoreEvidence(noAuthority.bootstrap,id(0),'verify',leaf,f.certificates[0].certificate),false);
});
test('cold cache receipts skip checks only after authentic complete closure; actual edits still checked',t=>{
 const r=root(t),key=randomBytes(32),p=initialize(r,key),initial=p.pin();assert.equal(p.stats.proofChecks,20);assert.equal(p.stats.testChecks,20);p.close();
 const q=new MerkleProject(r,{receiptKey:key,receiptEpoch:'epoch1'});const pin=q.pin();assert.equal(pin.root,initial.root);assert.equal(q.stats.receiptHits,40);assert.equal(q.stats.proofChecks,0);assert.equal(q.stats.testChecks,0);assert.equal(q.run(pin,id(1),[5]),6);
 const v=q.publish(q.stage(pin,[edit(100)]));assert.equal(q.stats.proofChecks,1);assert.equal(q.stats.testChecks,5);assert.throws(()=>q.stage(q.pin(),[{...edit(100),certificate:[['999','0']]}]),/certificate/);q.close();
 const z=new MerkleProject(r,{receiptKey:key,receiptEpoch:'epoch1'});t.after(()=>z.close());assert.equal(z.pin().root,v.root);assert.equal(z.stats.receiptHits,40);assert.equal(z.stats.proofChecks,0);assert.equal(z.stats.testChecks,0);
 z.audit();assert.equal(z.stats.proofChecks,20);assert.equal(z.stats.testChecks,20);
});
test('corrupt/missing receipts are cache misses, repaired only by actual verification',t=>{
 const r=root(t),key=randomBytes(32),p=initialize(r,key);p.close();
 const db=new DatabaseSync(path.join(r,'merkle.sqlite'));db.exec("UPDATE evidence SET mac='bad' WHERE kind='verify'; DELETE FROM evidence WHERE kind='test';");db.close();
 const q=new MerkleProject(r,{receiptKey:key,receiptEpoch:'epoch1'});q.pin();assert.equal(q.stats.receiptHits,0);assert.equal(q.stats.receiptMisses,40);assert.equal(q.stats.proofChecks,20);assert.equal(q.stats.testChecks,20);q.close();
 const z=new MerkleProject(r,{receiptKey:key,receiptEpoch:'epoch1'});t.after(()=>z.close());z.pin();assert.equal(z.stats.receiptHits,40);assert.equal(z.stats.proofChecks,0);
});
test('epoch and key rotation invalidate persisted cache; full replay remains available',t=>{
 const r=root(t),key=randomBytes(32),p=initialize(r,key);p.close();
 for(const [k,e] of [[key,'epoch2'],[randomBytes(32),'epoch2']]){const q=new MerkleProject(r,{receiptKey:k,receiptEpoch:e});q.pin();assert.equal(q.stats.receiptHits,0);assert.equal(q.stats.proofChecks,20);assert.equal(q.stats.testChecks,20);q.close();}
 const q=new MerkleProject(r);t.after(()=>q.close());q.pin();assert.equal(q.stats.receiptHits,0);assert.equal(q.stats.proofChecks,20);assert.equal(q.stats.testChecks,20);
});
