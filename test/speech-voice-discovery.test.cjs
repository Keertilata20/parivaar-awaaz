const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {test}=require('node:test');

const helperPromise=import(pathToFileURL(path.resolve(__dirname,'../frontend/src/services/speech-voices.mjs')).href);
function fakeEngine(voices=[]){
  const listeners=new Set();
  return {voices,getVoices(){return this.voices;},addEventListener(name,listener){if(name==='voiceschanged')listeners.add(listener);},removeEventListener(name,listener){if(name==='voiceschanged')listeners.delete(listener);},emitVoicesChanged(){for(const listener of [...listeners])listener();},get listenerCount(){return listeners.size;}};
}

test('voice matching prefers exact hi-IN, accepts other Hindi locales and rejects English',async()=>{
  const {selectHindiVoice}=await helperPromise;
  const alternate={name:'Hindi alternate',lang:'hi-Latn-IN'},exact={name:'Hindi India',lang:'hi-IN'};
  assert.equal(selectHindiVoice([alternate,exact]),exact);
  assert.equal(selectHindiVoice([{name:'Hindi generic',lang:'hi'}]).lang,'hi');
  assert.equal(selectHindiVoice([{name:'Hindi legacy',lang:'hi_US'}]).lang,'hi_US');
  assert.equal(selectHindiVoice([{name:'English India',lang:'en-IN'}]),null);
});

test('an initially empty list resolves after a delayed voiceschanged event',async()=>{
  const {waitForHindiVoice}=await helperPromise;
  const engine=fakeEngine();
  const expected={name:'Google हिन्दी',lang:'hi-IN',default:false};
  const pending=waitForHindiVoice(engine,{timeoutMs:300,pollMs:5});
  setTimeout(()=>{engine.voices=[expected];engine.emitVoicesChanged();},15);
  const result=await pending;
  assert.equal(result.voice,expected);
  assert.equal(result.reason,'available');
  assert.equal(engine.listenerCount,0);
});

test('voice discovery still finds a delayed list when voiceschanged is not dispatched',async()=>{
  const {waitForHindiVoice}=await helperPromise;
  const engine=fakeEngine();
  const expected={name:'Hindi LATN',lang:'hi-Latn'};
  const pending=waitForHindiVoice(engine,{timeoutMs:300,pollMs:5});
  setTimeout(()=>{engine.voices=[expected];},15);
  assert.equal((await pending).voice,expected);
});

test('a browser that exposes no Hindi voice times out without selecting English',async()=>{
  const {waitForHindiVoice}=await helperPromise;
  const engine=fakeEngine([{name:'English',lang:'en-US'}]);
  const result=await waitForHindiVoice(engine,{timeoutMs:20,pollMs:4});
  assert.equal(result.voice,null);
  assert.equal(result.reason,'timeout');
  assert.equal(result.voices.length,1);
});

test('Hindi utterances explicitly carry hi-IN, rate and the selected voice',async()=>{
  const {configureHindiUtterance}=await helperPromise;
  const voice={name:'Google हिन्दी',lang:'hi-IN'};
  const utterance=configureHindiUtterance({},voice,.9);
  assert.deepEqual(utterance,{lang:'hi-IN',rate:.9,voice});
});
