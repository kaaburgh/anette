import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';import {spawnSync,fork} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';import {Conflict} from '../e006/durable.mjs';import {emitComponent} from '../e007/wasm.mjs';import {checkComponent} from '../e007/translation.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-component-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r,n=20,g=5,opts={}){const p=new MerkleProject(r,{executable:'components',...opts}),f=fixture(n,g);p.publish(p.bootstrap(f.nodes,f.certificates));return p;}
test('sparse edit recompiles one module, relinks and tests exactly its calling closure',t=>{
 const r=root(t),p=init(r);t.after(()=>p.close());const old=p.pin(),a=p.componentArtifact(old,id(0)),caller=p.componentArtifact(old,id(1)),unrelated=p.componentArtifact(old,id(5)),before=p.storage();
 const c=p.stage(old,[edit(100)]),d=p.proposalDetails(c);assert.deepEqual(d.executable,{compiled:1,linked:5,tested:15});
 assert.equal(p.head(),1);assert.deepEqual(p.storage(),before);
 const v=p.publish(c),pin=p.pin();assert.equal(v.generation,2);assert.notEqual(p.componentArtifact(pin,id(0)).ref,a.ref);assert.equal(p.componentArtifact(pin,id(1)).ref,caller.ref);assert.equal(p.componentArtifact(pin,id(5)).ref,unrelated.ref);
 assert.ok(v.newObjects<=8);assert.ok(v.newBytes<4000);
 for(const version of [old,pin])for(let i=0;i<20;i++)for(const x of [0,5,100])assert.equal(p.run(version,id(i),[x]),p.runInterpreter(version,id(i),[x]));
 assert.throws(()=>p.run(pin,id(0),[101]),e=>e.code==='precondition');
 const noop=p.stage(pin,[edit(100)]);assert.deepEqual(p.proposalDetails(noop).executable,{compiled:0,linked:0,tested:0});assert.equal(p.publish(noop).newObjects,0);
});
test('cold recovery validates persisted components and rollback preserves exact artifact identities',t=>{
 const r=root(t),p=init(r),old=p.pin(),orig=p.componentArtifact(old,id(0));const a=p.stage(old,[edit(100)]),b=p.stage(old,[edit(101)]);const v=p.publish(a);
 assert.throws(()=>p.publish(b),e=>e instanceof Conflict);const changed=p.componentArtifact(p.pin(),id(0));p.close();
 assert.throws(()=>new MerkleProject(r),/policy\/version/);assert.throws(()=>new MerkleProject(r,{executable:true}),/policy\/version/);
 const q=new MerkleProject(r,{executable:'components'});t.after(()=>q.close());assert.equal(q.pin().root,v.root);assert.deepEqual(q.componentArtifact(q.pin(),id(0)),changed);assert.equal(q.run(q.pin(),id(1),[5]),6);
 const rb=q.rollback(1,2);assert.equal(rb.root,old.root);assert.deepEqual(q.componentArtifact(q.pin(),id(0)),orig);assert.equal(q.run(q.pin(),id(1),[5]),6);q.audit();
});
test('changed executable preparation failure and invalid certificates cannot publish',t=>{
 let fail=false;const p=init(root(t),20,5,{beforeExecutable:()=>{if(fail)throw Error('injected executable failure');}});t.after(()=>p.close());const old=p.pin(),s=p.storage();fail=true;
 assert.throws(()=>p.stage(old,[edit(100)]),/injected/);assert.deepEqual(p.storage(),s);assert.equal(p.head(),1);fail=false;
 assert.throws(()=>p.stage(old,[{...edit(100),certificate:[['999','0']]}]),/certificate/);assert.equal(p.run(old,id(1),[5]),6);
});
test('independent import checker rejects valid module with wrong symbol or instruction',()=>{
 const f=fixture(2),read=id=>f.nodes.find(n=>n.id===id),caller=f.nodes[1],b=emitComponent(caller,read);
 assert.equal(checkComponent(b,caller,read),true);assert.equal(WebAssembly.validate(b),true);
 const wrong=Buffer.from(b),i=wrong.indexOf(Buffer.from(id(0)));assert.ok(i>=0);wrong[i+id(0).length-1]=49;
 assert.equal(WebAssembly.validate(wrong),true);assert.throws(()=>checkComponent(wrong,caller,read),/translation mismatch/);
 const leaf=f.nodes[0],x=emitComponent(leaf,read),pos=x.indexOf(Buffer.from([0x6a,0x21]));assert.ok(pos>=0);const changed=Buffer.from(x);changed[pos]=0x6b;
 assert.equal(WebAssembly.validate(changed),true);assert.throws(()=>checkComponent(changed,leaf,read),/translation mismatch/);
});
function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';return JSON.stringify(x);}
test('valid wrong binary under correct claimed key and new valid root fails cold recovery',t=>{
 const r=root(t),p=init(r,2,100),old=p.pin(),original=p.componentArtifact(old,id(0)),v=p.publish(p.stage(old,[edit(100)])),now=p.componentArtifact(p.pin(),id(0));p.close();
 const db=new DatabaseSync(path.join(r,'merkle.sqlite'));
 const read=h=>JSON.parse(Buffer.from(db.prepare('SELECT payload FROM objects WHERE digest=?').get(h).payload).toString());
 const put=o=>{const b=Buffer.from(canonical(o)),h=createHash('sha256').update(b).digest('hex');db.prepare('INSERT OR IGNORE INTO objects VALUES(?,?)').run(h,b);return h;};
 const rootObj=read(v.root),tree=read(rootObj.tree),leaf=read(tree.left),artifact=read(now.ref);
 artifact.bytes=original.bytes.toString('base64');artifact.binaryDigest=createHash('sha256').update(original.bytes).digest('hex');
 assert.notEqual(original.ref,now.ref);leaf.artifact=put(artifact);tree.left=put(leaf);rootObj.tree=put(tree);const corruptRoot=put(rootObj);
 db.prepare('UPDATE revisions SET root=? WHERE generation=2').run(corruptRoot);db.close();
 const q=new MerkleProject(r,{executable:'components'});t.after(()=>q.close());assert.throws(()=>q.pin(2),/translation mismatch/);assert.equal(q.run(q.pin(1),id(1),[5]),6);
});
for(const phase of ['inside','after'])test('SIGKILL '+phase+' transaction retains atomic component artifacts',t=>{
 const r=root(t),p=init(r),old=p.pin(),before=p.storage();p.close();
 const w=spawnSync(process.execPath,[fileURLToPath(new URL('./worker.mjs',import.meta.url)),r,phase,'100'],{timeout:30000,encoding:'utf8'});assert.equal(w.signal,'SIGKILL',w.stderr);
 const q=new MerkleProject(r,{executable:'components'});t.after(()=>q.close());const g=phase==='inside'?1:2;assert.equal(q.head(),g);assert.equal(q.history().length,g);assert.equal(q.run(q.pin(),id(1),[5]),6);
 if(g===1){assert.deepEqual(q.storage(),before);assert.equal(q.pin().root,old.root);}else{assert.notEqual(q.pin().root,old.root);assert.ok(q.storage().objects>before.objects);}
 q.audit();
});
test('competing real processes publish only one component closure',async t=>{
 const r=root(t),p=init(r);t.after(()=>p.close());const old=p.pin(),worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));
 function start(k){const child=fork(worker,[r,'compete',String(k)],{stdio:['ignore','ignore','pipe','ipc']});t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});let error='';child.stderr.on('data',d=>error+=d);const messages=[],waiters=[];child.on('message',m=>{if(waiters.length)waiters.shift()(m);else messages.push(m);});const next=()=>messages.length?Promise.resolve(messages.shift()):new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('worker timeout '+error)),30000);waiters.push(m=>{clearTimeout(timer);resolve(m);});});return {child,next};}
 const a=start(100),b=start(101);for(const m of await Promise.all([a.next(),b.next()]))assert.equal(m.kind,'ready');a.child.send('go');b.child.send('go');
 const res=await Promise.all([a.next(),b.next()]);assert.equal(res.filter(x=>x.kind==='result').length,1);assert.equal(res.filter(x=>x.code==='conflict').length,1);assert.equal(p.head(),2);assert.equal(p.run(old,id(1),[5]),6);assert.equal(p.run(p.pin(),id(1),[5]),6);p.audit();
});
test('multi-level diamond and multi-edit link new dependencies exactly once',t=>{
 const f=fixture(4,1),base=f.nodes[0];for(let i=1;i<4;i++){const deps=i===3?[id(1),id(2)]:[id(0)];f.nodes[i]={...base,id:id(i),contract:{inputs:[[0,100]],affine:[String(i===3?2:1),String(i===3?2:1)],output:[i===3?2:1,i===3?202:101]},implementation:i===3?{ops:[{op:'call',callee:id(1),args:[0]},{op:'call',callee:id(2),args:[0]},{op:'add',args:[1,2]}],result:3}:{ops:[{op:'call',callee:id(0),args:[0]}],result:1},dependencies:deps.map(id=>({id,assumption:'contract'})),tests:[{args:[5],expected:i===3?12:6}]};f.certificates[i]={id:id(i),certificate:i===3?[['1','1'],['1','1'],['2','2']]:[['1','1']]};}
 const p=new MerkleProject(root(t),{executable:'components'});t.after(()=>p.close());p.publish(p.bootstrap(f.nodes,f.certificates));const old=p.pin();
 const c=p.stage(old,[edit(100)]);assert.deepEqual(p.proposalDetails(c).executable,{compiled:1,linked:4,tested:6});p.publish(c);
 for(const pin of [old,p.pin()])for(const x of [0,1,100])assert.equal(p.run(pin,id(3),[x]),2*x+2);
});
