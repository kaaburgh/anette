import test from 'node:test';
import assert from 'node:assert/strict';
import {Runtime} from './runtime.mjs';
test('real Wasm caller remains compiled; snapshot readers stay pinned; rollback',()=>{
  const r=new Runtime(),old=r.active,reader=r.pin();assert.equal(reader(5),16);
  const c=r.stage({transform:2,offset:20});assert.equal(r.pin()(5),16);assert.equal(r.pin(c.id)(5),27);
  r.activate(c);assert.equal(r.pin()(5),27);assert.equal(reader(5),16);assert.equal(r.counts.callerCompiles,1);
  r.rollback(old);assert.equal(r.pin()(5),16);assert.equal(r.pin(c.id)(5),27);
});
test('reject invalid multi-component change before publication or compilation',()=>{
  const r=new Runtime(),before=r.active,counts=r.counts;
  assert.throws(()=>r.stage({transform:123,offset:1.5}),/invalid/);
  assert.throws(()=>r.stage({unknown:2}),/invalid/);assert.equal(r.active,before);assert.deepEqual(r.counts,counts);
});
test('stale candidate rejected and unchanged implementation reused',()=>{
  const r=new Runtime();const a=r.stage({transform:2}),b=r.stage({transform:3});r.activate(a);
  assert.throws(()=>r.activate(b),/stale/);assert.equal(r.pin()(5),17);
  const before=r.counts;const c=r.stage({transform:2});r.activate(c);assert.equal(r.counts.leafCompiles,before.leafCompiles);assert.equal(r.counts.cacheHits,before.cacheHits+1);
});
test('i32 signed LEB and wrapping semantics',()=>{
  const r=new Runtime();r.activate(r.stage({transform:-2147483648,offset:-1}));assert.equal(r.pin()(0),2147483647);
  r.activate(r.stage({transform:2147483647,offset:1}));assert.equal(r.pin()(0),-2147483648);
  assert.throws(()=>r.pin()(1.5),/i32/);
});

test('rollback rejects a staged or stale never-published snapshot', () => {
  const r = new Runtime();
  const original = r.active;
  const a = r.stage({transform: 2});
  const b = r.stage({transform: 3});
  assert.equal(r.pin(b.id)(5), 18); // staging can be tested, not published
  assert.throws(() => r.rollback(b.id), /never published/);
  assert.equal(r.active, original);
  r.activate(a);
  assert.throws(() => r.activate(b), /stale/);
  assert.throws(() => r.rollback(b.id), /never published/);
  assert.equal(r.active, a.id);
  assert.equal(r.pin()(5), 17);
  r.rollback(original);
  assert.equal(r.pin()(5), 16);
  r.rollback(a.id);
  assert.equal(r.pin()(5), 17);
});
