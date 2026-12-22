import test from 'node:test';
import assert from 'node:assert/strict';
import {clockValue,mountClock} from '../public/motion.js';

test('10 second clock shares the same fraction for every displayed second',()=>{
  const deadline=20_000;
  for(let second=10;second>=0;second--){
    assert.deepEqual(clockValue(deadline,10000,deadline-second*1000),{seconds:second,fraction:second/10});
  }
  assert.deepEqual(clockValue(deadline,10000,deadline+200),{seconds:0,fraction:0});
  assert.deepEqual(clockValue(deadline,10000,deadline-4500),{seconds:5,fraction:.45});
});

test('one frame updates both label and bar; missed frames catch up and stop at zero',()=>{
  const originalNow=Date.now,originalRaf=globalThis.requestAnimationFrame,originalCancel=globalThis.cancelAnimationFrame;
  let now=1000,frame,seq=0;
  Date.now=()=>now;
  globalThis.requestAnimationFrame=fn=>{frame=fn;return ++seq};
  globalThis.cancelAnimationFrame=()=>{frame=null};
  const number={textContent:''},fill={style:{}},classes=new Set();
  const root={querySelector:s=>s==='.timer-number'?number:fill,classList:{toggle:(c,on)=>on?classes.add(c):classes.delete(c)}};
  try{
    const stop=mountClock(root,11000,10000);
    assert.equal(number.textContent,'10s');assert.equal(fill.style.transform,'scaleX(1)');
    now=6000;frame();assert.equal(number.textContent,'5s');assert.equal(fill.style.transform,'scaleX(0.5)');
    now=9500;frame();assert.equal(number.textContent,'2s');assert.equal(fill.style.transform,'scaleX(0.15)');assert.ok(classes.has('urgent'));
    now=11200;frame();assert.equal(number.textContent,'0s');assert.equal(fill.style.transform,'scaleX(0)');assert.ok(classes.has('syncing'));
    stop();assert.equal(frame,null);
  }finally{Date.now=originalNow;globalThis.requestAnimationFrame=originalRaf;globalThis.cancelAnimationFrame=originalCancel}
});
