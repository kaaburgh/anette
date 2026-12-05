// End-to-end mock API + actual isolated Docker judge. Fixtures, NOT LLM output.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import http from 'node:http';import {spawn,spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';import assert from 'node:assert/strict';import {getTask} from './tasks.mjs';import {compile} from './ir.mjs';import {makePrompt,formats} from './prompt.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-trial-mock-')),plan=path.join(root,'plan.jsonl'),out=path.join(root,'out'),task=getTask('mix'),c=compile(task.ir,task.params.length),answers={air:task.ir,json:c.json,wat:c.wat,rust:task.rust};
const rows=formats.map((format,i)=>({trialId:'t'+String(i).padStart(5,'0'),model:'mock-fixture',task:'mix',rep:0,format,prompt:makePrompt('mix',format)}));fs.writeFileSync(plan,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
let calls=0;
const server=http.createServer(async(req,res)=>{let b='';for await(const x of req)b+=x;const payload=JSON.parse(b),r=rows.find(r=>r.prompt===payload.messages[0].content);if(!r){res.statusCode=400;res.end();return;}calls++;
 res.setHeader('content-type','application/json');res.end(JSON.stringify({model:'mock-fixture',choices:[{finish_reason:'stop',message:{content:answers[r.format]}}],usage:{prompt_tokens:100,completion_tokens:20,total_tokens:120}}));});
function exec(args){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,args,{stdio:['ignore','pipe','pipe']});let stdout='',stderr='';p.stdout.on('data',d=>stdout+=d);p.stderr.on('data',d=>stderr+=d);p.on('error',reject);p.on('close',code=>code===0?resolve(stdout):reject(Error(stderr+'\n'+stdout)));});}
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const cli=fileURLToPath(new URL('./run-trials.mjs',import.meta.url)),args=[cli,'--plan',plan,'--out',out,'--endpoint','http://127.0.0.1:'+server.address().port+'/v1','--holdout-seed','123456','--allow-local-judge','--max-trials','2'];
 await exec(args);assert.equal(calls,2);await exec([...args,'--resume']);assert.equal(calls,4);await exec([...args,'--resume']);assert.equal(calls,4);
 for(const r of rows){const result=JSON.parse(fs.readFileSync(path.join(out,r.trialId,'result.json'),'utf8'));assert.equal(result.status,'accepted',JSON.stringify(result));assert.equal(result.usage.total,120);}
 const report=JSON.parse(await exec([fileURLToPath(new URL('./summarize-trials.mjs',import.meta.url)),out]));assert.equal(report.metrics.length,4);assert.equal(report.paired['mock-fixture'].allAccepted,1);assert.ok(report.metrics.every(x=>x.tokensPerAccepted===120));
 console.log('mock API + actual Docker candidate judge: all four formats accepted, resume does not repeat completed requests; not model evidence');
}finally{server.close();fs.rmSync(root,{recursive:true,force:true});}
