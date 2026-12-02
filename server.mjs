import http from 'node:http';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { generate, ratios, scenes, resultsDir, imageType } from './server/dify.mjs';

const port = Number(process.env.PORT || 4317);
const publicDir = new URL('./public/', import.meta.url);
const mime = {html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',json:'application/json'};
const assets = new Set(['index.html','style.css','app.js','reference.jpg','sample-1.png','sample-2.png','heic.js']);
const sessions = new Map();
const fail = (res,status,text) => {res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'}); res.end(text);};
const server = http.createServer(async (req,res) => {
  try {
    if (!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host)) return fail(res,403,'仅限本机访问');
    const origin = 'http://' + req.headers.host;
    const url = new URL(req.url,origin);
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; worker-src blob: 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    if (req.method === 'POST' && url.pathname === '/api/generate') {
      if ((req.headers.origin && req.headers.origin !== origin) || req.headers['x-studio'] !== 'generate') return fail(res,403,'来源无效');
      if (!req.headers['content-type']?.startsWith('multipart/form-data')) return fail(res,415,'请使用图片表单');
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 3_050_000) return fail(res,413,'图片须小于 3 MB');
        chunks.push(chunk);
      }
      const form = await new Response(Buffer.concat(chunks),{headers:{'content-type':req.headers['content-type']}}).formData();
      const file = form.get('file'), count = Number(form.get('count')), ratio = form.get('ratio'), scene = form.get('scene'), prompt = form.get('prompt') || '';
      if (!(file instanceof File) || file.size > 3_000_000 || !file.size || !imageType(Buffer.from(await file.slice(0,12).arrayBuffer()))) return fail(res,400,'请选择有效的商品照片（上限 3 MB）');
      if (!ratios.includes(ratio) || !scenes.includes(scene) || ![1,2,3,4].includes(count) || typeof prompt !== 'string' || prompt.length > 2000) return fail(res,400,'生成设置无效');
      let user = (req.headers.cookie || '').match(/(?:^|; )studio=([a-f0-9-]{36})(?:;|$)/)?.[1];
      if (!sessions.has(user)) {
        user = randomUUID();
        sessions.set(user,{busy:false, conversation:null});
        res.setHeader('Set-Cookie','studio='+user+'; HttpOnly; SameSite=Strict; Path=/');
      }
      const session = sessions.get(user);
      if (session.busy) return fail(res,409,'本轮生成仍在进行中');
      session.busy = true;
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'});
      const abort = new AbortController();
      res.on('close',()=>abort.abort());
      try {
        const conversation = form.get('conversation') === session.conversation ? session.conversation : null;
        await generate({file,count,ratio,scene,prompt,conversation,user},event=>{
          if (event.done) session.conversation = event.conversationId;
          res.write(JSON.stringify(event)+'\n');
        },AbortSignal.any([abort.signal,AbortSignal.timeout(600000)]));
      } catch(e) {
        const message = e.code === 'ENOENT' ? '服务端缺少密钥配置' : e.message;
        res.write(JSON.stringify({error:String(message).replace(/app-[\w-]+/g,'[已隐藏]')})+'\n');
      } finally { session.busy = false; res.end(); }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res,405,'方法不支持');
    const name = url.pathname.slice(1) || 'index.html';
    let fileUrl;
    if (name === 'heic.js') {
      try { fileUrl = new URL(import.meta.resolve('heic-to/csp')); }
      catch { fileUrl = new URL('heic.js',publicDir); }
    } else if (assets.has(name)) fileUrl = new URL(name,publicDir);
    else if (/^results\/[a-f0-9-]{36}\.(png|jpeg|webp)$/.test(name)) fileUrl = new URL(name.slice(8),resultsDir);
    else return fail(res,404,'未找到');
    const info = await stat(fileUrl);
    const ext = name.split('.').pop();
    if (url.searchParams.has('download')) res.setHeader('Content-Disposition','attachment; filename="still-studio-'+name.split('/').pop()+'"');
    res.writeHead(200,{'Content-Type':mime[ext],'Content-Length':info.size});
    if (req.method === 'HEAD') res.end(); else createReadStream(fileUrl).on('error',()=>res.destroy()).pipe(res);
  } catch (e) { if (!res.headersSent) fail(res,e.code === 'ENOENT'?404:400,'请求未完成'); else res.end(); }
});
server.listen(port,'127.0.0.1',()=>console.log('Still Studio · http://127.0.0.1:'+port));
