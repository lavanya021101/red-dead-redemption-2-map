'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { makeStore, Invalid } = require('./companion/store');
const publicDir=path.join(__dirname,'public');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const defaults=require('./public/markers.default.json');
function createServer({dbFile=process.env.RDR2_DB || path.join(__dirname,'personal-data','companion.sqlite')}={}) {
  const store=makeStore(dbFile,defaults);
  const send=(res,code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  const body=async req=>{
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) throw new Invalid('Expected JSON request',415);
    let bytes=0;const chunks=[];
    for await(const chunk of req){bytes+=chunk.length;if(bytes>256*1024)throw new Invalid('Request too large',413);chunks.push(chunk);}
    try {return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new Invalid('Malformed JSON');}
  };
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    try {
      const url=new URL(req.url,'http://localhost');
      const p=url.pathname;
      if(p.startsWith('/api/')){
        if(!['GET','HEAD'].includes(req.method)){
          const origin=req.headers.origin;
          if(origin){
            let host;try{host=new URL(origin).host;}catch{throw new Invalid('Invalid origin',403);}
            if(host!==req.headers.host)throw new Invalid('Cross-origin writes are not allowed',403);
          }
          if(req.headers['sec-fetch-site']==='cross-site')throw new Invalid('Cross-origin writes are not allowed',403);
        }
        const id=url.searchParams.get('profile')||'main';
        const method=req.method;
        if(method==='GET'&&p==='/api/catalog') return send(res,200,{markers:store.catalog,categories:store.categories});
        if(method==='GET'&&p==='/api/state') return send(res,200,store.state(id));
        if(method==='GET'&&p==='/api/export'){
          res.setHeader('Content-Disposition','attachment; filename="rdr2-playthrough.json"');
          return send(res,200,{version:1,exportedAt:new Date().toISOString(),...store.state(id)});
        }
        if(method==='POST'&&p==='/api/profiles') return send(res,201,store.createProfile(await body(req)));
        if(method==='PATCH'&&p==='/api/profile') return send(res,200,store.updateProfile(id,await body(req)));
        if(method==='POST'&&p==='/api/markers')return send(res,201,store.saveMarker(id,await body(req)));
        if(p.startsWith('/api/markers/')){
          const markerId=decodeURIComponent(p.slice(13));
          if(method==='PUT')return send(res,200,store.saveMarker(id,await body(req),markerId));
          if(method==='DELETE'){store.deleteMarker(id,markerId);return send(res,200,{ok:true});}
        }
        if(method==='PATCH'&&p.startsWith('/api/progress/'))return send(res,200,store.setProgress(id,decodeURIComponent(p.slice(14)),await body(req)));
        if(method==='PATCH'&&p==='/api/species'){
          const v=await body(req);if(!v||typeof v!=='object')throw new Invalid('Expected an object');
          return send(res,200,store.setSpecies(id,v.category,v.name,v.changes));
        }
        if(method==='POST'&&p==='/api/import-legacy'){const v=await body(req);return send(res,200,store.importLegacy(id,v?.completedMarkers));}
        return send(res,404,{error:'API endpoint not found'});
      }
      if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,{error:'Method not allowed'});
      let rel=p==='/'?'companion/index.html':decodeURIComponent(p.slice(1));
      // Only expose companion source, the existing data-list script and existing tile images.
      if(!/^(companion\/[a-zA-Z0-9._-]+|js\/data\.js|imgs\/tiles\/[2-8]\/\d+_\d+\.jpg)$/.test(rel))return send(res,404,{error:'Not found'});
      const filename=path.join(publicDir,rel);
      const stat=await fs.promises.stat(filename).catch(()=>null);
      if(!stat?.isFile())return send(res,404,{error:'Not found'});
      res.writeHead(200,{'Content-Type':MIME[path.extname(filename)]||'application/octet-stream','Content-Length':stat.size,'Cache-Control':rel.startsWith('imgs/')?'public, max-age=86400':'no-cache'});
      if(req.method==='HEAD')return res.end();
      const stream=fs.createReadStream(filename);stream.on('error',()=>res.destroy());stream.pipe(res);
    } catch(e){if(res.headersSent)return res.destroy();if(!e.status)console.error(e);send(res,e.status||500,{error:e.status?e.message:'Unexpected server error'});}
  });
  server.on('close',()=>store.db.close());
  return server;
}
if(require.main===module){
  const host=process.env.RDR2_HOST||'127.0.0.1';const port=Number(process.env.RDR2_PORT||3001);
  createServer().listen(port,host,()=>console.log('RDR2 companion: http://'+host+':'+port+' (private trusted network only)'));
}
module.exports={createServer};
