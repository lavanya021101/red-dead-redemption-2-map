'use strict';
const $=s=>document.querySelector(s);
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,fn,cls='')=>{const n=el('button',text,cls);n.type='button';n.addEventListener('click',fn);return n;};
const option=(v,label=v)=>{const n=el('option',label);n.value=v;return n;};
const statusName={unvisited:'Unvisited',discovered:'Discovered',collected:'Collected'};
const blank={status:'unvisited',notes:'',rating:0,planned:false,chapter:null,sightings:0,uses:''};
const speciesBlank={studied:false,tracked:false,killed:false,skinned:false,caught:false,collected:false,notes:''};
let active='main',state=null,catalog=[],categories=[],selected=null,view='map',mode='',page=0,editId=null;
let filters={query:'',category:'',status:'',sort:'name',planned:false};
let showRoute=false,busy=false;
try{active=localStorage.getItem('journal-profile')||'main';}catch{}
const notice=(text,error=false)=>{$('#notice').textContent=text;$('#notice').classList.toggle('error',error);};
function profileUrl(p){return p+(p.includes('?')?'&':'?')+'profile='+encodeURIComponent(active);}
async function api(p,method='GET',data,profile=active){
  const url=p+(p.includes('?')?'&':'?')+'profile='+encodeURIComponent(profile);
  const res=await fetch(url,{method,headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  let v;try{v=await res.json();}catch{throw new Error('Server returned an invalid response');}
  if(!res.ok)throw new Error(v.error||'Request failed');return v;
}
function progress(id){return {...blank,...state?.progress[id]};}
function all(){return [...catalog,...(state?.markers||[])].map(m=>({...m,...progress(m.id)}));}
function visible(m){return JournalLogic.visible(m,state.profile);}
function filtered(){return all().filter(m=>JournalLogic.matches(m,filters,state.profile))
  .sort((a,b)=>filters.sort==='category'?a.category.localeCompare(b.category)||a.name.localeCompare(b.name):filters.sort==='status'?a.status.localeCompare(b.status)||a.name.localeCompare(b.name):a.name.localeCompare(b.name));}
function journey(){return JournalLogic.nearestJourney(all(),state.profile);}
const distance=JournalLogic.distance;
const map=new JournalMap($('#map'),(pt,id)=>{
  if(mode){if(pt.lat < -190||pt.lat>0||pt.lng<0||pt.lng>256){notice('Select a point within the map.',true);return;}
    const old=mode;setMode('');if(old==='add')openMarker(null,pt);else{showRoute=true;mutate(()=>api('/api/profile','PATCH',{start:pt}),'Journey starting point saved');}return;}
  if(id)selectLocation(id,false);
});
function setMode(v){mode=mode===v?'':v;$('#add-pin').textContent=mode==='add'?'Cancel placement':'+ Location';$('#start-pin').textContent=mode==='start'?'Cancel start':'Set journey start';$('#map-mode').textContent=mode==='add'?'Tap the map to place your location':mode==='start'?'Tap your starting position':'Drag to explore · zoom with +/−';}
function switchView(v){view=v;document.querySelectorAll('.view').forEach(n=>n.hidden=n.id!=='view-'+v);document.querySelectorAll('nav button').forEach(n=>{if(n.dataset.view===v)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');});render();}
document.querySelectorAll('nav button').forEach(n=>n.onclick=()=>switchView(n.dataset.view));
$('#zoom-in').onclick=()=>map.setZoom(map.zoom+1);
$('#zoom-out').onclick=()=>map.setZoom(map.zoom-1);
$('#zoom-reset').onclick=()=>map.reset();
$('#add-pin').onclick=()=>setMode('add');
$('#start-pin').onclick=()=>setMode('start');
$('#toggle-route').onclick=()=>{showRoute=!showRoute;render();};
$('#journey-map').onclick=()=>{showRoute=true;switchView('map');if(journey().length)map.focus(journey()[0]);};
function field(label,control){const l=el('label',label);l.append(control);return l;}
function makeFilters(parent){
  const row=el('div','','filterbar');
  const search=el('input');search.type='search';search.placeholder='Name, notes or category';search.dataset.filter='query';
  const category=el('select');category.dataset.filter='category';
  const status=el('select');status.dataset.filter='status';status.append(option('','All statuses'),...Object.entries(statusName).map(([k,v])=>option(k,v)));
  const sort=el('select');sort.dataset.filter='sort';sort.append(option('name','Name'),option('category','Category'),option('status','Status'));
  const planned=el('input');planned.type='checkbox';planned.dataset.filter='planned';const check=el('label','','check');check.append(planned,document.createTextNode('Journey only'));
  row.append(field('Search',search),field('Category',category),field('Status',status),field('Sort by',sort),check);
  row.append(button('Clear filters',()=>{filters={query:'',category:'',status:'',sort:'name',planned:false};page=0;render();}));
  parent.append(row);
  row.querySelectorAll('[data-filter]').forEach(n=>{const event=n.type==='search'?'input':'change';n.addEventListener(event,()=>{filters[n.dataset.filter]=n.type==='checkbox'?n.checked:n.value;page=0;render();});});
}
makeFilters($('#filters'));makeFilters($('#record-filter'));
function syncFilters(){
  const cats=[...new Set([...categories,...state.markers.map(m=>m.category)])].sort();
  if(filters.category&&!cats.includes(filters.category))filters.category='';
  document.querySelectorAll('[data-filter]').forEach(n=>{const key=n.dataset.filter;if(key==='category'&&n.dataset.options!==cats.join('|')){n.replaceChildren(option('','All categories'),...cats.map(c=>option(c)));n.dataset.options=cats.join('|');}
    if(n.type==='checkbox')n.checked=filters[key];else if(n.value!==filters[key])n.value=filters[key];});
  $('#category-options').replaceChildren(...cats.map(c=>option(c)));
}
function render(){
  if(!state)return;
  syncFilters();
  $('#profile').replaceChildren(...state.profiles.map(p=>option(p.id,p.name)));$('#profile').value=active;$('#chapter').value=state.profile.chapter;
  $('#spoilers').checked=state.profile.spoilers; if(document.activeElement!==$('#profile-name'))$('#profile-name').value=state.profile.name;
  $('#export').href=profileUrl('/api/export');
  const list=filtered();
  if(selected&&!all().some(m=>m.id===selected&&visible(m)))selected=null;
  const complete=list.filter(m=>m.status==='collected').length;
  $('#map-summary').textContent=list.length+' matching locations · '+complete+' collected · '+journey().length+' outstanding journey stops'+(state.profile.spoilers?' · strict chapter filter enabled':'');
  $('#toggle-route').textContent=showRoute?'Hide route':'Show route';
  map.update(list,selected,showRoute?journey():[],state.profile.start||null);
  if(view==='map')renderSelection();
  if(view==='records')renderRecords(list);
  if(view==='compendium')renderSpecies();
  if(view==='journey')renderJourney();
}
function selectLocation(id,focus=true){selected=id;switchView('map');const m=all().find(x=>x.id===id);if(focus&&m)map.focus(m);}
function control(tag,name,val,opts={}){const n=el(tag);n.name=name;n.value=val;Object.assign(n,opts);return n;}
function renderSelection(){
  const root=$('#selection'),m=all().find(m=>m.id===selected&&visible(m));
  root.replaceChildren();
  if(!m){root.append(el('h2','Location details'),el('p','Select a map point or a location from the Locations view.','hint'));return;}
  root.append(el('h2',m.name,'details-name'),el('p',m.category+' · '+m.lat.toFixed(3)+', '+m.lng.toFixed(3),'hint'));
  if(m.description)root.append(el('p',m.description,'detail-description'));
  const f=el('form');
  f.className='settings';
  const status=control('select','status','');status.append(...Object.entries(statusName).map(([k,v])=>option(k,v)));status.value=m.status;
  const chapter=control('select','chapter','');chapter.append(option('','Unknown'),...[1,2,3,4,5,6,7,8].map(c=>option(String(c),c<7?'Chapter '+c:'Epilogue '+(c===7?'I':'II'))));chapter.value=m.chapter===null?'':String(m.chapter);
  const notes=control('textarea','notes',m.notes,{maxLength:8000,placeholder:'Your observations…'});const planned=control('input','planned','',{type:'checkbox',checked:m.planned});
  const planLabel=el('label','','check');planLabel.append(planned,document.createTextNode('Add to journey'));
  f.append(field('Progress',status),field('Unlock chapter (your classification)',chapter),planLabel);
  if(['Animal','Bird','Fish'].includes(m.category)){
    const rating=control('select','rating','');rating.append(option('0','Not recorded'),option('1','1 star'),option('2','2 stars'),option('3','3 stars'));rating.value=m.rating;
    const sightings=control('input','sightings',m.sightings,{type:'number',min:0,max:999,step:1,required:true});
    const grid=el('div','','two');grid.append(field('Best quality noted',rating),field('Sightings',sightings));f.append(grid);
  }
  if(m.category==='Plant')f.append(field('Crafting uses / notes',control('textarea','uses',m.uses,{maxLength:4000})));
  f.append(field('Personal notes',notes));const save=el('button','Save progress','primary');save.type='submit';f.append(save);
  f.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(f);let data={status:fd.get('status'),chapter:fd.get('chapter')?Number(fd.get('chapter')):null,planned:planned.checked,notes:fd.get('notes')};
    if(fd.has('rating'))data.rating=Number(fd.get('rating'));if(fd.has('sightings'))data.sightings=Number(fd.get('sightings'));if(fd.has('uses'))data.uses=fd.get('uses');
    for(const key of Object.keys(data))if(data[key]===m[key])delete data[key];
    await mutate(()=>api('/api/progress/'+encodeURIComponent(m.id),'PATCH',data),'Progress saved');
  });
  root.append(f);
  if(m.custom){const actions=el('div','','button-row');actions.append(button('Edit location',()=>openMarker(m,m)),button('Delete',()=>{if(confirm('Remove this custom location and its progress?'))mutate(()=>api('/api/markers/'+encodeURIComponent(m.id),'DELETE'),'Location removed');},'danger'));root.append(actions);}
}
function renderRecords(list){
  const per=36,max=Math.max(0,Math.ceil(list.length/per)-1);page=Math.min(page,max);
  $('#records-summary').textContent=list.length+' matching · '+list.filter(m=>m.status==='collected').length+' collected';
  const root=$('#records');root.replaceChildren();root.className='record-list';
  for(const m of list.slice(page*per,(page+1)*per)){
    const row=el('article','','record'),info=el('div');info.append(el('strong',m.name),el('p',m.category+(m.custom?' · Personal location':'')+(m.notes?' · '+m.notes.slice(0,100):'')));
    const actions=el('div','','record-actions');actions.append(el('span',statusName[m.status],'pill '+m.status),button('Map',()=>selectLocation(m.id)),button(m.status==='collected'?'Undo collected':'Mark collected',()=>mutate(()=>api('/api/progress/'+encodeURIComponent(m.id),'PATCH',{status:m.status==='collected'?'discovered':'collected'}),'Progress saved')),button(m.planned?'Remove from journey':'Add to journey',()=>mutate(()=>api('/api/progress/'+encodeURIComponent(m.id),'PATCH',{planned:!m.planned}),'Journey updated')));
    row.append(info,actions);root.append(row);
  }
  if(!list.length)root.append(el('p','No matching locations. Check filters or chapter settings.','hint'));
  const pages=$('#pages');pages.replaceChildren();const prev=button('Previous',()=>{page--;renderRecords(list);});prev.disabled=page===0;
  const next=button('Next',()=>{page++;renderRecords(list);});next.disabled=page===max;
  pages.append(prev,el('span','Page '+(page+1)+' of '+(max+1),'count'),next);
}
function renderSpecies(){
  const category=$('#species-category').value,q=$('#species-search').value.toLowerCase().trim();
  const saved=new Map(state.species.filter(s=>s.category===category).map(s=>[s.name,s]));
  const names=[...new Set([...(MARKER_TYPES.get(category)||[]),...all().filter(m=>m.category===category).map(m=>m.name),...saved.keys()])].sort((a,b)=>a.localeCompare(b));
  const flags=category==='Plant'?['collected']:category==='Fish'?['caught']:['studied','tracked','killed','skinned'];
  const rows=names.filter(n=>(!q||n.toLowerCase().includes(q))&&(!state.profile.spoilers||saved.has(n)||all().some(m=>m.name===n&&m.category===category&&m.status!=='unvisited')));
  const completed=rows.filter(n=>flags.every(f=>saved.get(n)?.[f])).length;
  $('#species-summary').textContent=completed+' / '+rows.length+' entries with all displayed flags';
  const root=$('#species-list');root.replaceChildren();
  for(const name of rows){const old={...speciesBlank,...saved.get(name)},r=el('article','','panel species-card');
    const title=el('div');title.append(el('h3',name));const match=all().filter(m=>m.category===category&&m.name===name&&visible(m));if(match.length)title.append(button('Show '+match.length+' map locations',()=>{filters.query=name;filters.category=category;filters.status='';filters.planned=false;switchView('map');map.focus(match[0]);}));
    const status=el('div','','species-flags');for(const flag of flags){const input=el('input');input.type='checkbox';input.checked=old[flag];const l=el('label','','check');l.append(input,document.createTextNode(flag[0].toUpperCase()+flag.slice(1)));input.onchange=async()=>{const checked=input.checked,profile=active; input.disabled=true;try{const v=await api('/api/species','PATCH',{category,name,changes:{[flag]:checked}},profile);if(active!==profile)return;Object.assign(old,v);const i=state.species.findIndex(s=>s.category===category&&s.name===name);const entry={category,name,...v};if(i<0)state.species.push(entry);else state.species[i]=entry;$('#species-summary').textContent=rows.filter(n=>{const p=state.species.find(s=>s.category===category&&s.name===n);return flags.every(f=>p?.[f]);}).length+' / '+rows.length+' entries with all displayed flags';notice('Compendium saved');}catch(e){input.checked=!checked;notice(e.message,true);}finally{input.disabled=false;}};status.append(l);}
    const note=el('div','','species-note');const input=el('input');input.placeholder='Notes / crafting uses';input.setAttribute('aria-label','Notes for '+name);input.value=old.notes;input.maxLength=4000;note.append(input,button('Save note',()=>mutate(()=>api('/api/species','PATCH',{category,name,changes:{notes:input.value}}),'Note saved')));
    r.append(title,status,note);root.append(r);
  }if(!rows.length)root.append(el('p','No matching species.','hint'));
}
$('#species-category').onchange=renderSpecies;$('#species-search').oninput=renderSpecies;
function renderJourney(){
  const list=journey(),root=$('#journey-list');root.replaceChildren();
  root.append(el('p',state.profile.start?'Starting point: '+state.profile.start.lat.toFixed(2)+', '+state.profile.start.lng.toFixed(2):'No starting point chosen; first stop is alphabetical.','hint'));
  if(!list.length)root.append(el('p','No outstanding stops. Add locations from the map or Locations view.','hint'));
  let prior=state.profile.start||null,dist=0;
  for(let i=0;i<list.length;i++){const m=list[i],row=el('article','','record'),info=el('div');let leg=prior?distance(prior,m):0;dist+=leg;prior=m;
    info.append(el('strong',(i+1)+'. '+m.name),el('p',m.category+(i||state.profile.start?' · '+leg.toFixed(2)+' map units from previous stop':'')));
    const actions=el('div','','record-actions');actions.append(button('Map',()=>selectLocation(m.id)),button('Remove',()=>mutate(()=>api('/api/progress/'+encodeURIComponent(m.id),'PATCH',{planned:false}),'Journey updated')),button('Collected',()=>mutate(()=>api('/api/progress/'+encodeURIComponent(m.id),'PATCH',{status:'collected'}),'Progress saved')));row.append(info,actions);root.append(row);
  }
  if(list.length)root.append(el('p','Estimated straight-line total: '+dist.toFixed(2)+' map units (not miles).','hint'));
}
function openMarker(m,pt){editId=m?.id||null;const f=$('#marker-form');$('#marker-title').textContent=m?'Edit location':'New location';f.elements.name.value=m?.name||'';f.elements.category.value=m?.category||'Point of Interest';f.elements.description.value=m?.description||'';f.elements.lat.value=pt.lat.toFixed(6);f.elements.lng.value=pt.lng.toFixed(6);$('#marker-dialog').showModal();}
$('#cancel-marker').onclick=()=>$('#marker-dialog').close();
$('#marker-form').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target),data={name:fd.get('name'),category:fd.get('category'),description:fd.get('description'),lat:Number(fd.get('lat')),lng:Number(fd.get('lng'))};
  await mutate(async()=>{const m=await api(editId?'/api/markers/'+encodeURIComponent(editId):'/api/markers',editId?'PUT':'POST',data);selected=m.id;filters={query:'',category:'',status:'',sort:'name',planned:false};if(!editId){await api('/api/progress/'+encodeURIComponent(m.id),'PATCH',{status:'discovered'});}$('#marker-dialog').close();},'Location saved');
};
$('#new-profile').onclick=()=>{if(busy)return notice('Wait for the current save.',true);$('#profile-form').reset();$('#profile-dialog').showModal();};
$('#cancel-profile').onclick=()=>$('#profile-dialog').close();
$('#profile-form').onsubmit=async e=>{e.preventDefault();try{const p=await api('/api/profiles','POST',{name:new FormData(e.target).get('name')});$('#profile-dialog').close();await switchProfile(p.id);notice('Playthrough created');}catch(e){notice(e.message,true);}};
async function switchProfile(id){const s=await api('/api/state','GET',undefined,id);active=id;state=s;selected=null;showRoute=false;page=0;try{localStorage.setItem('journal-profile',active);}catch{}render();}
$('#profile').onchange=async e=>{if(busy){e.target.value=active;notice('Wait for the current save.',true);return;}try{await switchProfile(e.target.value);notice('Playthrough loaded');}catch(e){notice(e.message,true);render();}};
$('#chapter').onchange=()=>mutate(()=>api('/api/profile','PATCH',{chapter:Number($('#chapter').value)}),'Chapter saved');
$('#spoilers').onchange=()=>mutate(()=>api('/api/profile','PATCH',{spoilers:$('#spoilers').checked}),'Chapter filter saved');
$('#refresh').onclick=()=>mutate(()=>Promise.resolve(),'Latest progress loaded');
$('#rename').onclick=()=>mutate(()=>api('/api/profile','PATCH',{name:$('#profile-name').value}),'Playthrough renamed');
$('#import-legacy').onclick=async()=>{try{let value=JSON.parse($('#legacy-json').value);let ids=Array.isArray(value)?value:value.completedMarkers;if(!Array.isArray(ids))throw Error('Expected an array or completedMarkers property');
  await mutate(async()=>{const r=await api('/api/import-legacy','POST',{completedMarkers:ids});$('#legacy-json').value='';return r;},r=>'Imported '+r.count+' matching marker IDs');
}catch(e){notice(e.message,true);}};
async function mutate(fn,msg){
  if(busy){notice('A save is in progress; wait a moment.',true);return;}
  busy=true;const profileAtStart=active;$('#profile').disabled=true;$('#new-profile').disabled=true;
  try{const r=await fn();if(active===profileAtStart){state=await api('/api/state');render();}notice(typeof msg==='function'?msg(r):msg);}
  catch(e){notice(e.message,true);}finally{busy=false;$('#profile').disabled=false;$('#new-profile').disabled=false;}
}
async function init(){try{const data=await api('/api/catalog');catalog=data.markers;categories=data.categories;try{await switchProfile(active);}catch{await switchProfile('main');}notice('Journal ready · '+catalog.length+' built-in locations');}catch(e){notice('Could not load journal: '+e.message,true);}}
init();
