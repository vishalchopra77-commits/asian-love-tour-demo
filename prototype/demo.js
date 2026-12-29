initSqlJs().then(SQL=>{
 class DatabaseSync extends SQL.Database{
  prepare(sql){
   const rows=args=>{const query=super.prepare(sql);try{query.bind(args);const result=[];while(query.step())result.push(query.getAsObject());return result}finally{query.free()}};
   return {get:(...args)=>rows(args)[0],all:(...args)=>rows(args),run:(...args)=>{rows(args);return {changes:this.getRowsModified()}}}
  }
 }
 // The Node database constructor takes a filename. The browser version takes bytes.
 const modules={'node:sqlite':{DatabaseSync:class extends DatabaseSync{constructor(){super()}}},'node:crypto':{randomUUID:()=>crypto.randomUUID()}};
 const require=k=>modules[k];
 modules['./sandbox.cjs']=(()=>{const module={};
// Isolated prototype policy model. Actors are fixed test fixtures, never HTTP inputs.
const { DatabaseSync } = require('node:sqlite');
function sandbox() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE staff (actor TEXT PRIMARY KEY, duty TEXT NOT NULL);
    INSERT INTO staff VALUES ('Grace','accounts'),('Luis','profiles'),('Sam','support'),('Ana','safety'),('Jo','launch');
    CREATE TABLE site (live INTEGER NOT NULL);
    INSERT INTO site VALUES (0);
    CREATE TABLE members (
      id INTEGER PRIMARY KEY, alias TEXT UNIQUE COLLATE NOCASE, city TEXT, country TEXT,
      confirmed INTEGER DEFAULT 0, approved INTEGER DEFAULT 0, reviewed INTEGER DEFAULT 0,
      withdrawn INTEGER DEFAULT 0, banned INTEGER DEFAULT 0, version INTEGER DEFAULT 1
    );
    INSERT INTO members(id,alias,city,country,confirmed,approved,reviewed) VALUES
      (1,'Orchid7','Cebu','PH',0,0,0),(2,'Cedar','Perth','AU',1,1,1),
      (3,'River','Sydney','AU',1,1,1),(4,'Juniper','Perth','AU',1,0,0);
    CREATE TABLE relations(actor INTEGER, target INTEGER, kind TEXT, PRIMARY KEY(actor,target,kind));
    CREATE TABLE outbox(member INTEGER, event TEXT, channel TEXT, PRIMARY KEY(member,event,channel));
    CREATE TABLE tickets(ref TEXT PRIMARY KEY, topic TEXT);
    CREATE TABLE reports(ref TEXT PRIMARY KEY, details TEXT);
    INSERT INTO reports VALUES ('R1','Fictional safety report');
    CREATE TABLE audit(actor TEXT, action TEXT, target INTEGER);
  `);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  function transaction(fn){
    db.exec('BEGIN');
    try {const result=fn();db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  function allow(actor,duty){
    if(!one('SELECT 1 FROM staff WHERE actor=? AND duty=?',actor,duty)) throw Error('Role required');
  }
  function queue(id,event){
    for(const channel of ['Email','SMS'])
      run('INSERT OR IGNORE INTO outbox VALUES(?,?,?)',id,event,channel);
  }
  function approve(actor,id){
    allow(actor,'accounts');
    transaction(()=>{
      const changed=run('UPDATE members SET approved=1 WHERE id=? AND confirmed=1 AND approved=0 AND banned=0',id);
      if(!changed.changes)throw Error('Application ineligible');
      run("INSERT INTO audit VALUES(?,'approve',?)",actor,id);
      queue(id,'approval');
    });
  }
  function launch(actor){
    allow(actor,'launch');
    transaction(()=>{
      if(!run('UPDATE site SET live=1 WHERE live=0').changes)return;
      run("INSERT INTO audit VALUES(?,'launch',NULL)",actor);
      for(const m of all('SELECT id FROM members WHERE approved AND confirmed AND NOT banned'))queue(m.id,'launch');
    });
  }
  function review(actor,id,version,checks){
    allow(actor,'profiles');
    if(!['adult','identity','photo','content'].every(k=>checks?.[k]===true))throw Error('Review incomplete');
    transaction(()=>{
      if(!run('UPDATE members SET reviewed=1 WHERE id=? AND version=? AND confirmed AND approved AND NOT banned AND reviewed=0',id,version).changes)throw Error('Review outdated or ineligible');
      run("INSERT INTO audit VALUES(?,'review',?)",actor,id);
    });
  }
  function directory(viewer,{saved=false,city=null,id=null}={}){
    return all(`SELECT p.id,p.alias,p.city,p.country FROM members p JOIN members v ON v.id=?
      WHERE (SELECT live FROM site) AND v.approved AND v.confirmed AND NOT v.banned
      AND p.id<>v.id AND p.confirmed AND p.approved AND p.reviewed AND NOT p.banned AND NOT p.withdrawn
      AND NOT EXISTS (SELECT 1 FROM relations r WHERE
        (r.actor=p.id AND r.target=v.id AND r.kind IN ('hide','block')) OR
        (r.actor=v.id AND r.target=p.id AND r.kind='block'))
      AND (?=0 OR EXISTS (SELECT 1 FROM relations r WHERE r.actor=v.id AND r.target=p.id AND r.kind='save'))
      AND (? IS NULL OR p.city=?) AND (? IS NULL OR p.id=?) ORDER BY p.id`,viewer,+saved,city,city,id,id);
  }
  function relate(viewer,target,kind){
    if(!['hide','block','save'].includes(kind)||!directory(viewer,{id:target}).length)throw Error('Unavailable');
    run('INSERT OR IGNORE INTO relations VALUES(?,?,?)',viewer,target,kind);
  }
  function inbox(actor){
    allow(actor,'support');
    return all('SELECT ref,topic FROM tickets');
  }
  function safety(actor){
    allow(actor,'safety');
    return all('SELECT ref,details FROM reports');
  }
  return {db,run,one,all,transaction,approve,review,launch,directory,relate,inbox,safety};
}
module.exports=sandbox;

return module.exports})();
modules['./fixtures.cjs']=(()=>{const module={};
const names=['Marigold','MangoTree','Jasmine','Azalea','LilyRose','Cinnamon','Peony','Dahlia','Cedar','NorthStar','BayLeaf','Juniper','River','BlueSky','Evergreen','Ocean'];
const towns=['Cebu','Manila','Davao','Cebu','Manila','Baguio','Davao','Cebu','Perth','Toronto','Sydney','London','Seattle','Perth','Bristol','Toronto'];
const codes=['AU','CA','AU','GB','US','AU','GB','CA'];
const data=names.map((name,i)=>({id:i,name,city:towns[i],code:i<8?'PH':codes[i-8],age:[31,34,29,32,39,37,35,41,38,42,35,39,44,36,45,40][i],pic:i===1?15:i===0?37:36+i,story:['I value a close family and a partner who makes time for the people we love.','I hope to build a home where we can talk openly, even when we disagree.','I love cooking for a full table. I want a marriage built on patience and humour.','My work matters to me. So does making space for a partner’s ambitions.','I’m looking for someone who values faith, kindness and a quiet home.','I appreciate small acts of care and a partner who follows through.','I want us to make big decisions together and stay curious about each other.','I’m happiest in the garden. I value a steady partnership and a close circle of friends.'][i%8]}));
module.exports=data;

return module.exports})();
modules['./workspace.cjs']=(()=>{const module={};
// All roles here are simulated. This adapter is only for the loopback demo.
const sandbox=require('./sandbox.cjs');
const profiles=require('./fixtures.cjs');
const {randomUUID}=require('node:crypto');
const regions=[['Western Australia · Perth, AU','Ontario · Toronto, CA'],['Central Visayas · Cebu, PH','Metro Manila · Manila, PH']];
const values=['Honesty and family','Mutual respect','Shared goals'];
const aliases=['Orchid7','Lavender12','Autumn55'];
const requireState=ok=>{if(!ok)throw Error('Action unavailable')};
const validChecks={adult:true,identity:true,photo:true,content:true};

const permissions={
   supervisor:['review','safety','supportDesk','events','approve','decline','publish','edit','launch'],
   applications:['review','approve','decline'],
   profiles:['review','publish','edit'],
   support:['supportDesk'],
   safety:['safety']
};
function create(women,previous){
 // Only demo photo references are persisted. No file uploads.
 const portraits=women?[37,15,38]:[44,45,46];
 let photo=previous?.photo||{current:portraits[0],pending:null,returned:false};
 const delivery={status:previous?.tickets?.length?'received':'idle',attempts:previous?.tickets?.length?1:0,...previous?.delivery};
 const cases=previous?.cases||{};
 let role=previous?.role||'supervisor';
 const {db,run,one,all,approve,review,launch,directory,relate,inbox,safety}=sandbox();
 const choices=profiles.slice(women?8:0,women?16:8);
 const locations=regions[+women];
 db.exec(`DELETE FROM members; DELETE FROM reports;
 ALTER TABLE members ADD COLUMN returned INTEGER DEFAULT 0;
 ALTER TABLE members ADD COLUMN submitted INTEGER DEFAULT 0;
 ALTER TABLE members ADD COLUMN region TEXT;
 ALTER TABLE members ADD COLUMN priorities TEXT;
 INSERT INTO members(id,alias) VALUES(100,'Orchid7');`);
 for(const p of choices)run('INSERT INTO members(id,alias,city,country,confirmed,approved,reviewed) VALUES(?,?,?,?,1,1,1)',p.id,p.name,p.city,p.code);
 const tables=['members','site','relations','outbox','tickets','reports','audit'];
 // Fictional progress markers only. No real credentials or delivery.
 let progress=previous?.progress||{email:false,mobile:false,attempt:0,signedOut:false};
 let revision=previous?.revision||randomUUID();
 if(previous){
   for(const table of tables){
     const fields=all('PRAGMA table_info('+table+')').map(column=>column.name);
     run('DELETE FROM '+table);
     const insert=db.prepare('INSERT INTO '+table+' VALUES ('+fields.map(()=>'?').join(',')+')');
     for(const row of previous[table])insert.run(...fields.map(key=>row[key]));
   }
 }
 function exportState(){
   const state={revision,role,delivery:{...delivery},photo:{...photo},cases:structuredClone(cases),progress:{...progress}};
   for(const table of tables)state[table]=all('SELECT * FROM '+table+' ORDER BY rowid');
   return state;
 }
 function current(){
   const u=one('SELECT * FROM members WHERE id=100');
   const stage=u.returned?5:u.reviewed?4:u.submitted?3:u.approved?2:u.confirmed?1:0;
   return {u,stage,live:!!one('SELECT live FROM site').live};
 }
 function snapshot(view){
   const {u,stage,live}=current();
   const state={women,stage,live,revision,name:u.alias,region:u.region,values:u.priorities,paused:!!u.withdrawn,
     examples:choices.slice(0,2).map(({name,pic,city,code})=>({name,pic,city,code})),
     profiles:[],labels:{},saved:[],hidden:[],blocks:[],tickets:[],notices:[],reports:[]};
   const admin=['review','safety','supportDesk','events'].includes(view);
   if(admin){
     state.role=role;
     state.permissions=permissions[role];
     if(view!=='review'||!state.permissions.includes('review')){
       Object.assign(state,{name:null,region:null,values:null,stage:0,paused:false});
     }
     if(!state.permissions.includes(view))return state;
     if(role==='applications')state.values=null;
     if(role==='profiles')state.region=null;
   }
   if(!admin){
     state.signedOut=progress.signedOut;
     if(progress.signedOut)return {...state,name:null,region:null,values:null,stage:0,paused:false};
     state.verification={...progress};
   }
   if(view==='application'||(view==='review'&&permissions[role].includes('publish'))){
     state.photo={...photo,options:portraits};
   }
   if(view==='application'&&stage===4){
     state.visibility=choices.map(p=>({name:p.name,picture:directory(p.id,{id:100}).length?photo.current:null}));
   }
   if(view==='events'||view==='notifications')state.notices=all('SELECT event,channel FROM outbox WHERE member=100 ORDER BY rowid').map(r=>(r.event==='launch'?'Launch':'Account approved')+' · '+r.channel);
   if(view==='supportDesk')state.tickets=inbox('Sam').map(r=>r.ref+' · '+r.topic);
   if(view==='safety'){
     state.reports=safety('Ana').map(r=>r.details);
     state.cases=safety('Ana').map(r=>({id:Number(r.ref.slice(1)),name:r.details,status:cases[r.ref]||'Received'}));
   }
   if(['directory','saved','privacy','support','application'].includes(view)&&live&&u.approved){
     state.profiles=directory(100).map(r=>profiles[r.id]);
     state.saved=directory(100,{saved:true}).map(r=>r.id);
     for(const r of all("SELECT target,kind FROM relations WHERE actor=100 AND kind IN ('hide','block')")){
       state[r.kind==='hide'?'hidden':'blocks'].push(r.target);
       state.labels[r.target]=profiles[r.target].name;
     }
     if(view==='support')state.delivery={...delivery};
     if(delivery.status==='received')state.tickets=['ALT-001'];
   }
   return state;
 }
 function mutate({action,version,region,name,priority,view,identifier,method}){
   requireState(version===revision);
   const {u,stage,live}=current();
   const active=live&&u.approved&&!u.banned;
   const staff=view==='review';
   if(action==='role'){
     requireState(['review','events','safety','supportDesk'].includes(view)&&Object.hasOwn(permissions,identifier));
     role=identifier;revision=randomUUID();return;
   }
   const moderation=staff&&permissions[role].includes('publish')&&['acceptPhoto','returnPhoto'].includes(action);
   const safetyAction=view==='safety'&&permissions[role].includes('safety')&&['investigate','dismiss','finding','ban','appeal','uphold','reverse'].includes(action);
   const staffAction=staff&&['approve','decline','publish','edit','launch'].includes(action);
   if(staffAction)requireState(permissions[role].includes(action));
   requireState(!progress.signedOut||staffAction||moderation||safetyAction||action==='signin');
   switch(action){
    case 'replacePhoto':
      requireState(active&&stage===4&&portraits.includes(identifier)&&identifier!==photo.current&&identifier!==photo.pending);
      photo.pending=identifier;photo.returned=false;break;
    case 'cancelPhoto':
      requireState(active&&stage===4&&photo.pending!==null);
      photo.pending=null;break;
    case 'acceptPhoto':
    case 'returnPhoto':
      requireState(moderation&&stage===4&&photo.pending!==null);
      run('INSERT INTO audit VALUES(?,?,?)','Luis',action,100);
      photo.returned=action==='returnPhoto';
      if(!photo.returned)photo.current=photo.pending;
      photo.pending=null;break;
    case 'investigate':case 'dismiss':case 'finding':case 'ban':case 'appeal':case 'uphold':case 'reverse':{
      requireState(safetyAction&&choices.some(p=>p.id===identifier));
      const ref='R'+identifier;
      requireState(one('SELECT 1 FROM reports WHERE ref=?',ref));
      const transitions={investigate:['Received','Investigating'],dismiss:['Investigating','Closed without action'],
       finding:['Investigating','Misconduct established'],ban:['Misconduct established','Banned'],
       appeal:['Banned','Appeal pending'],uphold:['Appeal pending','Ban upheld'],reverse:['Appeal pending','Ban reversed']};
      const [from,to]=transitions[action];
      requireState((cases[ref]||'Received')===from);
      if(action==='ban'||action==='reverse')run('UPDATE members SET banned=? WHERE id=?',+(action==='ban'),identifier);
      run('INSERT INTO audit VALUES(?,?,?)',action==='appeal'?'Demo applicant':'Ana',to,identifier);
      cases[ref]=to;break;
    }
    case 'signout':
      requireState(stage>0);progress.signedOut=true;break;
    case 'signin':
      requireState(progress.signedOut&&stage>0&&['email','mobile'].includes(identifier)&&['password','code'].includes(method));
      progress.signedOut=false;break;
    case 'begin':
      requireState((stage===0||stage===5)&&locations.includes(region));
      progress={email:false,mobile:false,attempt:1,signedOut:false,region};break;
    case 'emailVerified':
      requireState(progress.attempt>0&&!progress.email);progress.email=true;break;
    case 'resend':
      requireState(progress.email&&!progress.mobile&&progress.attempt>0);progress.attempt++;break;
    case 'mobileVerified':
      requireState(progress.email&&progress.attempt>0&&!progress.mobile);progress.mobile=true;break;
    case 'sample':
    case 'apply': {
      requireState(stage===0||(stage===5&&action==='apply'));
      if(action==='sample')region=locations[0];
      else {
        requireState(progress.email&&progress.mobile&&progress.attempt>0);
        region=progress.region;
      }
      progress={email:true,mobile:true,attempt:0,signedOut:false};
      requireState(locations.includes(region));
      const [city,country]=region.split(' · ')[1].split(', ');
      run('UPDATE members SET confirmed=1,returned=0,region=?,city=?,country=? WHERE id=100',region,city,country);
      if(action==='sample'){
        approve('Grace',100);launch('Jo');
        run('UPDATE members SET priorities=? WHERE id=100',values[2]);
        review('Luis',100,1,validChecks);
      }
      break;
    }
    case 'approve':requireState(staff&&stage===1);approve('Grace',100);break;
    case 'decline':requireState(staff&&stage===1);run('UPDATE members SET returned=1,confirmed=0 WHERE id=100');break;
    case 'launch':requireState(staff);launch('Jo');break;
    case 'submit':
      requireState(active&&stage===2&&aliases.includes(name)&&values.includes(priority));
      run('UPDATE members SET submitted=1,alias=?,priorities=?,version=version+1 WHERE id=100',name,priority);break;
    case 'publish':requireState(staff&&stage===3);review('Luis',100,u.version,validChecks);break;
    case 'edit':requireState(staff&&stage===3);run('UPDATE members SET submitted=0 WHERE id=100');break;
    case 'pause':requireState(active);run('UPDATE members SET withdrawn=1-withdrawn WHERE id=100');break;
    case 'ticket':case 'ticketFail':case 'ticketUncertain':case 'retryTicket':{
      requireState(active);
      if(delivery.status==='received')break;
      requireState(action==='retryTicket'?delivery.status!=='idle':delivery.status==='idle');
      delivery.attempts++;
      if(action==='ticketFail'){delivery.status='offline';break}
      // A lost acknowledgement can follow a successful insert. Keep the original reference.
      run("INSERT OR IGNORE INTO tickets VALUES('ALT-001','Profile support')");
      delivery.status=action==='ticketUncertain'?'unconfirmed':'received';
      break;
    }
    default:{
      requireState(active&&typeof action==='string');
      const match=/^(save|block|hide|send|undo-blocks|undo-hidden)-(\d+)$/.exec(action);
      requireState(match);
      const [,kind,num]=match,id=Number(num);
      if(kind.startsWith('undo-')){
        run('DELETE FROM relations WHERE actor=100 AND target=? AND kind=?',id,kind==='undo-blocks'?'block':'hide');
      }else if(kind==='send'){
        requireState(directory(100,{id}).length);
        run('INSERT OR IGNORE INTO reports VALUES(?,?)','R'+id,profiles[id].name);
      }else if(kind==='save'&&directory(100,{saved:true,id}).length){
        run("DELETE FROM relations WHERE actor=100 AND kind='save' AND target=?",id);
      }else relate(100,id,kind);
    }
   }
   revision=randomUUID();
 }
 return {snapshot,mutate,exportState,close:()=>db.close()};
}
module.exports=create;

return module.exports})();
modules['./content.cjs']=(()=>{const module={};
const {DatabaseSync}=require('node:sqlite');
const ids=new Set('how one group unlimited premium phone video couple marriage visa gift visitors admirers listed visits saved hotlist info pictures videos background balance settings preferences email whatsapp guide faq culture contact call advance giftCard directory application privacy support notifications member-funds profile'.split(' '));
module.exports=function open(file){
 const db=new DatabaseSync(file);
 db.exec('CREATE TABLE IF NOT EXISTS pages (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, draft TEXT NOT NULL, published TEXT) STRICT');
 const read=db.prepare('SELECT * FROM pages');
 const write=db.prepare('INSERT INTO pages VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,draft=excluded.draft,published=excluded.published WHERE pages.revision=excluded.revision-1');
 function published(){return Object.fromEntries(read.all().filter(x=>x.published).map(x=>[x.id,JSON.parse(x.published)]))}
 function edit(role,input){
  if(role!=='supervisor')return {code:403};
  const {operation,id,revision,title,body}=input;
  const rows=read.all();
  if(operation!=='list'){
   if(!ids.has(id)||!['draft','publish','withdraw'].includes(operation))return {code:400};
   const old=rows.find(r=>r.id===id);
   if(revision!==(old?.revision||0))return {code:409};
   if(typeof title!=='string'||!title.trim()||title.length>96||typeof body!=='string'||body.length>12000||(!body.trim()&&operation==='publish'))return {code:400};
   const draft=JSON.stringify({title:title.trim(),body:body.trim()});
   const live=operation==='publish'?draft:operation==='withdraw'?null:old?.published??null;
   if(!write.run(id,revision+1,draft,live).changes)return {code:409};
  }
  return {code:200,value:Object.fromEntries(read.all().map(x=>[x.id,{revision:x.revision,draft:JSON.parse(x.draft),published:JSON.parse(x.published)}]))};
 }
 return {edit,published,close:()=>db.close()};
}

return module.exports})();
 function demoRequest(endpoint,options){
  const operation=()=>{
   const input=JSON.parse(options.body),prefix=input.browsing?'alt-browse-v1-':'alt-preview-v1-',key=prefix+input.women;
   const stored=JSON.parse(localStorage.getItem(key)||'null');
   const old=stored&&Date.now()-stored.used<14400000?stored.data:null;
   const w=require('./workspace.cjs')(input.women,input.action==='wipe'?null:old);
   const cms=require('./content.cjs')(':memory:');
   const reply=(status,value)=>({ok:status===200,status,json:async()=>value});
   try{
    const items=JSON.parse(localStorage.getItem('alt-demo-copy')||'{}');
    for(const [id,r] of Object.entries(items)){
     if(r.published)cms.edit('supervisor',{id,operation:'publish',revision:0,...r.published});
     cms.edit('supervisor',{id,operation:'draft',revision:r.published?1:0,...r.draft})
    }
    if(endpoint==='api/content'){
     const role=w.snapshot('review').role;
     if(role!=='supervisor')return reply(403);
     if(input.operation!=='list'&&input.revision!==(items[input.id]?.revision||0))return reply(409);
     const result=cms.edit(role,{...input,revision:items[input.id]?.published?2:items[input.id]?1:0});
     if(result.code!==200)return reply(result.code);
     if(input.operation!=='list'){
      items[input.id]={...result.value[input.id],revision:input.revision+1};
      localStorage.setItem('alt-demo-copy',JSON.stringify(items))
     }
     return reply(200,items)
    }
    if(input.action&&input.action!=='wipe')w.mutate(input);
    const value=w.snapshot(input.view);
    if(value.stage===4&&value.live&&!value.role&&!value.signedOut)value.pages=cms.published();
    localStorage.setItem(key,JSON.stringify({used:Date.now(),data:w.exportState()}));
    if(input.action==='wipe')localStorage.removeItem(prefix+!input.women);
    return reply(200,value)
   }finally{w.close();cms.close()}
  };
  return navigator.locks?navigator.locks.request('alt-preview',operation):operation()
 }
 const $=id=>document.getElementById(id), root=$('screen'), pop=$('popup');
let s={women:false},page='welcome',city='',country='',drawer=false,busy=false;
let slicePage=0;
const pageSize=6;
const changes=new BroadcastChannel('alt-demo-sqlite');
const logo='<img src="photo/0.jpg" alt="Asian Love Tour" width="411" height="93">';
const btn=(label,act,cls='')=>`<button type="button" class="btn ${cls}" data-act="${act}">${label}</button>`;
const nav=(title,action,active)=>`<button data-act="${action}" class="${active?'chosen':''}">${title}</button>`;
let data=[];
const pool=()=>s.profiles;
const permitted=p=>p&&pool().includes(p);
const steps=['Start registration','Awaiting staff review','Account approved','Profile under review','Profile approved','Application returned'];
const lab=()=>`<div class="lab">Fictional demo · This browser only · No real messages or payments &nbsp; <a href="../#home">Website</a> <button data-act="reset">Reset demo</button></div>`;
const header=()=>`<header class="site-head"><div class="wrap"><a href="#home" data-act="home" class="brand">${logo}</a><nav class="rack">${nav('Website','home',page==='home')}${nav('Member','directory',member.includes(page))}${nav('Admin','review',admin.includes(page))}${s.signedOut?nav('Sign in','login',false):s.stage&&!admin.includes(page)?nav('Sign out','signout',false):''}</nav></div></header>${lab()}`;
const gate=()=>`<div class="gate" role="dialog" aria-label="Choose a view"><div class="gate-card">${logo}<span class="eyebrow">Real Love. Real People.</span><h2>Personal matchmaking for people ready for marriage.</h2><p>Choose the profiles you’d like to explore.</p><div class="gate-choices"><button class="g-man" data-act="men">I am a man<small>Looking for a wife</small></button><button class="g-woman" data-act="women">I am a woman<small>Looking for a husband</small></button></div><p class="note">Browser demo · Fictional examples · Adults 18+</p></div></div>`;
function home(){return `<section class="hero"><div class="wrap hero-grid"><div class="stack"><span class="eyebrow">Asian Love Tour · Personal matchmaking</span><h1>Real Love.<span class="sun">Real People.</span></h1><p class="lead">${s.women?'Meet men who are ready for marriage and want to build a life together.':'Meet women in the Philippines who share your commitment to marriage.'}</p><p>Tell us what matters to you in a partner. Our team reviews each profile before other members can see it.</p><div class="rack">${s.signedOut?btn('Sign in','login','hot'):s.verification?.attempt?btn('Continue verification','resume','hot'):btn(s.stage?'View my application':'Start registration',s.stage?'application':'register','hot')}${btn('Switch perspective','welcome','soft')}</div><small>18+ only · Your full profile stays private</small></div><div><div class="tiles">${s.examples.map(p=>`<figure><a href="?browse=${s.women?'women':'men'}#profile-${(s.women?8:0)+s.examples.indexOf(p)}"><img src="photo/${p.pic}.jpg" alt=""><figcaption>${p.name} · ${p.city}, ${p.code}</figcaption></a></figure>`).join('')}</div><center><small>Illustrative profiles</small></center></div></div></section><section class="wrap zone"><span class="eyebrow">How it works</span><h2>From registration to a private profile</h2><div class="cols">${[['Register once','Verify your email and mobile. Our team reviews your application.'],['Share your story','After approval and launch, complete your profile and choose what to share.'],['Explore privately','Browse members by city and save profiles to your private favourites.']].map(([h,t],i)=>`<div class="panel"><span class="eyebrow">0${i+1}</span><h3>${h}</h3><p>${t}</p></div>`).join('')}</div></section>`}
const member=['directory','saved','application','privacy','support','notifications'],admin=['review','content','safety','supportDesk','events'];
const labels={content:'Member pages',directory:'Browse profiles',saved:'Favourites',application:'My profile',privacy:'Privacy',support:'Support',notifications:'Notifications',review:'Review queue',safety:'Reports',supportDesk:'Support inbox',events:'Activity log'};
const symbols={
 star:'M12 2l3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z',
 directory:'M11 19a8 8 0 1 1 0-16 8 8 0 1 1 0 16M17 17l5 5',
 saved:'M12 21 4 13C-3 6 6-1 12 6c6-7 15 0 8 7Z',
 application:'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21v-2a8 5 0 0 1 16 0v2',
 privacy:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6',
 notifications:'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4Zm6 3q2 3 4 0',
 support:'M3 15V11a9 9 0 0 1 18 0v5q0 5-8 5M3 11h4v6H3ZM21 11h-4v6h4Z',
 place:'M12 22S4 14 4 10a8 8 0 0 1 16 0c0 4-8 12-8 12ZM9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 hide:'M3 3l18 18M9 5Q16 3 22 12l-3 4M6 7l-4 5q6 9 14 6M10 10a3 3 0 0 0 4 4',
 show:'M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 menu:'M3 6h18M3 12h18M3 18h18',
 signout:'M10 3H4v18h6M9 12h12m-5-5 5 5-5 5',
 home:'M3 10l9-8 9 8v11h-6v-7H9v7H3Z',
 check:'M5 12l5 5L20 6'
};
const icon=k=>`<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${symbols[k]}"/></svg>`;
const services=[
 ['how','How Our Service Works','Browse approved profiles, save a shortlist and contact support to discuss an introduction.'],
 ['one','1 on 1 Tour','An individual itinerary for meeting a prospective match.'],
 ['group','Group Tour','A group itinerary with organised introductions.'],
 ['unlimited','1 on 1 Unlimited','A series of individual introductions.'],
 ['premium','Premium Package','A tailored selection of introduction services.'],
 ['phone','Phone Date','A scheduled introduction by phone.'],
 ['video','Zoom Video Date','A scheduled introduction by video.'],
 ['couple','Couple Romance Tour','A shared itinerary for two people.'],
 ['marriage','Marriage Service','Information about planning a marriage.'],
 ['visa','Visa Processing','An overview of document support.'],
 ['gift','Gift Delivery Service','A gift selection and delivery request.']
];
const shortcuts=[
 ['visitors','Visited me','show'],['admirers','Favourited Me','star'],['listed','Hot Listed me','saved'],
 ['visits','My Visits','show'],['saved','My Favourites','star'],['hotlist','My Hotlist','saved']
];
const accountPages=[
 ['info','My Info','Your fictional member details.'],
 ['pictures','My Pictures','Manage your profile photo.'],
 ['videos','My Videos','Preview an introduction on this browser.'],
 ['background','Personal Background Form','Preview only. Use fictional answers. This form does not save personal information.'],
 ['balance','My Balance & History','The wallet is a simulation. The sample balance resets when you sign out, reload or reset the preview.'],
 ['settings','Account Settings','Control your visibility and check your approval notices.'],
 ['preferences','My Preferences','Choose your preferred age range and city in Advance Search.']
];
const helpPages=[...accountPages,
 ['email','Email us','Email delivery is disabled in this local preview. Use Support to try a sample ticket.'],
 ['whatsapp','WhatsApp','WhatsApp delivery is disabled in this local preview. Use Support to try a sample ticket.'],
 ['guide','Member guide','Use Search Members to filter by username, age, country and city. Open a card to see the full profile. The star saves a favourite, and the heart adds a profile to your temporary hotlist.'],
 ['faq','Frequently asked questions','How do I update my photo? Open My Account, then My profile. A reviewer checks replacement photos before other members can see them.'],
 ['culture','Culture & History','Explore the Philippines through its languages and traditions. Cebuano is widely spoken in Cebu. Ask a potential match which language they prefer and what traditions matter to their family.'],
 ['contact','Contact us','Open Support to try a private sample ticket. This local prototype sends no messages.'],
 ['call','Call Request','Choose a convenient time for a sample introduction.'],
 ['advance','Advance Search','Search by username, country, city and age.'],
 ['giftCard','Send Her Gift','Gift delivery preview.']
];
let feature='',collapsed=false,night=false,walletActive=false;
const sampleWallet={balance:0,ordered:false,entries:[]};
function clearWallet(){Object.assign(sampleWallet,{balance:0,ordered:false,entries:[]})}
function mayUseWallet(){return s.stage===4&&s.live&&!s.signedOut&&!s.women}
async function openWallet(){
 if(!mayUseWallet()&&!await sync('',{},'directory'))return;
 if(!mayUseWallet())return;
 if(page!=='directory'&&!await sync('',{},'directory'))return;
 if(!mayUseWallet())return;
 feature='';selectedProfile=null;drawer=false;walletActive=true;
 history.replaceState(null,'','#member-funds');render();window.scrollTo(0,0);
 const title=root.querySelector('.wallet h2');title.tabIndex=-1;title.focus()
}
const hotlists=[new Set(),new Set()];
const hot=()=>hotlists[Number(!!s.women)];
const entriesByKey=new Map([...services,...helpPages,...shortcuts].map(item=>[item[0],item]));
const groupsOpen=new Set(['Our Services']);
const routeButton=(key,title)=>`<button data-act="section-${key}" ${key===feature?'aria-current="page"':''}>${title}</button>`;
function refMenus(side){
 const group=(title,body)=>`<details class="navGroup" ${groupsOpen.has(title)?'open':''}><summary>${title}</summary>${body}</details>`;
 return `<a href="../#home" class="navHome">Home</a>
 ${group('Our Services',services.map(([k,t])=>routeButton(k,t)).join(''))}
 ${group('My Account','<button data-act="application">My Profile</button>'+accountPages.map(([k,t])=>routeButton(k,t)+(k==='balance'&&!s.women?'<a href="#member-funds">Add Funds</a>':'')).join(''))}
 ${group('Members Info',side('directory')+routeButton('advance','Advance Search')+shortcuts.map(([k,t])=>k==='saved'?side(k):routeButton(k,t)).join(''))}
 ${group('Guides',routeButton('guide','Member guide')+routeButton('how','How Our Service Works'))}
 ${group('FAQ’S',routeButton('faq','Frequently asked questions'))}
 ${group('Culture & History',routeButton('culture','Philippines'))}
 ${group('Contact us',routeButton('contact','Contact options')+routeButton('email','Email us')+routeButton('whatsapp','WhatsApp')+side('support'))}
 <div class="memberTools">${side('directory')}${side('saved')}${side('application')}${side('notifications')}${side('privacy')}${side('support')}</div>
 <div class="promoLinks">${routeButton('group','View Upcoming Asian Love Tours')}${routeButton('video','Ready for Video Date?')}</div>`;
}
function activityBar(){
 return '<nav class="quickLinks" aria-label="Member shortcuts">'+shortcuts.map(([k,t,i])=>{
 const count=k==='saved'?s.saved.length:k==='hotlist'?pool().filter(p=>hot().has(p.id)).length:0;
 return `<button data-act="${k==='saved'?k:'section-'+k}" ${(feature||page)===k?'aria-current="page"':''}>${icon(i)}${t}<small>${count}</small></button>`
 }).join('')+'</nav>';
}
function featureView(){
 const [key,title,description]=entriesByKey.get(feature);
 if(key==='hotlist'){
 const profiles=pool().filter(p=>hot().has(p.id));
 return '<p class="navNote">Private shortlist for this tab. Cleared on sign out or reload.</p><div class="cols">'+(profiles.map(card).join('')||panel('Your hotlist is empty','Use the heart on a profile to add it here.',btn('Browse profiles','directory','hot')))+'</div>'
 }
 if(shortcuts.some(item=>item[0]===key))return panel('Design preview · '+title,'No activity to show. Visitor and interest tracking are off. No member activity is recorded.',btn('Search Members','directory','soft'));
 const contactLinks='<div class="contactChoices">'+routeButton('email','Email us')+routeButton('whatsapp','WhatsApp')+'</div>';
 if(key==='videos')return videoEditor();
 if(key==='info')return panel(s.name,s.region+' · '+s.values,btn('My Profile','application','soft'));
 if(key==='pictures')return photoPanel();
 if(key==='background')return '<div class="panel"><p>'+description+'</p><label>What matters to me<select><option>Family</option><option>Honesty</option><option>Mutual respect</option></select></label><label>Interests<select><option>Cooking</option><option>Music</option><option>Reading</option></select></label></div>';
 if(key==='balance')return panel(title,description,s.women?'':'<a href="#member-funds">Add Funds and view balance history</a>');
 if(key==='settings')return panel(title,description,btn('Privacy','privacy','soft')+btn('Notifications','notifications','soft'));
 if(key==='preferences')return panel(title,description,routeButton('advance','Advance Search'));
 if(s.pages?.[key]&&['guide','faq','culture','contact','email','whatsapp'].includes(key))return (['contact','faq'].includes(key)?contactLinks:'')+btn('Support','support','soft');
 if(key==='faq')return contactLinks+'<div class="faqList">'+[
 ['How do I update my photo?',description.split('? ')[1]],
 ['How do I hide my profile?','Choose Privacy, then Hide my profile. You can restore visibility from the same screen.'],
 ['How do I save a profile?','Select the star on a profile. Find it again under My Favourites.'],
 ['Who can see my hotlist?','Only this browser tab holds your temporary list.'],
 ['Can I view a profile before approval?','The directory opens after approval and launch.'],
 ['How do I report a concern?','Open the profile and select Report profile.']
 ].map(([q,t],i)=>'<details '+(i<2?'open':'')+'><summary>'+q+'</summary><p>'+t+'</p></details>').join('')+'</div>';
 const service=services.some(item=>item[0]===key)||key==='call'||key==='giftCard';
 return (service||key==='contact'?contactLinks:'')+panel(service?'Design preview · '+title:title,(s.pages?.[key]?'':description)+(service?' This service is shown for design review only. No bookings, calls or payments are made.':''),btn('Search Members','directory','soft')+btn('Support','support','hot')+(['phone','video'].includes(key)?routeButton('call','Call Request'):''));
}
document.addEventListener('toggle',e=>{
 if(e.target.matches?.('.navGroup')){
 const name=e.target.querySelector('summary').textContent;
 if(e.target.isConnected)groupsOpen[e.target.open?'add':'delete'](name)
 }
},true);
async function openSection(key){
 if(!entriesByKey.has(key))return;
 if(!await sync('',{},key==='pictures'?'application':'directory'))return;
 if(!s.live||s.stage!==4||s.signedOut)return;
 feature=key;history.replaceState(null,'','#section-'+key);render();focusPage();
 if(key==='advance')$('lookup')?.focus()
}
function memberShell(content=''){
 const copy=s.pages?.[walletActive?'member-funds':selectedProfile!==null?'profile':feature||page];
 const preview=s.stage&&!s.signedOut;
 const side=k=>`<button data-act="${k}" ${page===k?'aria-current="page"':''}>${icon(k)}${labels[k]}${k==='saved'&&s.saved.length?'<b>'+s.saved.length+'</b>':''}</button>`;
 return `<div class="club ${collapsed?'collapsed':''} ${night?'night':''}">
 <aside class="${drawer?'open':''}" id="memberMenu"><a class="identity" href="../#home"><span aria-hidden="true">${logo}</span><span>${logo}</span></a>
 <nav aria-label="Member">
 ${preview&&s.live&&s.stage===4&&!s.women?'<a class="fundLink" href="#member-funds">My Balance: $'+sampleWallet.balance+' <b>Add Funds</b></a>':''}
 <a class="searchMembers" href="#directory">${icon('directory')}Search Members</a>
 ${preview&&s.live&&s.stage===4?refMenus(side):member.map(side).join('')}
 <hr><a class="originalHome" href="../#home">${icon('home')}Website</a>${preview?side('signout'):''}</nav></aside>
 <div class="desk"><div class="utility">
 <button data-act="drawer" aria-controls="memberMenu" class="drawer" aria-label="Member menu">${icon('menu')}</button>
 <a class="mobileLogo" data-act="home" href="#home">${logo}</a>
 ${preview&&s.stage===4&&s.live?`<div class="refTools">
 <button data-act="collapse" aria-label="Toggle sidebar">${icon('menu')}</button>
 <form id="quickFind"><input type="search" placeholder="Search..." aria-label="Search members by username" maxlength="60"></form>
 <button data-act="region" aria-label="Region">${s.women?'🇵🇭':'🇦🇺'}</button>
 <button data-act="shortcuts" aria-label="All shortcuts">⊞</button>
 <button data-act="section-how" aria-label="Services"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 8h16l1 13H3zM8 10V6a4 4 0 018 0v4"/></svg></button>
 <button data-act="fullscreen" aria-label="Full screen">⛶</button>
 <button data-act="night" aria-label="Toggle dark theme">☾</button></div>`:''}
 <nav aria-label="Preview areas">${nav('Website','home')}${nav('Member','directory',true)}${nav('Admin','review')}</nav>
 <div class="account">${preview?`<button aria-label="Open notifications" data-act="notifications">${icon('notifications')}</button><button data-act="application" aria-label="${s.name||'My account'} — My profile"><span aria-hidden="true" class="monogram" data-letter="${s.name?.slice(0,1)||'M'}"></span><strong>${s.name||'My account'}</strong></button><button class="mobileExit" aria-label="Sign out" data-act="signout">${icon('signout')}</button>`:s.signedOut?nav('Sign in','login'):'<small>Browser demo</small>'}</div>
 </div>
 ${preview&&s.stage===4&&s.live?activityBar():''}
 <main class="zone"><div class="headingRow"><h2>${copy?safeText(copy.title):feature?entriesByKey.get(feature)[1]:labels[page]}</h2>${preview&&page!=='application'&&page!=='notifications'?`<button class="accountLink" data-act="application">${s.stage===4?'My profile':steps[s.stage]} →</button>`:''}</div>
 ${article(copy)}${content||memberView()}</main>${lab()}</div></div>`
}
Object.assign(labels,{home:'Website',signout:'Sign out'});
let term='',sort='default',ages='';
function clearFilters(){term=country=city=ages='';sort='default';slicePage=0}
// Interests are illustrative copy for the sixteen fictional fixtures only.
const sampleDetails=[
 ['Family gatherings','Baking','Coastal walks','Someone who makes time for both our families.'],
 ['Reading','Photography','Live music','A good listener who enjoys long conversations.'],
 ['Cooking','Local markets','Dancing','Someone who laughs easily and likes having friends over.'],
 ['Running','Art galleries','Coffee','A partner who celebrates the things we each work towards.'],
 ['Choir','Reading','Gardening','Someone who shares my faith and likes a quiet evening at home.'],
 ['Dogs','Swimming','Baking','Someone who remembers the little things.'],
 ['Hiking','Podcasts','Pottery','A partner who is open to learning something new together.'],
 ['Gardening','Picnics','Painting','Someone who enjoys growing a home together.'],
 ['Family dinners','Fishing','Cycling','Someone who feels at home around a busy dinner table.'],
 ['History','Piano','Reading','A partner who speaks openly and listens with care.'],
 ['Cooking','Cricket','Beaches','Someone with a sense of humour and a favourite recipe to share.'],
 ['Design','Walking','Film','A partner who takes an interest in my work and shares their own.'],
 ['Volunteering','Guitar','Hiking','Someone who makes time for their community.'],
 ['Woodwork','Camping','Pets','A kind person who values reliability.'],
 ['Museums','Cycling','Chess','Someone who asks good questions and enjoys planning together.'],
 ['Gardening','Jazz','Photography','A partner who likes the simple routines we can build together.']
];
function card(p){
 const saved=s.saved.includes(p.id),hidden=s.hidden.includes(p.id);
 return `<article class="tile"><button class="cover" data-act="read-${p.id}" aria-label="View ${p.name}"><img alt="" src="photo/${p.pic}.jpg"></button>
 <span class="sampleTag">Sample</span><div class="identityLine"><button data-act="read-${p.id}">${p.name}, ${p.age}</button><span>${icon('place')}${p.city}, ${p.code}</span></div>
 <div class="cardActions">
 <button aria-label="${hidden?'Unhide me for':'Hide me from'} ${p.name}" title="${hidden?'Show':'Hide'} my profile ${hidden?'to':'from'} ${p.name}" data-act="${hidden?'undo-hidden':'hide'}-${p.id}">${icon(hidden?'show':'hide')}${hidden?'Unhide me':'Hide me'}</button>
 <button data-act="save-${p.id}" aria-label="${saved?'Saved':'Add to Favourite'} ${p.name}" aria-pressed="${saved}">${icon('star')}${saved?'Saved':'Add to Favourite'}</button>
 <button aria-label="${hot().has(p.id)?'Remove from':'Add to'} Hot List ${p.name}" aria-pressed="${hot().has(p.id)}" data-act="hot-${p.id}">${icon('saved')}${hot().has(p.id)?'Remove from':'Add to'} Hot List</button>
 </div></article>`
}
let selectedProfile=null,returnScroll=0;
function profileDetail(p){
 if(selectedProfile===null)returnScroll=scrollY;
 selectedProfile=p.id;
 history.pushState(null,'','#profile-'+p.id);
 render();window.scrollTo(0,0);$('profileName')?.focus();
}
function closeDetail(){
 const old=selectedProfile;
 selectedProfile=null;
 history.replaceState(null,'','#'+(feature?'section-'+feature:page));
 render();window.scrollTo(0,returnScroll);
 root.querySelector('[data-act="read-'+old+'"]')?.focus({preventScroll:true});
}
function portraitsFor(p){
 // The supplied HTML includes six views of a single sample profile.
 return p.pic===15?[15,16,17,18,19,20]:[p.pic]
}
// Member-selected clips remain local to this tab, separate from directory fixtures.
let myClip='',clipCheck=0;
function clearClip(){
 clipCheck++;
 if(myClip)URL.revokeObjectURL(myClip);
 myClip='';
}
function videoEditor(){
 return `<section class="panel introEditor"><h3>My introduction</h3>
 <p>Choose a video to preview on this browser. Only you can see it. Reloading or signing out clears the clip.</p>
 ${myClip?`<video controls playsinline preload="metadata" aria-label="My intro preview" src="${myClip}"></video>`:''}
 <label>${myClip?'Replace video':'Add video'}<input type="file" accept="video/mp4,video/webm,video/quicktime" id="clipPicker"></label>
 <p role="status" id="clipStatus">MP4, WebM or compatible MOV</p>
 ${myClip?btn('Remove video','removeClip','soft'):''} ${btn('My Profile','application','soft')}</section>`
}
document.addEventListener('change',e=>{
 if(e.target.id!=='clipPicker')return;
 const file=e.target.files[0];if(!file)return;
 const request=++clipCheck,url=URL.createObjectURL(file),probe=document.createElement('video');
 const status=$('clipStatus');status.textContent='Checking playback…';
 const finish=ok=>{
  probe.onerror=probe.onloadeddata=null;probe.removeAttribute('src');probe.load();
  if(!ok||request!==clipCheck||!status.isConnected){
   URL.revokeObjectURL(url);
   if(status.isConnected&&request===clipCheck)status.textContent='This video cannot play here. Try an MP4 or WebM video.';
   return
  }
  clearClip();myClip=url;render();$('clipPicker')?.focus()
 };
 probe.onloadeddata=()=>finish(probe.videoWidth>0);
 probe.onerror=()=>finish(false);probe.preload='auto';probe.src=url;
});
function gallery(p){
 const photos=portraitsFor(p),demo=p.pic===15;
 const tiles=photos.slice(0,demo?4:5).map((pic,i)=>
 `<button data-act="photo-${p.id}-${i}" aria-label="Open photo ${i+1} of ${photos.length}"><img src="photo/${pic}.jpg" alt="">${i===3&&photos.length>4?'<span>+'+(photos.length-4)+'</span>':''}</button>`);
 if(demo)tiles.splice(1,0,`<button class="introMovie" data-act="intro-${p.id}" aria-label="Play sample introduction video"><img src="photo/16.jpg" alt=""><b>▶ INTRO</b><span><i>▶</i></span></button>`);
 return `<div class="photoStrip ${photos.length===1?'solo':''}">${tiles.join('')}</div>`
}
function viewPhoto(p,index){
 const photos=portraitsFor(p),count=photos.length;
 if(!photos.includes(photos[index]))return;
 modal(p.name+' · '+(index+1)+' of '+count,`<img class="largePortrait" src="photo/${photos[index]}.jpg" alt="${p.name}, photo ${index+1}">
 ${count>1?'<div class="split">'+btn('← Previous','photo-'+p.id+'-'+((index+count-1)%count),'soft')+btn('Next →','photo-'+p.id+'-'+((index+1)%count),'soft')+'</div>':''}`);
}
function fullProfile(p){
 const [one,two,three,ideal]=sampleDetails[p.id];
 const others=pool().filter(x=>x.id!==p.id).sort((a,b)=>Number(b.city===p.city)-Number(a.city===p.city)).slice(0,4);
 const hidden=s.hidden.includes(p.id),saved=s.saved.includes(p.id);
 return `<article class="memberDetail">
 <button class="backList" data-act="close">← Back to ${labels[page].toLowerCase()}</button>
 <section class="introSheet">
 ${gallery(p)}
 <div class="introSummary">
 <button class="faceBadge" data-act="photo-${p.id}-0"><img src="photo/${p.pic}.jpg" alt="Portrait of ${p.name}"></button>
 <div><h2 id="profileName" tabindex="-1">${p.name}, ${p.age}</h2>
 <p>${p.city}, ${p.code}</p><small>Sample profile</small></div>
 <span class="profileId">ID: ${1001+p.id}</span>
 <button class="starToggle" data-act="save-${p.id}" aria-label="Favourite ${p.name}" aria-pressed="${saved}">${icon('star')}</button>
 </div>
 <div class="profileActions"><button data-act="hot-${p.id}">${icon('saved')}${hot().has(p.id)?'Remove from':'Add to'} hotlist</button><button data-act="save-${p.id}" aria-pressed="${saved}">${icon('star')}${saved?'Remove favourite':'Add to favourites'}</button>
 <button data-act="${hidden?'undo-hidden':'hide'}-${p.id}">${icon(hidden?'show':'hide')}${hidden?'Undo profile hide':'Hide me from '+p.name}</button>${routeButton('video','Video Chat With me')}${routeButton('call','Call Me')}${routeButton('couple','Date With Me')}${routeButton('gift',s.women?'Send Him Gift':'Send Her Gift')}</div>
 ${hidden?'<small>Your profile is hidden from this member.</small>':''}</section>
 <section class="factSheet"><div><b>Age</b>${p.age}</div><div><b>City</b>${p.city}</div><div><b>Country</b>${p.code}</div><div><b>Interests</b>${one}, ${two}, ${three}</div></section>
 <section><h3>About me</h3><p>${p.story}</p></section>
 <section><h3>My interests</h3><p>${[one,two,three].join(' · ')}</p></section>
 <section><h3>My ideal partner</h3><p>${ideal}</p></section>
 <div class="profileSafety"><button data-act="report-${p.id}">Report profile</button><button data-act="block-${p.id}">Block ${p.name}</button></div>
 ${others.length?`<h3>Recommended profiles</h3><div class="cols">${others.map(x=>card(x).replaceAll('data-act="read-','data-act="details-')).join('')}</div>`:''}
 </article>`;
}
function directoryTools(all){
 const choices=(entries,current)=>entries.map(([v,l])=>`<option value="${v}" ${v===current?'selected':''}>${l}</option>`).join('');
 return `<div class="findBar">
 <label>Username<div class="nameField">${icon('directory')}<input id="lookup" type="search" placeholder="Search profiles" maxlength="60"></div></label>
 <label>Country<select id="country"><option value="">All countries</option>${options(all.map(p=>p.code),country)}</select></label>
 <label>City<select id="city"><option value="">All cities</option>${options(all.filter(p=>!country||p.code===country).map(p=>p.city),city)}</select></label>
 <label>Age<select id="ages">${choices([['','Any age'],['18','18–29'],['30','30–39'],['40','40–49'],['50','50+']],ages)}</select></label>
 <button data-act="clear">Clear</button></div>`
}

function shell(){const staff=admin.includes(page),list=staff?admin.filter(k=>s.permissions.includes(k)||k==='content'&&s.role==='supervisor'):member;
return `<div class="wrap zone"><div class="split"><span class="eyebrow">${staff?'Admin':'Member'} area</span>${btn('☰ Menu','drawer','soft drawer')}</div><div class="work"><aside class="${drawer?'open':''}">${list.map((k,i)=>nav(['◉','♡','◇','☷','?','✉'][i]+' &nbsp; '+labels[k],k,k===page)).join('')}</aside><main><h2>${feature?entriesByKey.get(feature)[1]:labels[page]}</h2><br>${staff?staffView():memberView()}</main></div></div>`}
const panel=(h,t,b='')=>`<div class="panel"><h3>${h}</h3><p>${t}</p><div class="rack">${b}</div></div>`;
const options=(a,v)=>[...new Set(a)].map(x=>`<option ${v===x?'selected':''}>${x}</option>`).join('');
// The demo uses three framing variants of a single fictional portrait.
function demoPortrait(id,label,tiny=false){
 const base=s.women?37:44;
 const variant=(s.women?[37,15,38]:[44,45,46]).indexOf(id);
 return `<span class="portrait-frame ${tiny?'tiny':''}" data-photo="${id}"><img class="crop${variant}" src="photo/${base}.jpg" alt="${label}"></span>`;
}
const portrait=(id,label)=>`<figure class="picture">${demoPortrait(id,label)}<figcaption>${label}</figcaption></figure>`;
function photoPanel(){
 const {current,pending,returned}=s.photo;
 const notice=pending!==null?'The new photo is waiting for staff review. Your approved photo stays in place.':returned?'The reviewer returned this photo. Choose a different sample portrait.':'Only approved photos appear in the directory.';
 return `<section class="panel own">
 <div class="profileBand">${demoPortrait(current,'Approved portrait')}<div><h3>${s.name}</h3><span>${s.region.split(' · ').pop()}</span></div></div>
 <div class="split"><div><small>What matters to me</small><h3>${s.values}</h3></div><span class="tag">${s.paused?'Hidden':'Profile approved'}</span></div>
 <hr><h3>Introduction video</h3>
 ${myClip?`<video class="myIntro" controls playsinline aria-label="Private intro preview" src="${myClip}"></video>`:''}
 ${routeButton('videos',myClip?'Manage video':'Add video')}<hr><h3>Profile photos</h3>
 <div class="rack">${portrait(current,'Approved')}${pending!==null?portrait(pending,'Awaiting review'):''}</div>
 <p role="status">${notice}</p><div class="rack">${btn(pending!==null?'Change submission':'Replace photo','pickPhoto','hot')}
 ${pending!==null?btn('Withdraw submission','cancelPhoto','soft'):''}${btn('Check visibility','seeAs','soft')}</div></section>
 <br>${btn('Browse profiles','directory')}`;
}
function photoQueue(){
 if(!s.photo?.pending)return '';
 return '<br>'+panel('Replacement photo',s.name+' · The existing photo remains approved until you accept the new one.',btn('Review replacement','comparePhotos','hot'));
}
function casePanel(c){
 const actions={
 'Received':[['Start investigation','investigate']],
 'Investigating':[['Close without action','dismiss'],['Record proven misconduct','finding']],
 'Misconduct established':[['Review permanent ban','confirmBan']],
 'Banned':[['Simulate member appeal','appeal']],
 'Appeal pending':[['Uphold ban','uphold'],['Reverse ban','reverse']]
 };
 return row(c.name+' · '+c.status,(actions[c.status]||[]).map(([title,act])=>btn(title,act+'-'+c.id,'soft')).join(''));
}

function memberView(){
 if(s.signedOut)return panel('Signed out','Sign back in to return to your sample application.',btn('Sign in','login','hot'));
 if(s.verification?.attempt)return panel('Finish verification','Your application will enter the review queue after both steps.',btn('Continue verification','resume','hot'));
 if(page==='notifications'&&s.stage)return panel('Sample inbox','These previews stay on this browser. No messages were delivered.')+
 (s.notices.map(n=>row(n,btn('Preview',n.startsWith('Launch')?'launchNote':'approvalNote','soft'))).join('')||'<p>No notifications yet.</p>');

 if(page==='application'&&s.stage===4)return photoPanel();
 if(page==='application'||!s.stage||s.stage<2||!s.live||s.stage===5){
 const copy=['Use the fictional sample details to try the application process.','Your email and mobile are verified. You can follow the review in Admin.','Your application is approved. '+(s.live?'Complete your profile for review.':'We’ll let you know when member access opens.'),'Your profile stays private while the team reviews it.','Your demo profile has passed both reviews.','Review your sample details before resubmitting.'];
 return panel(steps[s.stage],copy[s.stage],!s.stage||s.stage===5?btn('Start registration','register','hot')+(!s.stage?btn('Load approved sample','sample','soft'):''):s.stage===2&&s.live?btn('Complete profile','complete','hot'):s.stage===4?btn('Browse profiles','directory','hot'):btn('Open admin preview','review'))}
 if(page==='privacy')return panel('Profile visibility',s.paused?'Your profile is hidden.':'Your profile is visible only after review.',btn(s.paused?'Show my profile':'Hide my profile','pause','soft'))+['blocks','hidden'].map(k=>`<br><h3>${k==='blocks'?'Blocked members':'Hidden from'}</h3>${s[k].map(i=>row(s.labels[i],btn('Undo','undo-'+k+'-'+i,'soft'))).join('')||'<p>None</p>'}`).join('');
 if(page==='support'){
   const {status,attempts}=s.delivery;
   const notes={idle:'Only the ticket reference and topic go to the simulated support inbox.',offline:'The sample inbox was offline. Your ticket is saved here. Retry when ready.',unconfirmed:'The inbox didn’t confirm receipt. Retry with the same reference to avoid creating a duplicate.',received:'The sample support inbox received one ticket.'};
   const controls=status==='idle'?btn('Create sample ticket','ticket','hot'):status==='received'?btn('View support inbox','supportDesk','hot'):btn('Retry ticket','retryTicket','hot');
   return panel('Profile support · ALT-001',`<span role="status">${notes[status]}</span>`,controls)+
    (status==='idle'?`<details class="retry-lab"><summary>Test a delivery problem</summary><p>No messages leave this browser.</p><div class="rack">${btn('Inbox offline','ticketFail','soft')}${btn('Confirmation lost','ticketUncertain','soft')}</div></details>`:`<p class="subtle">Delivery attempts · ${attempts}</p>`);
 }
 if(selectedProfile!==null){
   const shown=pool().find(x=>x.id===selectedProfile);
   if(shown)return fullProfile(shown);
   selectedProfile=null;history.replaceState(null,'','#'+page);
 }
 if(feature&&feature!=='advance')return featureView();
 const all=pool().filter(permitted).filter(p=>page!=='saved'||s.saved.includes(p.id)),visible=all.filter(p=>(!country||p.code===country)&&(!city||p.city===city)&&p.name.toLowerCase().includes(term.trim().toLowerCase())&&(!ages||(p.age>=Number(ages)&&p.age<({18:30,30:40,40:50,50:Infinity})[ages])));
 if(sort==='name')visible.sort((a,b)=>a.name.localeCompare(b.name));
 if(sort==='young'||sort==='old')visible.sort((a,b)=>sort==='young'?a.age-b.age:b.age-a.age);
 const pages=Math.ceil(visible.length/pageSize);
 slicePage=Math.max(0,Math.min(slicePage,pages-1));
 const paged=visible.slice(slicePage*pageSize,(slicePage+1)*pageSize);
 const pager=pages>1?`<nav class="split page-steps" aria-label="Profile pages"><button data-act="previous" class="btn soft" ${slicePage===0?'disabled':''}>Previous</button><span aria-live="polite">Page ${slicePage+1} of ${pages}</span><button class="btn soft" data-act="next" ${slicePage+1===pages?'disabled':''}>Next</button></nav>`:'';
 const reset=term||ages||country||city;
 return `${feature==='advance'?'<h3>Advance Search</h3>':''}${directoryTools(all)}
 <div class="resultLine"><strong role="status">${visible.length} ${visible.length===1?'profile':'profiles'}</strong>
 ${feature==='advance'?'':routeButton('advance','Advance Search')}<label>Sort by<select id="sort">${[['default','Default'],['name','Username'],['young','Age ↑'],['old','Age ↓']].map(([k,v])=>`<option value="${k}" ${sort===k?'selected':''}>${v}</option>`).join('')}</select></label></div>
 <div class="cols">${paged.map(card).join('')||panel('No profiles here',reset?'Try another name or adjust your filters.':page==='saved'?'Select Favourite on a profile to save it here.':'No profiles are available.',reset?btn('Clear filters','clear'):btn('Browse all','directory'))}</div>${pager}`
}
const row=(text,actions='')=>`<div class="split lineitem"><strong>${text}</strong><div class="rack">${actions}</div></div>`;
const roleNames={supervisor:'Super Admin',applications:'Application reviewer',profiles:'Profile reviewer',support:'Support',safety:'Safety reviewer'};
const pageNames=new Map([...services,...helpPages,...shortcuts,...member.map(k=>[k,labels[k]]),['member-funds','Add Funds'],['profile','Profile details']].map(([k,t])=>[k,t]));
let editingId='how',edits={},writing=false;
const safeText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function article(item){
 if(!item)return '';
 return '<article class="panel pageCopy">'+item.body.split(/\n\s*\n/).map(text=>text.startsWith('## ')?'<h3>'+safeText(text.slice(3))+'</h3>':'<p>'+safeText(text)+'</p>').join('')+'</article>'
}
function editor(){
 const record=edits[editingId],draft=record?.draft||{title:pageNames.get(editingId),body:''};
 const status=r=>!r?'Default':!r.published?'Draft':JSON.stringify(r.published)===JSON.stringify(r.draft)?'Published':'Draft changes';
 return `<div class="panel cms"><span class="eyebrow">Super Admin · Browser demo</span>
 <label>Member page<select id="cmsPage">${[...pageNames].map(([id,t])=>`<option value="${id}" ${id===editingId?'selected':''}>${safeText(t)} · ${status(edits[id])}</option>`).join('')}</select></label>
 <label>Page title<input id="cmsTitle" maxlength="96" value="${safeText(draft.title)}"></label>
 <label>Page content<textarea id="cmsBody" maxlength="12000" rows="9" placeholder="Write the introduction or page copy here…">${safeText(draft.body)}</textarea></label>
 <small>Leave a blank line between paragraphs. Start a paragraph with ## for a heading. On interactive pages, this text appears above the controls.</small>
 <div class="rack"><button class="btn soft" data-edit="draft">Save draft</button><button class="btn soft" data-edit="preview">Preview</button><button class="btn hot" data-edit="publish">Publish to members</button>${record?.published?'<button class="btn soft" data-edit="withdraw">Unpublish</button>':''}</div>
 <p id="cmsStatus" role="status">${status(record)} · Changes are saved separately from sample accounts on this browser.</p></div>`
}
async function editorial(operation,values={}){
 const r=await demoRequest('api/content',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({browsing,women:s.women,operation,...values})});
 if(!r.ok)throw Error(r.status===409?'This page changed elsewhere. Copy your edits and refresh before saving.':r.status===403?'Only the Super Admin preview can edit pages.':'Could not save. Check the title and content, then retry.');
 return r.json()
}
function dirtyPage(){
 if(page!=='content'||!$('cmsBody'))return false;
 const saved=edits[editingId]?.draft;
 return $('cmsBody').value!==(saved?.body||'')||$('cmsTitle').value!==(saved?.title||pageNames.get(editingId))
}
window.addEventListener('beforeunload',e=>{if(dirtyPage()){e.preventDefault();e.returnValue=true}});
document.addEventListener('change',e=>{
 if(e.target.id==='cmsPage'){
 if(dirtyPage()&&!confirm('Discard unsaved changes and switch pages?')){e.target.value=editingId;return}
 editingId=e.target.value;render();$('cmsPage').focus()}
});
document.addEventListener('click',async e=>{
 const op=e.target.closest('[data-edit]')?.dataset.edit;
 if(!op||writing||page!=='content')return;
 const title=$('cmsTitle').value.trim(), body=$('cmsBody').value.trim();
 if(!title||(!body&&op==='publish')){$('cmsStatus').textContent='Enter a title and add content before publishing.';return}
 if(op==='preview')return modal(safeText(title),article({body})+btn('Back to editor','close','soft'));
 if(op==='withdraw'&&!confirm('Return this page to its default content? Your draft will stay available.'))return;
 const id=editingId;
 writing=true;
 const controls=[...root.querySelectorAll('.cms input,.cms textarea,.cms select,.cms button')];
 controls.forEach(el=>el.disabled=true);
 try{
  const updated=await editorial(op,{title,body,id,revision:edits[id]?.revision||0});
  if(page==='content'&&s.role==='supervisor'){
   edits=updated;render();$('cmsStatus').textContent={draft:'Draft saved. Member view unchanged.',publish:'Published to approved members on this browser.',withdraw:'Unpublished. Draft retained.'}[op]
  }
  if(op!=='draft')changes.postMessage('pages')
 }catch(error){if($('cmsStatus'))$('cmsStatus').textContent=error.message}
 finally{writing=false;controls.forEach(el=>el.disabled=false)}
});

function staffView(){
 const choose=`<label>Preview a staff role<select id="role">${Object.entries(roleNames).map(([id,label])=>`<option value="${id}" ${s.role===id?'selected':''}>${label}</option>`).join('')}</select></label><small>Role simulator · Switch roles to compare what each team can see.</small><br><br>`;
 if(page==='content'&&s.role==='supervisor')return choose+editor();
 return choose+(s.permissions.includes(page)?staffContent():panel('Restricted view','This role has a separate workspace.',btn('Open '+labels[s.permissions[0]],s.permissions[0],'hot')));
}
function staffContent(){
 if(page==='events')return panel('Simulated delivery','Each approval and launch notice is recorded once per channel.')+(s.notices.map(n=>row(n)).join('')||'<p>No notifications yet.</p>');
 if(page==='supportDesk')return s.tickets.map(t=>row(t)).join('')||'<p>No support requests.</p>';
 if(page==='safety')return panel('Confidential sample cases','A report starts a review. Only a confirmed finding can lead to a ban. One appeal is available. All decisions here affect fictional profiles only.')+(s.cases.map(casePanel).join('')||'<p>No reports.</p>');
 return panel(s.live?'Demo launched':'Pre-launch','This switch only changes this browser’s fictional workspace.',s.live?btn('View member area','directory'):s.permissions.includes('launch')?btn('Go live in demo','launch','hot'):'') +photoQueue()+'<br><h3>Applications</h3>'+(!s.stage?panel('Queue empty','Create a fictional application to review it here.',btn('Start registration','register')):row(s.name+' · '+steps[s.stage],s.stage===1&&s.permissions.includes('approve')?btn('Review application','appreview'):s.stage===3&&s.permissions.includes('publish')?btn('Review profile','profilecheck'):''))}
let returnAction;
function modal(title,content){
 if(!pop.open)returnAction=document.activeElement?.dataset?.act;
 pop.setAttribute('aria-labelledby','dialogHeading');
 pop.innerHTML=`<div class="stack"><div class="split"><span class="eyebrow">Browser demo</span><button class="closex" aria-label="Close" data-act="close">×</button></div><h2 id="dialogHeading" tabindex="-1">${title}</h2>${content}</div>`;
 if(!pop.open)pop.showModal();
 $('dialogHeading').focus();
}
pop.addEventListener('close',()=>{
 if(pop.open)return;
 $('introPlayer')?.pause();
 const trigger=returnAction&&root.querySelector('[data-act="'+returnAction+'"]');
 if(trigger?.getClientRects().length)trigger.focus({preventScroll:true});
 else if(document.activeElement===document.body)focusPage();
});
function focusPage(){
 const heading=root.querySelector('.gate h2')||root.querySelector('main h2,.hero h1');
 if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
}
function verificationDialog(){
 const check=s.verification;
 if(!check.email)return modal('Confirm your email','<p>Step 1 of 2 · orchid7@example.test</p><small>Simulate opening your confirmation link. No real email will be sent.</small>'+btn('Confirm sample email','emailVerified','hot'));
 if(!check.mobile)return modal('Verify your mobile',`<p>Step 2 of 2 · Mobile ending 0100</p><small role="status">Email confirmed. Sample SMS request ${check.attempt}. No real SMS was sent.</small>${btn('Simulate correct code','mobileVerified','hot')}${btn('Request another sample code','resend','soft')}`);
 return modal('Ready for review','<p>Both sample checks passed. Submit your application to the demo review queue.</p>'+btn('Submit application','apply','hot'));
}
function render(){
 if(walletActive&&mayUseWallet())return prepaidPreview();
 walletActive=false;
 const focus=document.activeElement;
 const oldAction=focus?.dataset?.act;
 const oldId=focus?.id;
 root.innerHTML=page==='welcome'?'<div inert>'+header()+home()+'</div>'+gate():member.includes(page)?memberShell():header()+(page==='home'?home():shell());
 if($('lookup'))$('lookup').value=term;
 const menu=root.querySelector('[data-act=drawer]');
 if(menu)menu.setAttribute('aria-expanded',String(drawer));
 if(oldId&&oldId!=='screen')$(oldId)?.focus({preventScroll:true});
 else if(oldAction)root.querySelector('[data-act="'+oldAction+'"]')?.focus({preventScroll:true});
}
function go(v){
 walletActive=false;feature='';selectedProfile=null;
 history.replaceState(null,'','#'+v);
 clearFilters();page=v;drawer=false;render();if(!pop.open)focusPage();window.scrollTo(0,0)}

async function sync(action='',fields={},next=page,women=s.women,quiet=false){
 if(busy||writing)return;
 if(dirtyPage()&&(quiet||!confirm('Discard unsaved changes and leave the editor?'))){
  if($('role'))$('role').value=s.role;
  history.replaceState(null,'','#content');return false
 }
 busy=true;
 root.setAttribute('aria-busy','true');
 try{
   const result=await demoRequest('api/v1',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({browsing,women,view:next==='content'?'review':next,version:s.revision,action,...fields})});
   if(!result.ok)throw Error(result.status);
   const value=await result.json();
   if(quiet&&s.revision===value.revision&&(page==='content'||JSON.stringify(s.pages)===JSON.stringify(value.pages)))return;
   edits=next==='content'&&value.role==='supervisor'?await editorial('list'):{};
   if(quiet){pop.close();if(value.signedOut||!value.stage){clearWallet();clearClip()}}
   s=value;data=[];for(const p of s.profiles)data[p.id]=p;
   if(action)changes.postMessage(action);
   if(next!==page||!action&&!quiet)go(next);else render();
   if(action&&document.activeElement===document.body&&!pop.open)focusPage();
   return true;
 }catch(err){
   pop.close();
   modal('Refresh this view', (err.message==='409'?'<p>The demo changed in another tab or expired. Refresh before trying again.</p>':'<p>Could not reach the browser demo. Check that the preview is running.</p>')+btn('Refresh view','refresh'));
   return false;
 }finally{busy=false;root.removeAttribute('aria-busy')}
}
const refresh=()=>{if(s.revision&&!busy)sync('',{},page,s.women,true)};
changes.onmessage=refresh;
window.addEventListener('focus',refresh);
document.addEventListener('input',e=>{
 if(e.target.id!=='lookup')return;
 term=e.target.value;slicePage=0;
 const pos=e.target.selectionStart;
 render();$('lookup').setSelectionRange(pos,pos);
});
document.addEventListener('change',e=>{slicePage=0;
 if(e.target.id==='ages'){ages=e.target.value;return render()}
 if(e.target.id==='sort'){sort=e.target.value;return render()}
 if(e.target.id==='role'){
 const identifier=e.target.value;return sync('role',{identifier},({support:'supportDesk',safety:'safety'})[identifier]||'review')
 }if(e.target.id==='country'){country=e.target.value;city='';render()}if(e.target.id==='city'){city=e.target.value;render()}});
document.addEventListener('click',async e=>{
 if(busy)return;
 if(e.target.closest('a[href="#member-funds"]')){
  e.preventDefault();
  if(!walletActive)history.pushState(null,'','#member-funds');
  return openWallet()
 }
 if(e.target.closest('.searchMembers')){e.preventDefault();return sync('',{},'directory')}
 const el=e.target.closest('[data-act]')||e.target.closest('.tile')?.querySelector('.cover');if(!el)return;e.preventDefault();
 const a=el.dataset.act,[cmd,id,n]=a.split('-'),p=data[+id];
 if(a==='removeClip'){clearClip();render();$('clipPicker')?.focus();return}
 if(cmd==='intro'&&p?.pic===15&&permitted(p)&&selectedProfile===p.id){
  modal('Sample introduction','<video id="introPlayer" controls playsinline aria-label="Fictional profile introduction" src="sample-intro.webm"></video><small>Silent preview · MangoTree, Manila. I love live music, photography and books. I value open, honest conversations.</small>');
  $('introPlayer').play().catch(()=>{});return
 }
 if(cmd==='photo'&&p&&permitted(p)&&selectedProfile===p.id)return viewPhoto(p,Number(n));
 if(a==='collapse'){collapsed=!collapsed;root.querySelector('.club').classList.toggle('collapsed',collapsed);return}
 if(a==='night'){night=!night;root.querySelector('.club').classList.toggle('night',night);return}
 if(a==='fullscreen'){
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{modal('Full screen unavailable','<p>Use the full screen control in your browser.</p>')}return
 }
 if(a==='region')return modal('Profile region','<p>'+s.region+'</p>'+btn('Search by location','section-advance','hot'));
 if(a==='shortcuts')return modal('Member shortcuts',shortcuts.map(([k,t])=>btn(t,k==='saved'?k:'section-'+k,'soft')).join(''));
 if(cmd==='section'){pop.close();return openSection(id)}
 if(cmd==='hot'&&p&&permitted(p)){
  if(hot().has(p.id))hot().delete(p.id);else hot().add(p.id);
  render();return
 }
 if(a==='signout'||a==='wipe'||a==='men'||a==='women'){clearClip();clearWallet();hotlists.forEach(list=>list.clear())}
 if(a==='close'&&!pop.open&&selectedProfile!==null)return closeDetail();
 if(a==='pickPhoto')return modal('Choose a sample photo',`<p>Try a different crop of the same sample portrait.</p><div class="rack">${s.photo.options.filter(pic=>pic!==s.photo.current&&pic!==s.photo.pending).map((pic,i)=>'<div>'+portrait(pic,'Option '+(i+1))+btn('Submit for review','replacePhoto-'+pic,'soft')+'</div>').join('')}</div>`);
 if(a==='comparePhotos')return modal('Review replacement',`<div class="rack">${portrait(s.photo.current,'Approved')}${portrait(s.photo.pending,'Submitted')}</div>${btn('Approve replacement','acceptPhoto','hot')}${btn('Return for edits','returnPhoto','soft')}`);
 if(a==='seeAs')return modal('Who sees my photo?',s.visibility.map(v=>row(v.name,v.picture?demoPortrait(v.picture,'Approved photo',true):'Hidden')).join(''));
 if(cmd==='confirmBan')return modal('Confirm permanent ban?',`<p>This fictional member will disappear from search and favourites. Only an approved appeal can reverse the decision.</p>${btn('Confirm demo ban','ban-'+id,'hot')}${btn('Cancel','close','soft')}`);
 if(['replacePhoto','investigate','dismiss','finding','ban','appeal','uphold','reverse'].includes(cmd)){
    pop.close();return sync(cmd,{identifier:Number(id)});
 }
 if(a==='register')return modal('Register once',`<p>Use the supplied fictional details. No real information is collected.</p><small>orchid7@example.test · Mobile ending 0100</small><label>Location<select id="location">${options(s.women?['Central Visayas · Cebu, PH','Metro Manila · Manila, PH']:['Western Australia · Perth, AU','Ontario · Toronto, CA'],'')}</select></label><label><input type="checkbox" id="adult"> Sample applicant is 18+ and consents to review</label><small id="msg" role="alert"></small>${btn('Verify sample details','verify','hot')}`);
 if(a==='verify'){
   if(!$('adult').checked){$('msg').textContent='Confirm the sample eligibility first.';return}
   if(await sync('begin',{region:$('location').value}))verificationDialog();
   return
 }
 if(a==='resume')return verificationDialog();
 if(['emailVerified','mobileVerified','resend'].includes(a)){
   if(await sync(a))verificationDialog();
   return
 }
 if(a==='login')return modal('Sign in to the demo',`<label>Sample account<select id="identifier"><option value="email">orchid7@example.test</option><option value="mobile">Mobile ending 0100</option></select></label>
 <label>Simulate sign-in with<select id="method"><option value="code">One-time code</option><option value="password">Password</option></select></label>
 <small>No real password or code is needed.</small>${btn('Simulate sign-in','signin','hot')}`);
 if(a==='approvalNote')return modal('Application approved','<p>We’ve approved your Asian Love Tour application. Once member access opens, sign in with the same account to finish your profile.</p>'+btn('Close preview','close','soft'));
 if(a==='launchNote')return modal('Member access is open','<p>You can now sign in to Asian Love Tour with your registered email or mobile number. Complete your profile and submit it for review.</p>'+btn('Close preview','close','soft'));

 if(a==='complete')return modal('Your profile','<label>Sample username<select id="alias">'+options(['Orchid7','Lavender12','Autumn55'],s.name)+'</select></label><label>What matters to you?<select id="values">'+options(['Honesty and family','Mutual respect','Shared goals'],'')+'</select></label>'+btn('Submit profile','submit','hot'));
 if(a==='appreview')return modal('Review application',`<p>${s.name} · ${s.region}</p><p>Sample adult declaration and consent recorded. Email and mobile confirmed.</p>${btn('Approve account','approve','hot')}${btn('Return application','decline','soft')}`);
 if(a==='profilecheck')return modal('Review profile',`${portrait(s.photo.current,'Submitted photo')}<p>${s.name} · ${s.values}</p><p>Fictional checks for age, authenticity, photo and content have passed.</p>${btn('Approve profile','publish','hot')}${btn('Return for edits','edit','soft')}`);
 if(a==='reset')return modal('Reset this demo?','<p>Clear the sample activity for both perspectives in all tabs of this browser.</p>'+btn('Reset demo data','wipe','hot'));
 if((cmd==='read'||cmd==='details')&&p&&permitted(p))return profileDetail(p);
 if(cmd==='report')return modal('Report '+p.name+'?', '<p>Send a confidential sample report for staff review.</p>'+btn('Submit report','send-'+id,'hot'));
 const fields=a==='submit'?{name:$('alias').value,priority:$('values').value}:a==='signin'?{identifier:$('identifier').value,method:$('method').value}:{};
 pop.close();
 if(a==='close')return;
 if(a==='home'){location.assign('../#home');return}
 if(a==='refresh')return sync();
 if(['home','welcome',...member,...admin].includes(a))return sync('',{},a);
 if(a==='men'||a==='women')return sync('',{},'home',a==='women');
 if(a==='drawer'){drawer=!drawer;if(page==='content'){root.querySelector('aside').classList.toggle('open',drawer);el.setAttribute('aria-expanded',String(drawer));return}render();if(drawer)root.querySelector('aside .searchMembers,aside button')?.focus();return}
 if(a==='clear'){clearFilters();return render()}
 if(a==='next'||a==='previous'){
   slicePage+=a==='next'?1:-1;render();
   const card=root.querySelector('.tile button');
   card?.focus({preventScroll:true});card?.scrollIntoView({block:'center'});return
 }
 if(selectedProfile!==null&&['block','hide','undo','send'].includes(cmd))closeDetail();
 if(cmd==='block')clearFilters();
 const next={signin:'application',signout:'home',apply:'application',sample:'directory',wipe:'welcome'}[a]||page;
 if(!await sync(a,fields,next))return;
 if(cmd==='hide')modal('Profile hidden','<p>'+p.name+' can no longer see your profile. You can still see theirs. Undo this in Privacy.</p>'+btn('Done','close'));
 if(cmd==='send')modal('Report received','<p>Only the sample safety queue shows your report.</p>'+btn('Done','close'));
});
// Direct links select a view only. They never change an account or grant access.
const browseMode=new URLSearchParams(location.search).get('browse');
const browsing=['men','women'].includes(browseMode);
const startView=location.hash.slice(1);
window.addEventListener('hashchange',()=>{
 if(['#member-funds','#funds-preview'].includes(location.hash))return openWallet();
 const view=location.hash.slice(1);
 if(view.startsWith('section-'))return openSection(view.slice(8));
 if(view.startsWith('profile-')&&['directory','saved'].includes(page)){
   const profile=data[Number(view.slice(8))];
   if(profile&&permitted(profile)){selectedProfile=profile.id;render();window.scrollTo(0,0)}
   return
 }
 if(view===page&&selectedProfile!==null)return closeDetail();
 if(admin.includes(view)||member.includes(view))sync('',{},view)
});
document.addEventListener('submit',async e=>{
 if(e.target.id!=='quickFind')return;
 e.preventDefault();const query=e.target.querySelector('input').value;
 if(await sync('',{},'directory')){term=query;render();$('lookup')?.focus()}
});
if(browsing)s.women=browseMode==='women';
if(!browsing)s.women=localStorage.getItem('alt-aud')==='women';if(startView.startsWith('section-')){
 openSection(startView.slice(8));
}else if(['funds-preview','member-funds'].includes(startView)){
 openWallet();
}else if(/^profile-\d+$/.test(startView)){
 sync('',{},'directory').then(async ok=>{
  if(ok&&browsing&&!s.stage&&!s.signedOut&&!s.verification?.attempt)ok=await sync('sample',{},'directory');
  const p=data[Number(startView.slice(8))];
  if(ok&&p&&permitted(p)){selectedProfile=p.id;history.replaceState(null,'','#'+startView);render()}
 });
}else if(admin.includes(startView)||member.includes(startView)||startView==='register'){
 sync('',{},startView==='register'?'application':startView).then(ok=>{
  if(ok&&startView==='register'&&!s.stage&&!s.signedOut&&!s.verification?.attempt)
   root.querySelector('[data-act=register]')?.click();
 });
}else sync();

document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&!drawer&&!pop.open&&selectedProfile!==null)return closeDetail();
 if(event.key==='Escape'&&drawer&&!pop.open){
  drawer=false;render();root.querySelector('[data-act=drawer]')?.focus();
 }
});

// Separate visual rehearsal. No account, provider, persistence or payment details.
function prepaidPreview(){
 let {balance,ordered,entries}=sampleWallet;
 const price=50,amounts=[20,50,100,200,350,500,700,1000];
 function paint(){
  Object.assign(sampleWallet,{balance,ordered,entries});
  const gap=Math.max(price-balance,0);
  const wallet=`<div class="wallet"><div class="split"><a href="../#home">${logo}</a><span>Design preview · Male member</span></div>
  <div class="walletBody"><h2>Add funds</h2><p>Use prepaid funds to order a service. Amounts are examples only. No money moves and no booking is made.</p>
  <section class="panel"><div class="profileBand"><div><span>Available balance</span><h3>$${balance}.00</h3></div></div>
  <h3>Choose a top-up</h3><div class="denoms">${amounts.map(n=>`<button class="btn soft" data-credit="${n}" ${ordered?'disabled':''}>+$${n}</button>`).join('')}</div>
  <div class="split lineitem"><strong>Sample introduction call</strong><b>$${price}.00</b></div>
  <p role="status">${ordered?'Sample order placed.':gap?'Add at least $'+gap+' to place this order.':'After this order, your balance will be $'+(balance-price)+'.'}</p>
  <button class="btn hot" id="orderSample" ${gap||ordered?'disabled':''}>${ordered?'Ordered':'Review sample order'}</button></section>
  <section class="panel"><h3>Balance history</h3>${entries.map(t=>`<div class="lineitem">${t}</div>`).join('')||'<p>No transactions yet.</p>'}</section>
  <button class="btn soft" id="restartWallet">Reset preview</button></div></div>`;
  const previous=root.querySelector('.club .wallet');
  if(previous){
    previous.outerHTML=wallet;
    root.querySelector('.fundLink').innerHTML='My Balance: $'+balance+' <b>Add Funds</b>';
    root.querySelector('#memberMenu').classList.toggle('open',drawer);
  }else root.innerHTML=memberShell(wallet);
  root.querySelector('[data-act=drawer]').setAttribute('aria-expanded',String(drawer));
  root.querySelectorAll('[data-credit]').forEach(button=>button.onclick=()=>{
   if(ordered)return;
   const n=Number(button.dataset.credit);if(!amounts.includes(n))return;
   balance+=n;entries.unshift('Sample top-up · +$'+n);paint();
   root.querySelector('[data-credit="'+n+'"]').focus({preventScroll:true})
  });
  $('orderSample').onclick=()=>{
   if(balance<price||ordered)return;
   modal('Review sample order',`<p>Sample introduction call</p>
    <div class="split lineitem">Available balance <strong>$${balance}.00</strong></div>
    <div class="split lineitem">Service cost <strong>−$${price}.00</strong></div>
    <div class="split lineitem">Remaining balance <strong>$${balance-price}.00</strong></div>
    <p>Preview only. No payment or booking will be made.</p>
    <button class="btn hot" id="confirmSample">Confirm sample order</button>${btn('Cancel','close','soft')}`);
   $('confirmSample').onclick=()=>{
    if(!pop.open||ordered||balance<price)return;
    balance-=price;ordered=true;entries.unshift('Sample introduction call · −$'+price);
    pop.close();paint();
    const receipt=root.querySelector('[role=status]');
    receipt.tabIndex=-1;receipt.focus();
   };
  };
  $('restartWallet').onclick=()=>{balance=0;ordered=false;entries.length=0;paint();root.querySelector('[data-credit]').focus()};
 }
 paint();
}

}).catch(e=>{document.getElementById('screen').textContent='Unable to open the preview. Please reload.';console.error(e)});
