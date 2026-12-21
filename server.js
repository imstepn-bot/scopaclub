import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {initDB,db} from './lib/db.js';
import {game} from './api/game.js';
await initDB();
const base=fileURLToPath(new URL('./public/',import.meta.url)).replace(/\/$/,'');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
function json(res,data,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))}
createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/healthz')return json(res,{ok:true});
 if(u.pathname==='/api/game'&&req.method==='POST'){
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>1_500_000)return json(res,{error:'Richiesta troppo grande.'},413);chunks.push(chunk)}
 let body;try{body=JSON.parse(Buffer.concat(chunks).toString())}catch{return json(res,{error:'Richiesta non valida.'},400)}
 if(!body||typeof body!=='object')return json(res,{error:'Richiesta non valida.'},400);
 const result=await game(body);return json(res,result.data,result.status)
 }
 if(u.pathname==='/api/avatar'&&req.method==='GET'){
 const uid=u.searchParams.get('uid')||'',v=Number(u.searchParams.get('v'));
 if(!/^[a-f0-9-]{36}$/i.test(uid)||!Number.isSafeInteger(v)||v<=0){res.writeHead(404);return res.end()}
 const photo=await db.prepare('SELECT data FROM avatar_photos WHERE uid=? AND version=?').bind(uid,v).first();
 if(!photo){res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'});return res.end(Buffer.from(photo.data.split(',')[1],'base64'))
 }
 if(!['GET','HEAD'].includes(req.method))return json(res,{error:'Metodo non consentito'},405);
 const path=resolve(base,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
 if(!path.startsWith(base+sep))return json(res,{error:'Non trovato'},404);
 if(!(await stat(path).catch(()=>null))?.isFile())return json(res,{error:'Non trovato'},404);
 res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':path.endsWith('.html')?'no-cache':path.match(/\.(js|css)$/)?'no-cache':'public, max-age=86400','X-Content-Type-Options':'nosniff'});
 res.end(req.method==='HEAD'?undefined:await readFile(path));
 }catch(e){console.error(e);if(!res.headersSent)json(res,{error:'Errore del server.'},500);else res.end()}
}).listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Scopa Club avviato'));
