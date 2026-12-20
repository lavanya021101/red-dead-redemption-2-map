'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {createServer}=require('../companion-server');
test('companion API: persistent profile, map records, journal, import, validation and isolation',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rdr2-test-')); const dbFile=path.join(dir,'test.sqlite');let server,base;
 async function start(){server=createServer({dbFile});await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;}
 async function stop(){await new Promise(r=>server.close(r));}
 t.after(async()=>{if(server?.listening)await stop();fs.rmSync(dir,{recursive:true,force:true});});
 async function req(url,method='GET',body,status=200,headers={}){const r=await fetch(base+url,{method,headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});assert.equal(r.status,status,await r.clone().text());return r.json();}
 await start();
 const cat=await req('/api/catalog');assert.equal(cat.markers.length,705);assert.equal(new Set(cat.markers.map(m=>m.id)).size,705);assert.equal(cat.categories.length,15);
 const [marker,other]=cat.markers; const id=marker.id;
 const initial=await req('/api/state');assert.equal(initial.profile.id,'main');assert.deepEqual(initial.progress,{});
 const created=await req('/api/profiles','POST',{name:'Replay'},201);const second='?profile='+created.id;
 await req('/api/profile','PATCH',{chapter:3,spoilers:true,start:{lat:-40,lng:120}});
 const prog=await req('/api/progress/'+id,'PATCH',{status:'discovered',rating:3,sightings:2,planned:true,chapter:2,notes:'Observed here',uses:'My notes'});
 assert.equal(prog.status,'discovered');assert.equal(prog.rating,3);assert.equal(prog.planned,true);
 await req('/api/progress/'+id,'PATCH',{notes:'Edited'});
 const a=await req('/api/markers','POST',{name:'Camp stash',category:'My notes',description:'Test',lat:-20,lng:12},201);
 await req('/api/markers/'+a.id,'PUT',{name:'Camp stash updated',category:a.category,description:'Text',lat:-21,lng:12});
 await req('/api/progress/'+a.id,'PATCH',{status:'collected'});
 await req('/api/species','PATCH',{category:'Animal',name:'Cougar',changes:{studied:true,tracked:true}});
 await req('/api/species','PATCH',{category:'Plant',name:'Yarrow',changes:{collected:true,notes:'Recipe notes'}});
 const imported=await req('/api/import-legacy','POST',{completedMarkers:[other.id,other.id,'fake']});assert.equal(imported.count,1);
 await req('/api/progress/'+id+second,'PATCH',{status:'collected'});
 const before=await req('/api/state');assert.equal(before.progress[id].status,'discovered');assert.equal(before.progress[id].notes,'Edited');assert.equal(before.progress[id].rating,3);
 assert.equal(before.progress[other.id].status,'collected');assert.equal(before.markers[0].name,'Camp stash updated');assert.equal(before.species.length,2);
 assert.equal((await req('/api/state'+second)).markers.length,0);
 await req('/api/markers/'+a.id+second,'DELETE',undefined,404);
 await req('/api/progress/invalid','PATCH',{status:'collected'},404);
 await req('/api/progress/'+id,'PATCH',{rating:4},400);
 await req('/api/markers','POST',{name:'Invalid',category:'x',lat:99,lng:12},400);
 await req('/api/profile','PATCH',{chapter:9},400);
 await req('/api/profile','PATCH',{chapter:1},403,{Origin:'https://other.example'});
 const bad=await fetch(base+'/api/profile',{method:'PATCH',body:'not JSON',headers:{'Content-Type':'application/json'}});assert.equal(bad.status,400);
 const landing=await fetch(base+'/');assert.equal(landing.status,200);assert.match(await landing.text(),/Field Journal/);
 assert.equal((await fetch(base+'/companion/app.js')).status,200);
 assert.equal((await fetch(base+'/personal-data/companion.sqlite')).status,404);
 assert.equal((await fetch(base+'/server.js')).status,404);
 await stop();await start();
 const after=await req('/api/state');assert.deepEqual(after,before);assert.deepEqual(after.profile.start,{lat:-40,lng:120});
 const exp=await req('/api/export');assert.equal(exp.version,1);assert.equal(exp.progress[id].notes,'Edited');
 await req('/api/markers/'+a.id,'DELETE');const deleted=await req('/api/state');assert.equal(deleted.markers.length,0);assert.equal(deleted.progress[a.id],undefined);
 assert.equal((await req('/api/state'+second)).progress[id].status,'collected');
});

test('chapter visibility, text search and nearest-neighbour journey rules',()=>{
 const {visible,matches,nearestJourney}=require('../public/companion/logic.js');
 const profile={spoilers:true,chapter:2,start:{lat:0,lng:0}};
 const mk=(id,lng,chapter,status='unvisited')=>({id,name:id,category:'Plant',lat:0,lng,chapter,status,planned:true,notes:'test observation'});
 const near=mk('Near',1,2),far=mk('Far',4,1),unknown=mk('Unknown',2,null),future=mk('Future',3,4),collected=mk('Collected',5,1,'collected'),seen=mk('Seen',2,null,'discovered');
 assert.equal(visible(unknown,profile),false);assert.equal(visible(future,profile),false);assert.equal(visible(seen,profile),true);
 assert.equal(visible(unknown,{...profile,spoilers:false}),true);
 assert.equal(matches(near,{query:'observation',category:'Plant',status:'unvisited',planned:true},profile),true);
 assert.equal(matches(future,{query:'Future',category:'Plant',status:'',planned:false},profile),false);
 assert.deepEqual(nearestJourney([far,unknown,future,collected,seen,near],profile).map(x=>x.id),['Near','Seen','Far']);
});
test('map projection is reversible and cursor-anchored zoom remains accurate',()=>{
 const vm=require('node:vm');const script=fs.readFileSync(path.join(__dirname,'../public/companion/map.js'),'utf8');
 const MapClass=vm.runInNewContext(script+'\nJournalMap',{});
 const map=Object.create(MapClass.prototype);map.c={clientWidth:800,clientHeight:600};map.center={lat:-90,lng:128};map.zoom=2;map.draw=()=>{};
 const point={lat:-55,lng:92};const p=map.pixel(point);assert.equal(p.x,256);assert.equal(p.y,160);
 const w=map.world(p.x,p.y);assert.equal(w.lat,point.lat);assert.equal(w.lng,point.lng);
 map.setZoom(4,p.x,p.y);const p2=map.pixel(point);assert.equal(p2.x,p.x);assert.equal(p2.y,p.y);
 map.pan(20,-10);const p3=map.pixel(point);assert.equal(p3.x,p.x+20);assert.equal(p3.y,p.y-10);
});
