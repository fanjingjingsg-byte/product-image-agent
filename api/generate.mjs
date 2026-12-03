import { isPages, preflight, withPages } from '../server/pages-origin.mjs';
import { randomUUID } from 'node:crypto';
import { generate, imageType, ratios, scenes } from '../server/dify.mjs';
import { authorized, seal, session } from '../server/cloud-session.mjs';

export const OPTIONS = preflight;
export const POST = withPages(async function generateImages(request) {
  if (!authorized(request)) return new Response('访问码无效，请重新输入', {status:401});
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin && !isPages(request)) || request.headers.get('x-studio') !== 'generate') {
    return new Response('请求来源无效', {status:403});
  }
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) return new Response('请选择商品图片', {status:415});
  let form;
  try { form = await request.formData(); } catch { return new Response('上传内容无效', {status:400}); }
  const file = form.get('file'), count = Number(form.get('count')), prompt = form.get('prompt') || '';
  const ratio = form.get('ratio'), scene = form.get('scene');
  if (!(file instanceof File) || !file.size || file.size > 3_000_000 || !imageType(Buffer.from(await file.slice(0,12).arrayBuffer()))) {
    return new Response('商品照片须为 3 MB 以内的 JPG、PNG 或 WebP', {status:400});
  }
  if (!ratios.includes(ratio) || !scenes.includes(scene) || ![1,2,3,4].includes(count) || typeof prompt !== 'string' || prompt.length > 2000) {
    return new Response('生成设置无效', {status:400});
  }
  const prior = session(request);
  const user = prior || randomUUID();
  const conversation = prior && /^[a-f\d-]{36}$/.test(form.get('conversation') || '') ? form.get('conversation') : null;
  const headers = {'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  if (!prior) {
    if (isPages(request)) headers['X-Studio-Session'] = seal({type:'pages-user',user},86400000);
    else headers['Set-Cookie'] = '__Host-studio='+seal({type:'user',user},86400000)+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=86400';
  }
  const abort = new AbortController();
  const signal = AbortSignal.any([abort.signal,request.signal,AbortSignal.timeout(285000)]);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = event => controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));
      const ticket = link => '/api/image?ticket='+seal({type:'image', user, link},300000);
      try {
        await generate({file,count,ratio,scene,prompt,user,conversation},send,signal,ticket);
      } catch (error) {
        if (!abort.signal.aborted) send({error:signal.aborted?'生成超时或连接已断开':String(error.message).replace(/app-[\w-]+/g,'[已隐藏]').slice(0,240)});
      } finally { if (!abort.signal.aborted) controller.close(); }
    },
    cancel() { abort.abort(); }
  });
  return new Response(stream,{headers});
});
