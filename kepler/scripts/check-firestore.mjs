// Keep emulator startup and test failures visible in Checks as well as logs.
// A stuck SDK/emulator must fail with diagnostics instead of holding the job.
import {spawn} from 'node:child_process';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const command=process.env.KEPLER_FIREBASE_TEST_ROOT ? resolve(process.env.KEPLER_FIREBASE_TEST_ROOT,'node_modules/.bin/firebase') : 'firebase';
const testCommand='node --test --test-concurrency=1 --test-reporter=spec --test-reporter-destination=stdout --test-reporter=./scripts/test-github-reporter.mjs --test-reporter-destination=stdout tests/integration/*.emulator.mjs';
const child=spawn(command,['emulators:exec','--project','demo-kepler-concept','--only','firestore','--config',resolve(root,'../firebase.review-test.json'),testCommand],{cwd:root,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe'],detached:process.platform!=='win32'});
let tail='',timedOut=false,killTimer;
const append=(chunk)=>{process.stdout.write(chunk);tail=(tail+String(chunk)).slice(-14000);};
child.stdout.on('data',append);child.stderr.on('data',append);
const stop=(signal)=>{try{process.kill(process.platform==='win32'?child.pid:-child.pid,signal)}catch{/* already exited */}};
const timer=setTimeout(()=>{timedOut=true;stop('SIGTERM');killTimer=setTimeout(()=>stop('SIGKILL'),5000)},240000);
const escape=(value)=>String(value).replaceAll('%','%25').replaceAll('\r','%0D').replaceAll('\n','%0A');
const failure=(message)=>console.error(`::error title=Firestore acceptance::${escape(message)}`);
child.on('error',(error)=>{clearTimeout(timer);failure(error.message);process.exitCode=1;});
child.on('close',(code)=>{
  clearTimeout(timer);clearTimeout(killTimer);
  if(code!==0 || timedOut){failure(`${timedOut?'Emulator/test deadline exceeded.':'Emulator/test failed.'}\n${tail}`);process.exitCode=1;}
});
