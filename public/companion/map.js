'use strict';
// CRS.Simple projection used by the original map: tile coordinates = world * 2^z / 256.
class JournalMap {
  constructor(canvas,onClick){
    this.c=canvas;this.ctx=canvas.getContext('2d');this.onClick=onClick;
    this.center={lat:-90,lng:128};this.zoom=2;this.markers=[];this.route=[];this.start=null;this.selected=null;
    this.images=new Map();this.pointer=new Map();this.moved=false;this.frame=0;this.hit=[];
    this.observer=new ResizeObserver(()=>this.draw());this.observer.observe(canvas);
    canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);if(!this.pointer.size){this.moved=false;this.down={x:e.offsetX,y:e.offsetY};}this.pointer.set(e.pointerId,{x:e.offsetX,y:e.offsetY});});
    canvas.addEventListener('pointermove',e=>{
      const old=this.pointer.get(e.pointerId);if(!old)return;const now={x:e.offsetX,y:e.offsetY};
      if(this.pointer.size===1){
        if(Math.hypot(now.x-this.down.x,now.y-this.down.y)>4)this.moved=true;
        if(this.moved)this.pan(now.x-old.x,now.y-old.y);
      }else{
        const other=[...this.pointer].find(([id])=>id!==e.pointerId)?.[1];
        if(other){const a=Math.hypot(old.x-other.x,old.y-other.y),b=Math.hypot(now.x-other.x,now.y-other.y);
          if(a>0&&b>0){this.setZoom(this.zoom+Math.log2(b/a),(now.x+other.x)/2,(now.y+other.y)/2);}
        }this.moved=true;
      }this.pointer.set(e.pointerId,now);
    });
    const up=e=>{if(!this.pointer.has(e.pointerId))return;this.pointer.delete(e.pointerId);if(!this.moved&&!this.pointer.size&&e.type==='pointerup'){
      const pt=this.world(e.offsetX,e.offsetY);
      const nearest=[...this.hit].reverse().find(h=>Math.hypot(h.x-e.offsetX,h.y-e.offsetY)<=10);
      this.onClick(pt,nearest?.id||null);
    }if(this.pointer.size){const v=[...this.pointer.values()][0];this.down={...v};this.moved=true;}};
    canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
    canvas.addEventListener('wheel',e=>{e.preventDefault();this.setZoom(this.zoom+(e.deltaY<0?.5:-.5),e.offsetX,e.offsetY);},{passive:false});
    canvas.addEventListener('dblclick',e=>this.setZoom(this.zoom+1,e.offsetX,e.offsetY));
    canvas.addEventListener('keydown',e=>{const k=e.key;const d={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]}[k];if(d){e.preventDefault();this.pan(...d);}else if(k==='+'||k==='='||k==='-'){e.preventDefault();this.setZoom(this.zoom+(k==='-'?-1:1));}});
  }
  get scale(){return 2**this.zoom;}
  clamp(){this.center.lat=Math.max(-190,Math.min(0,this.center.lat));this.center.lng=Math.max(0,Math.min(256,this.center.lng));}
  pan(dx,dy){this.center.lng-=dx/this.scale;this.center.lat+=dy/this.scale;this.clamp();this.draw();}
  pixel(p){return {x:(p.lng-this.center.lng)*this.scale+this.c.clientWidth/2,y:(this.center.lat-p.lat)*this.scale+this.c.clientHeight/2};}
  world(x,y){return {lng:this.center.lng+(x-this.c.clientWidth/2)/this.scale,lat:this.center.lat-(y-this.c.clientHeight/2)/this.scale};}
  setZoom(z,x=this.c.clientWidth/2,y=this.c.clientHeight/2){const w=this.world(x,y);this.zoom=Math.max(2,Math.min(8,z));const after=this.world(x,y);this.center.lng+=w.lng-after.lng;this.center.lat+=w.lat-after.lat;this.clamp();this.draw();}
  focus(p){this.center={lat:p.lat,lng:p.lng};this.zoom=Math.max(4,this.zoom);this.clamp();this.draw();}
  reset(){this.center={lat:-90,lng:128};this.zoom=2;this.draw();}
  update(markers,selected,route,start){this.markers=markers;this.selected=selected;this.route=route;this.start=start;this.draw();}
  draw(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.render();});}
  load(key){let item=this.images.get(key);if(item)return item;const im=new Image();item={im,loaded:false};this.images.set(key,item);im.onload=()=>{item.loaded=true;this.draw();};im.src='/imgs/tiles/'+key+'.jpg';if(this.images.size>250){const oldest=this.images.keys().next().value;this.images.delete(oldest);}return item;}
  render(){
    const w=this.c.clientWidth,h=this.c.clientHeight;if(!w||!h)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);if(this.c.width!==Math.round(w*dpr)||this.c.height!==Math.round(h*dpr)){this.c.width=Math.round(w*dpr);this.c.height=Math.round(h*dpr);}
    const c=this.ctx;c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#394339';c.fillRect(0,0,w,h);
    const z=Math.floor(this.zoom),tileWorld=256/(2**z),tileSize=tileWorld*this.scale;
    const a=this.world(0,0),b=this.world(w,h);
    const x0=Math.max(0,Math.floor(a.lng/tileWorld)),x1=Math.min(Math.ceil(256/tileWorld)-1,Math.floor(b.lng/tileWorld));
    const y0=Math.max(0,Math.floor(-a.lat/tileWorld)),y1=Math.min(Math.ceil(190/tileWorld)-1,Math.floor(-b.lat/tileWorld));
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
      const p=this.pixel({lng:x*tileWorld,lat:-y*tileWorld}),image=this.load(z+'/'+x+'_'+y);
      c.fillStyle=(x+y)%2?'#414b3e':'#465142';c.fillRect(p.x,p.y,tileSize+1,tileSize+1);
      if(image.loaded)c.drawImage(image.im,Math.floor(p.x),Math.floor(p.y),Math.ceil(tileSize)+1,Math.ceil(tileSize)+1);
    }
    if(this.route.length){c.setLineDash([6,5]);c.lineWidth=3;c.strokeStyle='#f4d17c';c.beginPath();[...(this.start?[this.start]:[]),...this.route].forEach((m,i)=>{const p=this.pixel(m);i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y);});c.stroke();c.setLineDash([]);}
    if(this.start){const p=this.pixel(this.start);c.fillStyle='#fff';c.fillRect(p.x-5,p.y-5,10,10);c.strokeStyle='#131913';c.strokeRect(p.x-5,p.y-5,10,10);}
    const colors={'Animal':'#d39167','Bird':'#9ebed9','Fish':'#74cfdc','Plant':'#8ac887','Cigarette Card':'#d8b4ed','Treasure':'#f2ca75','Treasure Map':'#f2ca75','Weapon':'#df8e88','Mission Item':'#edb2a2'};
    this.hit=[];
    for(const m of this.markers){const p=this.pixel(m);if(p.x<-15||p.x>w+15||p.y<-15||p.y>h+15)continue;
      const chosen=m.id===this.selected,r=chosen?8:this.zoom<3.5?4:6;
      c.globalAlpha=m.status==='collected'&&!chosen ? 0.35 : 1;c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.fillStyle=colors[m.category]||'#ede0c7';c.fill();c.strokeStyle=chosen?'#fff':'#19201b';c.lineWidth=chosen?3:1.3;c.stroke();c.globalAlpha=1;
      if(m.planned){c.beginPath();c.arc(p.x,p.y,r+3,0,Math.PI*2);c.strokeStyle='#f4d17c';c.lineWidth=1.5;c.stroke();}
      this.hit.push({id:m.id,...p});
    }
    for(let i=0;i<this.route.length;i++){const p=this.pixel(this.route[i]);c.fillStyle='#19201b';c.beginPath();c.arc(p.x,p.y,11,0,Math.PI*2);c.fill();c.font='bold 11px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#f4d17c';c.fillText(String(i+1),p.x,p.y);}
  }
}
