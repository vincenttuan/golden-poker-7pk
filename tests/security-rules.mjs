import {createRequire} from 'node:module';import {readFile} from 'node:fs/promises';
const require=createRequire(process.env.FIREBASE_TEST_PACKAGE||new URL('../package.json',import.meta.url));
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {ref,set,get,update,query,orderByChild,limitToLast,serverTimestamp}=require('firebase/database');
const env=await initializeTestEnvironment({projectId:'demo-golden-7pk',database:{host:'127.0.0.1',port:9139,rules:await readFile(new URL('../database.rules.json',import.meta.url),'utf8')}});
const claims={email_verified:true,firebase:{sign_in_provider:'google.com'}},entry={name:'Alice',photoURL:'https://lh3.googleusercontent.com/a/photo',credits:1000,revision:1,sourceId:'source-1',verified:false,updatedAt:serverTimestamp()};let checks=0;
const pass=async p=>{await assertSucceeds(p);checks++;},fail=async p=>{await assertFails(p);checks++;};
try{
 const alice=env.authenticatedContext('alice',claims).database(),bob=env.authenticatedContext('bob',claims).database();
 const invalid=[env.unauthenticatedContext().database(),env.authenticatedContext('alice',{...claims,email_verified:false}).database(),env.authenticatedContext('alice',{...claims,firebase:{sign_in_provider:'password'}}).database()];
 await pass(set(ref(alice,'trialLeaderboard/alice'),entry));
 await pass(get(ref(alice,'trialLeaderboard/alice')));
 await pass(get(query(ref(bob,'trialLeaderboard'),orderByChild('credits'),limitToLast(100))));
 await fail(get(ref(bob,'trialLeaderboard/alice')));await fail(get(ref(alice,'trialLeaderboard')));
 await fail(get(query(ref(alice,'trialLeaderboard'),orderByChild('credits'),limitToLast(101))));
 await fail(get(query(ref(alice,'trialLeaderboard'),orderByChild('name'),limitToLast(100))));
 await fail(set(ref(alice,'trialLeaderboard/bob'),entry));await fail(set(ref(alice,'trialLeaderboard/alice'),null));
 for(const db of invalid){await fail(set(ref(db,'trialLeaderboard/alice'),entry));await fail(get(query(ref(db,'trialLeaderboard'),orderByChild('credits'),limitToLast(100))));}
 for(const patch of [{credits:-1},{credits:1.5},{credits:'10'},{name:'x'.repeat(41)},{name:'a@b'},{photoURL:'https://evil.example/a'},{verified:true},{revision:0},{revision:1.1},{sourceId:''},{updatedAt:0},{deck:[1,2]},{email:'private'}])await fail(set(ref(alice,'trialLeaderboard/alice'),{...entry,...patch}));
 await fail(update(ref(alice),{'trialLeaderboard/alice/credits':2000,'trialLeaderboard/bob/credits':2000}));
 await fail(set(ref(alice,'accounts/alice/credits'),9999));await fail(set(ref(alice,'leaderboard/alice'),entry));
 await pass(set(ref(alice,'trialLeaderboard/alice'),{...entry,credits:0,revision:2}));
 await pass(set(ref(alice,'trialLeaderboard/alice'),{...entry,sourceId:'other-device',revision:0}));
 console.log(`PASS ${checks} trial leaderboard authorization assertions`);
}finally{await env.cleanup();}
