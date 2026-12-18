import {writeFile} from 'node:fs/promises';
const alive="now < root.child('rooms').child($room).child($key).child('meta/expiresAt').val()";
const base="root.child('rooms').child($room).child($key)";
const mailbox=actor=>({
  '$slot':{
    '.write':`auth != null && ${alive} && auth.uid == ${base}.child('${actor}').val() && $slot.matches(/^slot([0-9]|1[0-5])$/)`,
    '.validate':"newData.hasChildren(['id','seq','payload','at'])",
    id:{'.validate':"newData.isString() && newData.val().matches(/^[a-f0-9]{32}$/)"},
    seq:{'.validate':"newData.isNumber() && newData.val() >= 0 && newData.val() <= 9007199254740991"},
    payload:{'.validate':"newData.isString() && newData.val().length <= 4096"},
    at:{'.validate':"newData.isNumber() && newData.val() == now"},
    '$other':{'.validate':false}
  }
});
const rules={rules:{'.read':false,'.write':false,rooms:{'$room':{'$key':{
  '.read':"auth != null && data.exists() && now < data.child('meta/expiresAt').val() && (auth.uid == data.child('meta/owner').val() || auth.uid == data.child('controller').val() || (!data.child('controller').exists() && now < data.child('meta/createdAt').val() + 180000))",
  '.write':"auth != null && ((!data.exists() && newData.exists() && newData.child('meta/owner').val() == auth.uid && !newData.child('controller').exists() && !newData.child('fromPhone').exists() && !newData.child('fromTV').exists()) || (data.exists() && !newData.exists() && data.child('meta/owner').val() == auth.uid))",
  '.validate':"$room.matches(/^[a-f0-9]{32}$/) && $key.matches(/^[a-f0-9]{64}$/) && newData.hasChildren(['meta'])",
  meta:{'.validate':"newData.hasChildren(['owner','createdAt','expiresAt'])",
    owner:{'.validate':"newData.isString() && newData.val() == auth.uid"},
    createdAt:{'.validate':"newData.isNumber() && newData.val() == now"},
    expiresAt:{'.validate':"newData.isNumber() && newData.val() > now && newData.val() <= now + 14410000"},
    '$other':{'.validate':false}},
  controller:{'.write':`auth != null && !data.exists() && newData.isString() && newData.val() == auth.uid && ${alive} && now < ${base}.child('meta/createdAt').val() + 180000`,'.validate':"newData.isString() && newData.val() == auth.uid"},
  fromPhone:mailbox('controller'),fromTV:mailbox('meta/owner'),
  '$other':{'.validate':false}
}}}}};
await writeFile(new URL('../architecture/tv/relay-firebase/database.rules.json',import.meta.url),JSON.stringify(rules,null,2)+'\n');
