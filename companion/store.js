'use strict';
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

class Invalid extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const str = (v, max = 300) => { if (typeof v !== 'string' || v.length > max) throw new Invalid('Invalid text field'); return v.trim(); };
const integer = (v, low, high) => { if (!Number.isInteger(v) || v < low || v > high) throw new Invalid('Invalid numeric field'); return v; };
const coordinate = (v, low, high) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < low || v > high) throw new Invalid('Location is outside the map'); return v; };
const boolean = v => { if (typeof v !== 'boolean') throw new Invalid('Invalid boolean field'); return v; };
const choice = (v, items) => { if (!items.includes(v)) throw new Invalid('Invalid choice'); return v; };
const required = (v, max) => { const s = str(v,max); if (!s) throw new Invalid('A name is required'); return s; };
const object = v => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Invalid('Expected an object'); return v; };
const json = v => JSON.stringify(v);
const chapter = v => v === null ? null : integer(v,1,8);
const emptyProgress = { status:'unvisited', notes:'', rating:0, planned:false, chapter:null, sightings:0, uses:'' };
const emptySpecies = { studied:false, tracked:false, killed:false, skinned:false, caught:false, collected:false, notes:'' };
const safeParse = s => JSON.parse(s);
function markerFromRaw(m) {
  const d=m.data;
  return {id:String(d.uid), category:d.markerType, name:String(d.markerCustomSubType || d.markerSubType || d.markerType),
    description:d.markerDescription || '', lat:m.lat, lng:m.lng, custom:false};
}
function makeStore(file, rawMarkers) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), {recursive:true});
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, name TEXT NOT NULL, chapter INTEGER NOT NULL DEFAULT 2, spoilers INTEGER NOT NULL DEFAULT 0, start_lat REAL, start_lng REAL);
    CREATE TABLE IF NOT EXISTS markers(id TEXT PRIMARY KEY, profile TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS progress(profile TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, marker TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(profile,marker));
    CREATE TABLE IF NOT EXISTS species(profile TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, category TEXT NOT NULL, name TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(profile,category,name));
    INSERT OR IGNORE INTO profiles(id,name) VALUES ('main','Arthur — playthrough 1');`);
  const catalog = rawMarkers.map(markerFromRaw);
  const baseIds = new Set(catalog.map(m=>m.id));
  if(baseIds.size !== catalog.length) throw Error('Default marker IDs must be unique');
  const categories = [...new Set(catalog.map(m=>m.category))].sort();
  const normalizeProfile=p=>({id:p.id,name:p.name,chapter:p.chapter,spoilers:!!p.spoilers,start:p.start_lat===null||p.start_lng===null?null:{lat:p.start_lat,lng:p.start_lng}});
  const profile = id => {
    const p = db.prepare('SELECT id,name,chapter,spoilers,start_lat,start_lng FROM profiles WHERE id=?').get(id);
    if (!p) throw new Invalid('Playthrough not found',404);
    return normalizeProfile(p);
  };
  const profiles = () => db.prepare('SELECT id,name,chapter,spoilers,start_lat,start_lng FROM profiles ORDER BY rowid').all().map(normalizeProfile);
  function createProfile(v) {
    object(v);
    const id=randomUUID(); db.prepare('INSERT INTO profiles(id,name,chapter,spoilers) VALUES (?,?,?,?)').run(id, required(v.name,100),v.chapter===undefined?2:integer(v.chapter,1,8),0);
    return profile(id);
  }
  function updateProfile(id,v) {
    object(v); const old=profile(id);
    let start=old.start;if(v.start!==undefined)start=v.start===null?null:{lat:coordinate(object(v.start).lat,-190,0),lng:coordinate(v.start.lng,0,256)};
    db.prepare('UPDATE profiles SET name=?,chapter=?,spoilers=?,start_lat=?,start_lng=? WHERE id=?').run(
      v.name===undefined?old.name:required(v.name,100),v.chapter===undefined?old.chapter:integer(v.chapter,1,8),
      Number(v.spoilers===undefined?old.spoilers:boolean(v.spoilers)),start?.lat??null,start?.lng??null,id);
    return profile(id);
  }
  function getCustom(id, markerId) {
    const row=db.prepare('SELECT value FROM markers WHERE profile=? AND id=?').get(id,markerId);
    if (!row) throw new Invalid('Custom marker not found',404);
    return safeParse(row.value);
  }
  function customList(id) { return db.prepare('SELECT value FROM markers WHERE profile=? ORDER BY rowid').all(id).map(r=>safeParse(r.value)); }
  function validateMarker(v) {
    object(v);
    return {category:required(v.category,80),name:required(v.name,200),description:str(v.description??'',4000),
      lat:coordinate(v.lat,-190,0),lng:coordinate(v.lng,0,256)};
  }
  function saveMarker(profileId, v, id=null) {
    profile(profileId); if (id!==null) getCustom(profileId,id);
    const marker={...validateMarker(v),id:id||randomUUID(),custom:true};
    db.prepare('INSERT INTO markers(id,profile,value) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value').run(marker.id,profileId,json(marker));
    return marker;
  }
  function deleteMarker(id, markerId) {
    profile(id); getCustom(id,markerId);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM progress WHERE profile=? AND marker=?').run(id,markerId);
      db.prepare('DELETE FROM markers WHERE profile=? AND id=?').run(id,markerId);
      db.exec('COMMIT');
    } catch(e){db.exec('ROLLBACK');throw e;}
  }
  function setProgress(id,markerId,v) {
    object(v); profile(id);
    if (!baseIds.has(markerId)) getCustom(id,markerId);
    const row=db.prepare('SELECT value FROM progress WHERE profile=? AND marker=?').get(id,markerId);
    const old=row?safeParse(row.value):emptyProgress;
    const next={...old};
    const validators={status:x=>choice(x,['unvisited','discovered','collected']),notes:x=>str(x,8000),rating:x=>integer(x,0,3),planned:boolean,chapter,sightings:x=>integer(x,0,999),uses:x=>str(x,4000)};
    for(const key of Object.keys(v)) {
      if(!Object.hasOwn(validators,key)) throw new Invalid('Unknown progress field: '+key);
      next[key]=validators[key](v[key]);
    }
    db.prepare('INSERT INTO progress(profile,marker,value) VALUES (?,?,?) ON CONFLICT(profile,marker) DO UPDATE SET value=excluded.value').run(id,markerId,json(next));
    return next;
  }
  function setSpecies(id,category,name,v) {
    object(v);profile(id);category=choice(category,['Animal','Bird','Fish','Plant']);name=required(name,200);
    const row=db.prepare('SELECT value FROM species WHERE profile=? AND category=? AND name=?').get(id,category,name);
    const next=row?safeParse(row.value):{...emptySpecies};
    for(const k of Object.keys(v)){
      if(!Object.hasOwn(emptySpecies,k)) throw new Invalid('Unknown compendium field: '+k);
      next[k]=k==='notes'?str(v[k],4000):boolean(v[k]);
    }
    db.prepare('INSERT INTO species(profile,category,name,value) VALUES (?,?,?,?) ON CONFLICT(profile,category,name) DO UPDATE SET value=excluded.value').run(id,category,name,json(next));
    return next;
  }
  function state(id) {
    const p=profile(id);
    return {profile:p, profiles:profiles(), markers:customList(id),
      progress:Object.fromEntries(db.prepare('SELECT marker,value FROM progress WHERE profile=?').all(id).map(r=>[r.marker,safeParse(r.value)])),
      species:db.prepare('SELECT category,name,value FROM species WHERE profile=?').all(id).map(r=>({category:r.category,name:r.name,...safeParse(r.value)}))};
  }
  function importLegacy(id,ids) {
    profile(id); if(!Array.isArray(ids)||ids.length>10000||ids.some(x=>typeof x!=='string')) throw new Invalid('Invalid completed marker list');
    let count=0;
    db.exec('BEGIN IMMEDIATE');
    try { for(const markerId of new Set(ids)) if(baseIds.has(markerId)) {
      setProgress(id,markerId,{status:'collected'});count++;
    } db.exec('COMMIT'); } catch(e) {db.exec('ROLLBACK');throw e;}
    return {count};
  }
  return {db,catalog,categories,profiles,profile,createProfile,updateProfile,state,saveMarker,deleteMarker,setProgress,setSpecies,importLegacy};
}
module.exports={makeStore,Invalid};
