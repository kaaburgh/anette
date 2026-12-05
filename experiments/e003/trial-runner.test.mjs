import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {makePrompt,formats} from './prompt.mjs';import {validatePlan,normalizeEndpoint,normalizeUsage,makeClient,runTrial,unwrapFence} from './trial-runner.mjs';
const row={trialId:'t00000',model:'fixture',task:'mix',rep:0,format:'air',prompt:makePrompt('mix','air')};
test('plan must contain paired blocks and exact public prompts',()=>{
 const rows=formats.map((format,i)=>({...row,trialId:'t'+String(i).padStart(5,'0'),format,prompt:makePrompt('mix',format)}));assert.equal(validatePlan(rows).length,4);assert.throws(()=>validatePlan(rows.slice(1)),/unpaired/);assert.throws(()=>validatePlan(rows.map(r=>({...r,prompt:r.prompt+' secret'}))),/invalid/);
});
test('local endpoint default, explicit secure remote only, usage not double counted',()=>{
 assert.equal(normalizeEndpoint('http://127.0.0.1:1234/v1'),'http://127.0.0.1:1234/v1/chat/completions');assert.throws(()=>normalizeEndpoint('https://example.com/v1'),/allow-remote/);assert.throws(()=>normalizeEndpoint('http://example.com/v1',true),/HTTPS/);
 assert.deepEqual(normalizeUsage({prompt_tokens:100,completion_tokens:50,prompt_tokens_details:{cached_tokens:30},completion_tokens_details:{reasoning_tokens:20}}),{input:100,output:50,cached:30,reasoning:20,total:150});assert.equal(normalizeUsage({}).total,null);
});
test('public repair only, holdout evaluated once and never fed back',async()=>{
 const seen=[],kinds=[],attempts=[];const usage=normalizeUsage({prompt_tokens:10,completion_tokens:5,total_tokens:15});
 const r=await runTrial(row,{complete:async(model,messages)=>{seen.push(messages);return {status:'completed',source:seen.length===1?'wrong':'correct',usage,wallMs:1};},judge:async(source,kind)=>{kinds.push(kind);return kind==='holdout'?{status:'failed',counterexample:{secret:1}}:source==='wrong'?{status:'failed',counterexample:{args:[1],expected:2,actual:3}}:{status:'passed'};},onAttempt:a=>attempts.push(a)});
 assert.equal(r.status,'holdout_failed');assert.deepEqual(kinds,['public','public','holdout']);assert.equal(seen.length,2);assert.equal(seen[0].length,1);assert.match(seen[1][2].content,/expected/);assert.ok(!JSON.stringify(seen).includes('secret'));assert.equal(r.usage.total,30);assert.deepEqual(r.holdout,{status:'failed'});
});
test('provider and judge infrastructure errors stop without hidden retries',async()=>{
 let calls=0;const r=await runTrial(row,{complete:async()=>{calls++;return {status:'provider_error',code:'timeout',wallMs:1};},judge:async()=>{throw Error('unexpected judge');}});
 assert.equal(r.status,'provider_error');assert.equal(calls,1);assert.equal(r.usage.total,null);assert.equal(r.usage.totalMissing,1);
 const j=await runTrial(row,{complete:async()=>({status:'completed',source:'x',usage:normalizeUsage({prompt_tokens:1,completion_tokens:1})}),judge:async()=>({status:'runner_error'})});assert.equal(j.status,'judge_error');assert.equal(j.attempts.length,1);
});
test('actual HTTP client sends explicit settings, preserves provider usage and no hidden request data',async t=>{
 const seen=[];const server=http.createServer(async(req,res)=>{let b='';for await(const x of req)b+=x;seen.push({path:req.url,auth:req.headers.authorization,body:JSON.parse(b)});res.setHeader('content-type','application/json');res.end(JSON.stringify({id:'mock-id',model:'resolved',choices:[{finish_reason:'stop',message:{content:'(fn (x k) x)'}}],usage:{prompt_tokens:100,completion_tokens:20,total_tokens:120,prompt_tokens_details:{cached_tokens:50}}}));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
 const endpoint=normalizeEndpoint('http://127.0.0.1:'+server.address().port+'/v1'),c=makeClient({endpoint,key:'mock-key',maxTokens:123,tokenField:'max_completion_tokens',temperature:0,reasoningEffort:'low',timeoutMs:10000});
 const r=await c('fixture',[{role:'user',content:'public task'}]);assert.equal(r.status,'completed');assert.equal(r.resolvedModel,'resolved');assert.equal(r.usage.total,120);assert.equal(r.usage.cached,50);
 assert.deepEqual(seen,[{path:'/v1/chat/completions',auth:'Bearer mock-key',body:{model:'fixture',messages:[{role:'user',content:'public task'}],max_completion_tokens:123,temperature:0,reasoning_effort:'low'}}]);
});

import {trialVectors,getTask} from './tasks.mjs';

test('candidate timeout consumes a repair and is not infrastructure failure', async () => {
  let calls = 0;
  const r = await runTrial(row, {
    complete: async () => ({status: 'completed', source: ++calls === 1 ? 'loop' : 'finite'}),
    judge: async source => source === 'loop' ? {status: 'rejected', code: 'timeout'} : {status: 'passed'},
    repairs: 1,
  });
  assert.equal(r.status, 'accepted');
  assert.equal(calls, 2);
  assert.equal(r.attempts[0].public.code, 'timeout');
});
test('optional envelope adapter preserves raw response and refuses ambiguous blocks', async () => {
  const tick = String.fromCharCode(96).repeat(3);
  const raw = tick + 'air\n(fn (x k) x)\n' + tick;
  const rawAnswers = [];
  const judged = [];
  const r = await runTrial(row, {
    complete: async () => ({status: 'completed', source: raw}),
    judge: async source => { judged.push(source); return {status: 'passed'}; },
    onAttempt: (meta, source) => rawAnswers.push(source),
    acceptFence: true,
  });
  assert.equal(r.status, 'accepted');
  assert.deepEqual(rawAnswers, [raw]);
  assert.deepEqual(judged, ['(fn (x k) x)', '(fn (x k) x)']);
  assert.equal(r.attempts[0].envelopeRemoved, true);
  assert.equal(unwrapFence(raw + '\n' + raw), raw + '\n' + raw);
  assert.equal(unwrapFence('prose\n' + raw), 'prose\n' + raw);
});
test('trial holdout adds seed-dependent boundary probes without changing public examples', () => {
  const task = getTask('clamp_signed');
  const a = trialVectors(task, 101, 'holdout');
  assert.deepEqual(a, trialVectors(task, 101, 'holdout'));
  assert.notDeepEqual(a, trialVectors(task, 102, 'holdout'));
  const publicKeys = new Set(trialVectors(task, 101, 'public').map(x => x.args.join(',')));
  assert.ok(a.every(x => !publicKeys.has(x.args.join(','))));
  assert.ok(a.length > 2400);
  assert.throws(() => trialVectors(task, undefined, 'holdout'), /seed/);
});
