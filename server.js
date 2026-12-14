// IPL Auction server. No dependencies. Run: node server.js
const http=require('http'),fs=require('fs'),crypto=require('crypto');
const PORT=process.env.PORT||3000,store=new Map(),owners=new Map(),subs=new Set();
const idOf=key=>'u'+crypto.createHash('sha256').update(String(key)).digest('hex').slice(0,16);
function client(){
 const make=()=>crypto.getRandomValues(new Uint8Array(16)).join('-');
 let key;try{key=sessionStorage.getItem('key')||localStorage.getItem('key')||make();sessionStorage.setItem('key',key);localStorage.setItem('key',key)}catch(e){key=make()}
 const call=async(url,body)=>{const r=await fetch(url,body&&{method:'POST',body:JSON.stringify(body)});if(!r.ok)throw{code:r.status};return r.json()};
 const snap=d=>({id:d.id,exists:d.value!==null,data:()=>d.value});
 const listen=(path,many,next,fail)=>{const es=new EventSource('/watch?path='+encodeURIComponent(path)+(many?'&many=1':''));
  es.onmessage=e=>{const d=JSON.parse(e.data);next(many?{docs:d.map(snap)}:snap(d))};return()=>es.close()};
 const db={doc:p=>({set:v=>call('/set',{key,path:p,value:v}),get:async()=>snap(await call('/get?path='+encodeURIComponent(p))),onSnapshot:(n,f)=>listen(p,false,n,f)}),
  collection:p=>({onSnapshot:(n,f)=>listen(p,true,n,f)})};
 const id=call('/id',{key}).then(r=>r.id);
 window.claude={use:async n=>n==='db'?db:{id:()=>id}};
}
const read=p=>({id:p.split('/').pop(),value:store.get(p)??null});
const view=s=>s.many?[...store.keys()].filter(k=>k.startsWith(s.path+'/')).map(read):read(s.path);
const push=s=>s.res.write('data: '+JSON.stringify(view(s))+'\n\n');
http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x'),path=u.searchParams.get('path');
 const send=(code,o)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(o))};
 if(u.pathname==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
  return res.end(fs.readFileSync(__dirname+'/index.html','utf8').replace('<script>',()=>'<script>('+client+')();</script><script>').replaceAll('Friends need Contributor access to this page to play online.','Send friends this web address and your room code.'))}
 if(u.pathname==='/get')return send(200,read(path||''));
 if(u.pathname==='/watch'){res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'});
  const s={path,many:u.searchParams.has('many'),res};subs.add(s);push(s);
  const beat=setInterval(()=>res.write(':\n\n'),20000);return req.on('close',()=>{clearInterval(beat);subs.delete(s)})}
 let body='';req.on('data',d=>{body+=d;if(body.length>3e5)req.destroy()});
 req.on('end',()=>{try{
  const b=JSON.parse(body),me=idOf(b.key);
  if(u.pathname==='/id')return send(200,{id:me});
  if(u.pathname!=='/set')return send(404,{});
  const m=/^rooms\/([A-Z0-9]{5})(\/actions\/(u[0-9a-f]{16}))?$/.exec(b.path);
  if(!m)return send(400,{});
  // only the room creator writes the room; players write only their own actions
  if(m[3]){if(m[3]!==me)return send(403,{})}
  else{if((owners.get(b.path)||me)!==me)return send(403,{});if(!owners.has(b.path)&&owners.size>=500)return send(503,{});owners.set(b.path,me)}
  if(m[3]&&!owners.has('rooms/'+m[1]))return send(404,{});
  store.set(b.path,b.value);send(200,{});
  for(const s of subs)if(s.many?b.path.startsWith(s.path+'/'):s.path===b.path)push(s);
 }catch(e){send(400,{})}})
}).listen(PORT,()=>console.log('Open http://localhost:'+PORT));
