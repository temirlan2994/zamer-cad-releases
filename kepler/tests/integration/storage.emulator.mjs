import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createProject,createRoom,serializeProject,deserializeProject} from '../../core/model.js';
import {acquireEditLease,takeoverEditLease} from '../../core/edit-lease.js';
import {saveVersion,saveDraft,loadDraft,loadVersion,userRoot} from '../../core/storage.js';

test('Firestore storage: account isolation, takeover and stale offline replay', {skip:!process.env.FIRESTORE_EMULATOR_HOST,timeout:120000}, async()=>{
  const require=createRequire(`${process.env.KEPLER_FIREBASE_TEST_ROOT || process.cwd()}/package.json`);
  const {initializeTestEnvironment,assertFails}=await import(require.resolve('@firebase/rules-unit-testing'));
  const {serverTimestamp,Timestamp}=await import(require.resolve('firebase/firestore'));
  const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env=await initializeTestEnvironment({projectId:'demo-kepler-concept',firestore:{host,port:Number(port),rules:await readFile(new URL('../../../firestore.rules',import.meta.url),'utf8')}});
  const aNative=env.authenticatedContext('storage-owner').firestore(), bNative=env.authenticatedContext('storage-owner').firestore();
  const foreign=env.authenticatedContext('storage-other').firestore(), anonymous=env.unauthenticatedContext().firestore();
  const adapter=(native)=>({doc:path=>native.doc(path),collection:path=>native.collection(path),runTransaction:fn=>native.runTransaction(fn),serverTimestamp,timestampFromMillis:Timestamp.fromMillis});
  const a=adapter(aNative),b=adapter(bNative),root=userRoot('storage-owner'),pid='acceptance-project';
  const A={sessionId:'session-a',deviceId:'device-a',deviceName:'Device A'},B={sessionId:'session-b',deviceId:'device-b',deviceName:'Device B'};
  const fence=lease=>({sessionId:lease.sessionId,epoch:lease.epoch});
  const step=async(name,promise)=>{
    let timer;
    try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(`Firestore storage: ${name} did not finish in 20 seconds`)),20000)})])}
    finally{clearTimeout(timer)}
  };
  try{
    await step('clear database',env.clearFirestore());
    const p=createProject('До передачи');p.rooms.push(createRoom('living',0,0,5000,4000));
    const first=await step('acquire first lease',acquireEditLease(a,root,pid,A));assert.equal(first.status,'acquired');
    const savedVersion=await step('save version',saveVersion(a,root,serializeProject(p),{pid,editor:fence(first.lease)}));
    await step('save first draft',saveDraft(a,root,serializeProject(p),{pid,editor:fence(first.lease)}));
    await assertFails(foreign.doc(`${root}/${pid}`).get());
    await assertFails(foreign.doc(`${root}/${pid}/draft/current`).get());
    await assertFails(anonymous.doc(`${root}/${pid}`).get());
    await assertFails(foreign.doc(`${root}/${pid}`).delete());
    assert.equal((await acquireEditLease(b,root,pid,B)).status,'occupied');
    const old=(await aNative.doc(`${root}/${pid}/draft/current`).get()).data();
    await aNative.disableNetwork();
    const queued=aNative.doc(`${root}/${pid}/draft/current`).set(old).then(()=>null,error=>error);
    const second=await step('takeover on second device',takeoverEditLease(b,root,pid,B,{force:true}));
    assert.equal(second.status,'acquired');assert.ok(second.lease.epoch>first.lease.epoch);
    p.name='После передачи';p.rooms[0].w=6200;
    await step('save newer draft',saveDraft(b,root,serializeProject(p),{pid,editor:fence(second.lease)}));
    await aNative.enableNetwork();
    assert.equal((await step('reject queued stale write',queued))?.code,'permission-denied','queued write is rejected by actual Firestore rules');
    await assert.rejects(step('reject old device',saveDraft(a,root,serializeProject(p),{pid,editor:fence(first.lease)})),e=>e.code==='edit-lease-lost');
    const draft=await loadDraft(b,root,pid,{server:true});
    const restored=deserializeProject(draft.text);
    assert.equal(restored.name,'После передачи');assert.equal(restored.rooms[0].w,6200);
    const version=await loadVersion(b,root,pid,savedVersion.version.id);assert.equal(deserializeProject(version.text).name,'До передачи','saved version survived takeover');
    const own=adapter(foreign),otherRoot=userRoot('storage-other');
    const otherLease=await acquireEditLease(own,otherRoot,pid,A);
    await saveVersion(own,otherRoot,serializeProject(createProject('Другой аккаунт')),{pid,editor:fence(otherLease.lease)});
    assert.equal(JSON.parse((await loadVersion(own,otherRoot,pid)).text).name,'Другой аккаунт');
    assert.equal(JSON.parse((await loadDraft(b,root,pid)).text).name,'После передачи');
  }finally{
    await step('terminate clients',Promise.all([aNative,bNative,foreign,anonymous].map(db=>db.terminate())));
    await step('cleanup',env.cleanup());
  }
});
