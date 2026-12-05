import {DurableProject} from '../e006/durable.mjs';
import {prepareExecutable} from './wasm.mjs';
import {edit} from '../e006/fixtures.mjs';
const [root,phase]=process.argv.slice(2);
const p=new DurableProject(root,{executableGate:prepareExecutable,beforeCommit:phase==='inside'?()=>process.kill(process.pid,'SIGKILL'):undefined});
const c=p.stage(p.pin(),[edit(100)]);p.publish(c);
if(phase==='after')process.kill(process.pid,'SIGKILL');
throw Error('expected process termination');
