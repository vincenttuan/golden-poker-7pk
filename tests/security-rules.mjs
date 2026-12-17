import {createRequire} from 'node:module';
const require=createRequire(process.env.FIREBASE_TEST_PACKAGE||new URL('../package.json',import.meta.url));
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {ref,set,get,update,query,orderByChild,limitToLast}=require('firebase/database');import {readFile} from 'node:fs/promises';
const env=await initializeTestEnvironment({projectId:'demo-golden-7pk',database:{host:'127.0.0.1',port:9139,rules:await readFile(new URL('../database.rules.json',import.meta.url),'utf8')}});
const claims={email_verified:true,firebase:{sign_in_provider:'google.com'}};let checks=0;
try{
 await env.withSecurityRulesDisabled(c=>set(ref(c.database()),{accounts:{alice:{public:{credits:1000},game:{deck:[1,2,3]}},bob:{public:{credits:1000}}},players:{alice:{credits:1000,deck:[1]}},leaderboard:{alice:{name:'Alice',credits:1000,revision:0}},serviceStatus:{gameEnabled:false}}));
 const alice=env.authenticatedContext('alice',claims).database();
 const clients=[alice,env.unauthenticatedContext().database(),env.authenticatedContext('alice',{...claims,email_verified:false}).database(),env.authenticatedContext('alice',{...claims,firebase:{sign_in_provider:'password'}}).database()];
 for(const db of clients){
  for(const path of ['accounts','accounts/alice','accounts/alice/game','accounts/bob/public','players/alice','players','trialLeaderboard','backendChecks','leaderboard','leaderboard/alice']){await assertFails(get(ref(db,path)));checks++;}
  for(const path of ['accounts/alice/public/credits','accounts/alice/game','accounts/new','players/alice','trialLeaderboard/alice','serviceStatus','backendChecks','leaderboard/alice','leaderboard/alice/credits'])for(const value of [999999,null]){await assertFails(set(ref(db,path),value));checks++;}
  await assertFails(update(ref(db),{'accounts/alice/public/credits':900,'accounts/bob/public/credits':1100}));checks++;
  await (db===alice?assertSucceeds:assertFails)(get(ref(db,'serviceStatus')));checks++;
 }
 await assertSucceeds(get(ref(alice,'accounts/alice/public')));checks++;
 for(const db of clients.slice(1)){await assertFails(get(ref(db,'accounts/alice/public')));checks++;}
 await assertSucceeds(get(query(ref(alice,'leaderboard'),orderByChild('credits'),limitToLast(100))));checks++;
 await assertFails(get(query(ref(alice,'leaderboard'),orderByChild('credits'),limitToLast(101))));checks++;
 await assertFails(get(query(ref(alice,'leaderboard'),orderByChild('name'),limitToLast(100))));checks++;
 for(const db of clients.slice(1)){await assertFails(get(query(ref(db,'leaderboard'),orderByChild('credits'),limitToLast(100))));checks++;}
 const developer=env.authenticatedContext('dev',{...claims,email:'vincenttuan@gmail.com'}).database();
 const invalidDevelopers=[env.authenticatedContext('dev',{...claims,email:'vincenttuan@gmail.com',email_verified:false}).database(),env.authenticatedContext('dev',{...claims,email:'vincenttuan@gmail.com',firebase:{sign_in_provider:'password'}}).database()];
 for(const path of ['monitorPlayers','monitorPlayers/alice','auditEvents/alice','auditEvents/alice/events','monitorAlerts']){
  await assertSucceeds(get(ref(developer,path)));checks++;
  for(const db of [...clients,...invalidDevelopers]){await assertFails(get(ref(db,path)));checks++;}
  for(const db of [developer,...clients])for(const value of [null,{credits:999999}]){await assertFails(set(ref(db,path),value));checks++;}
 }
 for(const path of ['auditEvents','accounts','accounts/alice','accounts/alice/game','backendChecks']){await assertFails(get(ref(developer,path)));checks++;}
 for(const path of ['accounts/alice/public/credits','leaderboard/alice/credits','serviceStatus/monitorEnabled']){await assertFails(set(ref(developer,path),99999));checks++;}
 const presence={session:'synthetic-presence-session',visibility:'visible',at:{'.sv':'timestamp'}};
 await assertSucceeds(set(ref(alice,'presence/alice/0'),presence));checks++;
 await assertSucceeds(get(ref(developer,'presence')));checks++;
 await assertSucceeds(get(ref(alice,'presence/alice')));checks++;
 for(const db of clients){await assertFails(get(ref(db,'presence')));checks++;await assertFails(set(ref(db,'presence/bob/0'),presence));checks++;}
 await assertFails(set(ref(alice,'presence/alice/8'),presence));checks++;
 await assertFails(set(ref(alice,'presence/alice/1'),{...presence,credits:9999}));checks++;
 await assertFails(set(ref(alice,'presence/alice/1'),{...presence,at:0}));checks++;
 await assertFails(get(ref(env.authenticatedContext('fake',{...claims,email:'vincenttuan@gmail.com',email_verified:false}).database(),'presence')));checks++;
 await assertSucceeds(set(ref(alice,'presence/alice/0'),null));checks++;
 console.log(`PASS ${checks} database authorization assertions`);
}finally{await env.cleanup();}
