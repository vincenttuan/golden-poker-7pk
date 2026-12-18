import test from 'node:test';import assert from 'node:assert/strict';
import {createFullscreenControl} from '../dist/tv-preview/fullscreen.js';
test('remote fullscreen reports actual state, ignores repeated desired state, and handles Escape',async()=>{
 const states=[],listeners={};let enter=0,exit=0;
 const doc={fullscreenElement:null,documentElement:{async requestFullscreen(){enter++;doc.fullscreenElement=this;}},async exitFullscreen(){exit++;doc.fullscreenElement=null;},addEventListener:(e,fn)=>listeners[e]=fn};
 const c=createFullscreenControl({doc,onState:s=>states.push(s)});
 await c.set(true);await c.set(true);assert.equal(enter,1);assert.equal(states.at(-1).active,true);
 doc.fullscreenElement=null;listeners.fullscreenchange();assert.equal(states.at(-1).active,false);
 await c.set(true);await c.set(false);await c.set(false);assert.equal(exit,1);assert.equal(states.at(-1).active,false);
});
test('browser gesture rejection is never reported as successful fullscreen',async()=>{
 const states=[];let blocked=0;const doc={fullscreenElement:null,documentElement:{requestFullscreen:async()=>{throw Error('user activation required');}},addEventListener(){}};
 const c=createFullscreenControl({doc,onState:s=>states.push(s),onBlocked:()=>blocked++});await c.set(true);
 assert.equal(blocked,1);assert.equal(states.at(-1).blocked,true);assert.equal(states.at(-1).active,false);
});
