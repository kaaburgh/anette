import test from 'node:test';
import assert from 'node:assert/strict';
import {pairedComparisons} from './paired-statistics.mjs';
function rows(){
  return ['a','b','c'].flatMap(task=>[0,1,2].flatMap(rep=>
    ['air','json','wat','rust'].map(format=>({model:'m',task,rep,format,status:'accepted',
      usage:{input:100,output:{air:40,json:60,wat:140,rust:100}[format]}}))));
}
test('paired bootstrap selects cheaper baseline and includes input',()=>{
  const [air,json]=pairedComparisons(rows(),{samples:100});
  assert.equal(air.baseline,'rust');
  assert.ok(Math.abs(air.saving-.3)<1e-12);
  assert.deepEqual(air.saving95,[air.saving,air.saving]);
  assert.deepEqual(air.acceptanceDelta95,[0,0]);
  assert.ok(Math.abs(json.saving-.2)<1e-12);
});
test('failed candidates consume tokens',()=>{
  const r=rows();
  r.filter(x=>x.format==='air'&&x.rep===0).forEach(x=>x.status='public_failed');
  const [air]=pairedComparisons(r,{samples:100});
  assert.ok(Math.abs(air.saving+.05)<1e-12);
  assert.ok(Math.abs(air.acceptanceDelta+1/3)<1e-12);
});
test('incomplete and missing usage cannot support gate',()=>{
  const r=rows();r[0].status='interrupted';
  assert.equal(pairedComparisons(r)[0].reason,'incomplete');
  r[0].status='accepted';r[0].usage.input=null;
  assert.equal(pairedComparisons(r)[0].reason,'missing_usage');
  r[0].usage.input=100;r[0].status='judge_error';
  assert.equal(pairedComparisons(r)[0].reason,'infrastructure_failure');
});
test('no accepted candidates yields undefined savings rather than zero',()=>{
  const r=rows();r.filter(x=>x.format==='air').forEach(x=>x.status='public_failed');
  const [air]=pairedComparisons(r,{samples:100});
  assert.equal(air.saving,null);assert.equal(air.saving95,null);
  assert.equal(air.undefinedSavingDraws,100);
});
