import test from 'node:test';
import assert from 'node:assert/strict';
import {IncrementalGraph} from './incremental.mjs';
import {snapshot,impact} from './graph.mjs';
import {env,node,grouped,randomGraph} from './fixtures.mjs';
const graph=[node('leaf'),node('caller',[{id:'leaf',assumption:'contract'}]),node('root',[{id:'caller',assumption:'contract'}])];
function check(g,before,after,changed){const a=g.export(before),b=g.export(after);const old=impact(snapshot(a),snapshot(b),env);delete old.removed;assert.deepEqual(changed,old);const fresh=new IncrementalGraph(b,env);assert.equal(after.id,fresh.initial.id);for(const n of b)assert.deepEqual(g.inspect(after,n.id),fresh.inspect(fresh.initial,n.id));}
test('local edits, pinned old snapshot, test-only and undo',()=>{
 const g=new IncrementalGraph(graph,env),s=g.initial,r=g.update(s,[{id:'leaf',patch:{implementation:{body:'new'}}}]);
 assert.deepEqual(r.impact,{codegen:['leaf'],verify:['leaf'],test:['caller','leaf','root']});
 check(g,s,r.snapshot,r.impact);assert.equal(g.inspect(s,'leaf').fields.implementation.body,'leaf');
 const t=g.update(r.snapshot,[{id:'leaf',patch:{tests:['new']}}]);assert.deepEqual(t.stats,{visited:1,rewritten:1,edgesScanned:0});check(g,r.snapshot,t.snapshot,t.impact);
 const undo=g.update(t.snapshot,[{id:'leaf',patch:{implementation:{body:'leaf'},tests:['test']}}]);assert.equal(undo.snapshot.id,s.id);
});
test('multi-edit dependency ordering and branch isolation',()=>{
 const g=new IncrementalGraph(graph,env),s=g.initial,a=g.update(s,[{id:'root',patch:{tests:['x']}},{id:'leaf',patch:{contract:'new'}}]),b=g.update(s,[{id:'caller',patch:{implementation:{body:'b'}}}]);
 check(g,s,a.snapshot,a.impact);check(g,s,b.snapshot,b.impact);assert.notEqual(a.snapshot.id,b.snapshot.id);assert.equal(g.inspect(a.snapshot,'caller').fields.implementation.body,'caller');
});
test('differential randomized DAG edits versus original full oracle and fresh Merkle rebuild',()=>{
 for(let seed=1;seed<=8;seed++){const nodes=randomGraph(70,seed),g=new IncrementalGraph(nodes,env);let s=g.initial;for(let i=0;i<12;i++){
 const a='f'+((seed*19+i*7)%70),b='f'+((seed*11+i*13+1)%70),field=['implementation','contract','interface','tests'][i%4];
 const changes=[{id:a,patch:{[field]:{seed,i}}}];if(a!==b)changes.push({id:b,patch:{implementation:{seed,i,b}}});
 const r=g.update(s,changes);check(g,s,r.snapshot,r.impact);s=r.snapshot;
 }}
});
test('bounded affected region, no-op, canonical order',()=>{
 const nodes=grouped(1000,100),g=new IncrementalGraph(nodes,env),r=g.update(g.initial,[{id:'f000000',patch:{implementation:{body:'edited'}}}]);
 assert.equal(r.stats.visited,100);assert.equal(r.impact.test.length,100);assert.equal(g.initial.id,new IncrementalGraph(nodes.slice().reverse(),env).initial.id);
 const noop=g.update(g.initial,[{id:'f000001',patch:{implementation:{body:'f000001'}}}]);assert.equal(noop.stats.visited,1);assert.equal(noop.stats.rewritten,0);assert.equal(noop.snapshot.id,g.initial.id);
});
test('invalid input, topology changes, foreign handles, rejected edits leave state intact',()=>{
 assert.throws(()=>new IncrementalGraph([node('a',[{id:'b',assumption:'contract'}])],env),/dependency/);
 assert.throws(()=>new IncrementalGraph([node('a',[{id:'a',assumption:'contract'}])],env),/cycle/);
 assert.throws(()=>new IncrementalGraph(graph,{}),/environment/);
 const g=new IncrementalGraph(graph,env),s=g.initial;assert.throws(()=>g.update(s,[{id:'leaf',patch:{dependencies:[]}}]),/topology/);
 assert.throws(()=>g.update(s,[{id:'leaf',patch:{tests:[]}}, {id:'unknown',patch:{tests:[]}}]),/unknown/);
 assert.throws(()=>g.update(s,[{id:'leaf',patch:{tests:[]}}, {id:'leaf',patch:{tests:[]}}]),/duplicate/);
 assert.throws(()=>g.update({...s},[]),/foreign/);assert.throws(()=>g.inspect(s,'leaf').fields.implementation.body='bad');
 assert.equal(g.inspect(s,'leaf').fields.implementation.body,'leaf');
});
test('iterative DAG initialization and update handles deep chain',()=>{
 const nodes=Array.from({length:3000},(_,i)=>node('c'+i,i?[{id:'c'+(i-1),assumption:'contract'}]:[])),g=new IncrementalGraph(nodes,env);
 const r=g.update(g.initial,[{id:'c0',patch:{implementation:{body:'edit'}}}]);assert.equal(r.stats.visited,3000);assert.equal(r.impact.codegen.length,1);assert.equal(r.impact.test.length,3000);
});

test('batched Merkle update across non-power-of-two tree and overlapping dependency frontiers', () => {
  const nodes = randomGraph(127, 39);
  const g = new IncrementalGraph(nodes, env);
  const base = g.initial;
  const edits = nodes.filter((_, i) => i % 3 === 0).map(n => ({
    id: n.id,
    patch: {implementation: {body: 'new-' + n.id}, contract: {v: n.id}},
  }));
  const r = g.update(base, edits);
  check(g, base, r.snapshot, r.impact);
  const reversed = g.update(base, [...edits].reverse());
  assert.equal(reversed.snapshot.id, r.snapshot.id);
  assert.deepEqual(reversed.impact, r.impact);
  const fresh = new IncrementalGraph(nodes, env);
  assert.deepEqual(g.export(base), fresh.export(fresh.initial));
});
