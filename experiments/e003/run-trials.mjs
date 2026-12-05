import fs from 'node:fs';import path from 'node:path';import {parseArgs} from 'node:util';import {fileURLToPath} from 'node:url';import {createHash,randomUUID} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {validatePlan,normalizeEndpoint,makeClient,runTrial} from './trial-runner.mjs';
const {values:v}=parseArgs({options:{plan:{type:'string'},out:{type:'string'},endpoint:{type:'string'},'allow-remote':{type:'boolean'},'allow-local-judge':{type:'boolean'},'accept-fence':{type:'boolean'},'judge-command':{type:'string'},resume:{type:'boolean'},'max-trials':{type:'string'},'max-tokens':{type:'string',default:'2048'},'token-field':{type:'string',default:'max_tokens'},temperature:{type:'string'},'reasoning-effort':{type:'string'},repairs:{type:'string',default:'2'},'timeout-ms':{type:'string',default:'120000'},'holdout-seed':{type:'string'}}});
function int(s,min,max){if(typeof s!=='string'||!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)<min||Number(s)>max)throw Error('invalid integer option');return Number(s);}
if(!v.plan||!v.out||!v.endpoint||!v['holdout-seed'])throw Error('required: --plan --out --endpoint --holdout-seed and explicit judge choice');
if(Boolean(v['allow-local-judge'])===Boolean(v['judge-command']))throw Error('choose exactly one: --allow-local-judge (disposable worker only) or --judge-command');
const endpoint=normalizeEndpoint(v.endpoint,v['allow-remote']),local= ['127.0.0.1','localhost','[::1]'].includes(new URL(endpoint).hostname);
if(!local&&!v['max-trials'])throw Error('remote endpoint requires explicit --max-trials to bound requests');
const planText=fs.readFileSync(v.plan,'utf8'),rows=validatePlan(planText.split(/\r?\n/).filter(l=>l.trim()).map(JSON.parse)),out=path.resolve(v.out);
const maxTrials=v['max-trials']?int(v['max-trials'],1,rows.length):rows.length;
const maxTokens=int(v['max-tokens'],1,131072),repairs=int(v.repairs,0,5),timeoutMs=int(v['timeout-ms'],1000,900000),holdoutSeed=int(v['holdout-seed'],1,4294967295);
const temperature=v.temperature===undefined?undefined:Number(v.temperature);if(temperature!==undefined&&(!Number.isFinite(temperature)||temperature<0||temperature>2))throw Error('invalid temperature');
if(v['reasoning-effort']!==undefined&&!/^[a-zA-Z0-9_-]{1,32}$/.test(v['reasoning-effort']))throw Error('invalid reasoning effort');
if(!['max_tokens','max_completion_tokens'].includes(v['token-field']))throw Error('invalid token field');
const defaultJudge=fileURLToPath(new URL('./judge-candidate.mjs',import.meta.url));
const config={version:2,acceptFence:v['accept-fence']===true,planSha256:createHash('sha256').update(planText).digest('hex'),endpoint,maxTokens,tokenField:v['token-field'],temperature:temperature??null,reasoningEffort:v['reasoning-effort']??null,repairs,timeoutMs,holdoutSeed,judge:v['judge-command']?path.resolve(v['judge-command']):'local-docker',judgeImage:process.env.ANETTE_JUDGE_IMAGE||'anette-e003-judge:local'};
function atomic(file,obj){const tmp=file+'.tmp-'+randomUUID();fs.writeFileSync(tmp,JSON.stringify(obj,null,2)+'\n',{mode:0o600,flag:'wx'});fs.renameSync(tmp,file);}
if(v.resume){
 if(JSON.stringify(JSON.parse(fs.readFileSync(path.join(out,'config.json'),'utf8')))!==JSON.stringify(config))throw Error('resume config/plan mismatch');
}else{
 fs.mkdirSync(out,{mode:0o700});atomic(path.join(out,'config.json'),config);fs.writeFileSync(path.join(out,'plan.jsonl'),planText,{mode:0o600,flag:'wx'});
}
const complete=makeClient({endpoint,key:process.env.ANETTE_MODEL_API_KEY,maxTokens,tokenField:v['token-field'],temperature,reasoningEffort:v['reasoning-effort'],timeoutMs});
let started=0;
for(const row of rows){
 const dir=path.join(out,row.trialId),resultFile=path.join(dir,'result.json');
 if(fs.existsSync(resultFile))continue;
 if(fs.existsSync(dir)){
  // An interrupted request may have incurred tokens/cost. Never automatically repeat it.
  console.error(row.trialId+' interrupted; not retried automatically');continue;
 }
 if(started>=maxTrials)break;started++;
 fs.mkdirSync(dir,{mode:0o700});atomic(path.join(dir,'started.json'),{trialId:row.trialId,model:row.model,task:row.task,rep:row.rep,format:row.format,startedAt:new Date().toISOString()});
 const sourcePath=i=>path.join(dir,'attempt-'+i+'.source');
 const judge=async(source,kind,i)=>{
  const file=path.join(dir,'attempt-'+i+'.candidate');if(!fs.existsSync(file))fs.writeFileSync(file,source,{mode:0o600,flag:'wx'});
  const args=[row.task,row.format,file,kind,...(kind==='holdout'?[String(holdoutSeed)]:[])],cmd=v['judge-command']?path.resolve(v['judge-command']):process.execPath,argv=v['judge-command']?args:[defaultJudge,...args];
  // Do not propagate provider credentials to judge subprocess.
  const env={...process.env};delete env.ANETTE_MODEL_API_KEY;delete env.OPENAI_API_KEY;delete env.ANTHROPIC_API_KEY;delete env.MISTRAL_API_KEY;
  const t=performance.now(),r=spawnSync(cmd,argv,{encoding:'utf8',timeout:45000,maxBuffer:2*1024*1024,env});
  if(r.status!==0)return {status:'runner_error',judgeWallMs:performance.now()-t};
  try{const x=JSON.parse(r.stdout);return x&&typeof x.status==='string'?x:{status:'runner_error'};}catch{return {status:'runner_error'};}
 };
 const onAttempt=(a,source)=>{if(typeof source==='string'&&!fs.existsSync(sourcePath(a.attempt)))fs.writeFileSync(sourcePath(a.attempt),source,{mode:0o600,flag:'wx'});atomic(path.join(dir,'attempt-'+a.attempt+'.json'),a);};
 let result;
 try{result=await runTrial(row,{complete,judge,repairs,onAttempt,acceptFence:v['accept-fence']===true});}
 catch(e){console.error(row.trialId+' unexpected runner failure; leaving interrupted marker');process.exitCode=1;break;}
 atomic(resultFile,result);console.log(JSON.stringify({trialId:row.trialId,model:row.model,task:row.task,format:row.format,status:result.status,attempts:result.attempts.length,totalTokens:result.usage.total,wallMs:result.wallMs}));
}
