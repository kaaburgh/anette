import test from 'node:test';import assert from 'node:assert/strict';import {ProofProject} from '../e005/project.mjs';import {VerifiedWasmRuntime} from './wasm.mjs';import {checkDevelopment,checkRelease} from './translation.mjs';import {fixture,id} from '../e006/fixtures.mjs';
function setup(){const f=fixture(4,2),p=new ProofProject(f.nodes),c=p.bootstrap;for(const k of p.pending(c).verify)p.verify(c,k,p.derive(c,k));for(const k of p.pending(c).test)p.test(c,k);const v=p.publish(c),rt=new VerifiedWasmRuntime(p),d=rt.development(v),r=rt.release(v),nodes=p.exportVerified(v).map(x=>x.node);return {rt,d,r,nodes};}
test('independent validator accepts real development/release artifacts',()=>{
 const {rt,d,r,nodes}=setup();for(const n of nodes)assert.equal(checkDevelopment(rt.developmentArtifact(d,n.id),n,nodes),true);assert.equal(checkRelease(rt.artifact(r),nodes),true);assert.ok(rt.stats.translationChecks>0);
});
test('valid engine binary with changed arithmetic opcode is rejected',()=>{
 const {rt,d,r,nodes}=setup(),leaf=nodes.find(n=>n.id===id(0));
 for(const [b,check] of [[rt.developmentArtifact(d,leaf.id),x=>checkDevelopment(x,leaf,nodes)],[rt.artifact(r),x=>checkRelease(x,nodes)]]){
  const at=b.indexOf(Buffer.from([0x6a,0x21]));assert.ok(at>=0);b[at]=0x6b;assert.ok(WebAssembly.validate(b));assert.throws(()=>check(b),/translation mismatch.*arithmetic opcode/);
 }
});
test('valid engine binary with wrong indirect or direct call target is rejected',()=>{
 const {rt,d,r,nodes}=setup(),caller=nodes.find(n=>n.id===id(1)),b=rt.developmentArtifact(d,caller.id),at=b.indexOf(Buffer.from([0x20,0,0x41,0,0x6a,0x11]));
 assert.ok(at>=0);b[at+3]=2;assert.ok(WebAssembly.validate(b));assert.throws(()=>checkDevelopment(b,caller,nodes),/translation mismatch.*constant/);
 const release=rt.artifact(r),pos=release.indexOf(Buffer.from([0x10,0,0x21]));assert.ok(pos>=0);release[pos+1]=2;assert.ok(WebAssembly.validate(release));assert.throws(()=>checkRelease(release,nodes),/translation mismatch.*callee index/);
});
test('extra valid custom section, truncated module and wrong export rejected',()=>{
 const {rt,d,r,nodes}=setup(),b=rt.artifact(r),extra=Buffer.concat([b,Buffer.from([0,1,0])]);assert.ok(WebAssembly.validate(extra));assert.throws(()=>checkRelease(extra,nodes),/translation mismatch/);
 assert.throws(()=>checkRelease(b.subarray(0,b.length-1),nodes),/translation mismatch/);
 const c=rt.developmentArtifact(d,id(0)),at=c.indexOf(Buffer.from([3,114,117,110,0,0]));assert.ok(at>=0);c[at+1]=120;assert.ok(WebAssembly.validate(c));assert.throws(()=>checkDevelopment(c,nodes[0],nodes),/translation mismatch.*export name/);
});
