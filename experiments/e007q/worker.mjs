import {MerkleProject} from '../e006d/merkle-project.mjs';import {sharedFixture} from '../e007j/shared-fixture.mjs';
const [r,phase]=process.argv.slice(2),p=new MerkleProject(r,{executable:'typed-optimized-components',beforeCommit:phase==='inside'?()=>process.kill(process.pid,'SIGKILL'):undefined}),f=sharedFixture();
p.publish(p.bootstrap(f.nodes,f.certificates));if(phase==='after')process.kill(process.pid,'SIGKILL');throw Error('expected crash');
