import readline from 'node:readline';import {parseArgs} from 'node:util';import {MerkleProject} from '../e006d/merkle-project.mjs';import {AgentSession} from './agent-api.mjs';
const {values}=parseArgs({options:{root:{type:'string'},'allow-publish':{type:'boolean'}}});if(!values.root)throw Error('required --root');
const p=new MerkleProject(values.root,{maxPins:4,maxCandidates:32,maxEvidenceEntries:4096}),api=new AgentSession(p,{allowPublish:values['allow-publish']===true});
try{
 for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){
  let out;try{if(Buffer.byteLength(line)>262144)throw Error('request too large');out=api.dispatch(JSON.parse(line));}catch(e){out={id:null,error:{code:'invalid_request',message:String(e.message).slice(0,2000)}};}
  process.stdout.write(JSON.stringify(out)+'\n');
 }
}finally{api.close();p.close();}
