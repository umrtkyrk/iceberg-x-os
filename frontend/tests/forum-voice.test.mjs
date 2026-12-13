import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

function harness(api = {}) {
  const states=[],refs=[],cleanups=[];let si=0,ri=0,stops=0,recorded=[],activity=[],instance;
  const jsx=(type,props)=>({type,props});
  const stream={getTracks:()=>[{stop:()=>stops++}]};
  class Recorder {
    static isTypeSupported(){return true;}
    constructor(){instance=this;this.mimeType='audio/webm';this.state='inactive';}
    start(){this.state='recording';}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob(['voice'],{type:'audio/webm'})});this.onstop();}
  }
  const module={exports:{}};
  const context={module,exports:module.exports,Blob,File,URL,MediaRecorder:Recorder,navigator:{mediaDevices:{getUserMedia:async()=>stream}},window:{setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){}},require:id=>{
    if(id==='react/jsx-runtime')return{jsx,jsxs:jsx};
    if(id==='react')return{useRef:value=>refs[ri++]||=( {current:value}),useState:value=>{const i=si++;if(!(i in states))states[i]=value;return[states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},useEffect:fn=>{const cleanup=fn();if(cleanup)cleanups.push(cleanup);}};
    if(id.endsWith('/api'))return{api};
    throw Error(id);
  }};
  const code=ts.transpileModule(readFileSync(new URL('../src/pages/forum/ForumVoice.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  vm.runInNewContext(code,context);
  const flatten=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(flatten):[node,...flatten(node.props?.children)];
  const render=()=>{si=ri=0;return flatten(module.exports.VoiceRecorder({disabled:false,onRecorded:async file=>recorded.push(file),onActive:v=>activity.push(v)}));};
  const playback=()=>{si=ri=0;return flatten(module.exports.VoicePlayback({path:'/private/recording',name:'voice-123.m4a'}));};
  return{context,render,playback,recorded,activity,get instance(){return instance;},get stops(){return stops;},cleanup:()=>cleanups.forEach(fn=>fn())};
}
test('voice stop stages an audio file and releases the microphone; discard sends nothing',async()=>{
  const h=harness();await h.render().find(n=>n.type==='button').props.onClick();await new Promise(r=>setImmediate(r));
  assert.equal(h.instance.state,'recording');h.instance.stop();assert.equal(h.stops,1);assert.equal(h.recorded.length,1);assert.match(h.recorded[0].name,/^voice-.*\.webm$/);assert.deepEqual(h.activity,[true,false]);
  const cancel=harness();await cancel.render().find(n=>n.type==='button').props.onClick();await new Promise(r=>setImmediate(r));
  cancel.render().find(n=>n.type==='button'&&n.props.children==='Discard').props.onClick();assert.equal(cancel.stops,1);assert.equal(cancel.recorded.length,0);
});
test('late microphone permission after unmount releases tracks and never records',async()=>{
  const h=harness();let permission;h.context.navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>permission=resolve);
  h.render().find(n=>n.type==='button').props.onClick();h.cleanup();let stopped=false;permission({getTracks:()=>[{stop:()=>stopped=true}]});await new Promise(r=>setImmediate(r));
  assert.equal(stopped,true);assert.equal(h.instance,undefined);assert.equal(h.recorded.length,0);
});

test('voice playback starts with inline controls and releases its private audio URL on unmount', async () => {
  const requests = [], released = [];
  const h = harness({ downloadBlob: async path => {
    requests.push(path);
    return { blob: new Blob(['voice']) };
  } });
  h.context.URL = {
    createObjectURL(blob) { assert.equal(blob.type, 'audio/mp4'); return 'blob:voice'; },
    revokeObjectURL(url) { released.push(url); },
  };
  const nodes = h.playback();
  const player = nodes.find(node => node.type === 'audio');
  assert.equal(player.props.controls, true);
  assert.equal(player.props.controlsList, 'nodownload');
  assert.equal(nodes.some(node => node.type === 'button'), false);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, ['/private/recording']);
  assert.equal(h.playback().find(node => node.type === 'audio').props.src, 'blob:voice');
  h.cleanup();
  assert.deepEqual(released, ['blob:voice']);
});
