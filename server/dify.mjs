import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { getToken } from './vault.mjs';

const api = 'https://api.dify.ai/v1';
export const resultsDir = new URL('../.local/results/', import.meta.url);
export const ratios = ['1:1', '3:4', '4:3', '2:3', '3:2', '16:9', '9:16'];
export const scenes = ['两种都要', '纯商品展示场景', '人机交互场景'];

async function dify(path, options, signal) {
  const token = await getToken();
  const response = await fetch(api + path, {
    ...options, signal, redirect: 'error',
    headers: { ...options.headers, Authorization: 'Bearer ' + token }
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error('Dify 请求失败（' + response.status + '）' + (detail.code || ''));
  }
  return response;
}

async function* events(body) {
  let pending = '';
  for await (const part of body.pipeThrough(new TextDecoderStream())) {
    pending += part;
    let end;
    while ((end = pending.indexOf('\n')) !== -1) {
      const line = pending.slice(0, end).trim();
      pending = pending.slice(end + 1);
      if (line.startsWith('data:') && line.slice(5).trim()) yield JSON.parse(line.slice(5));
    }
  }
  if (pending.trim().startsWith('data:')) yield JSON.parse(pending.trim().slice(5));
}

function imageLinks(value) {
  const urls = [];
  function visit(item) {
    if (!item) return;
    if (Array.isArray(item)) { item.forEach(visit); return; }
    if (typeof item === 'object') {
      if (item.url && (!item.type || item.type === 'image')) urls.push(item.url);
      Object.values(item).forEach(visit);
    } else if (typeof item === 'string') {
      for (const match of item.matchAll(/!\[[^\]]*\]\(<?([^\s)>]+)>?(?:\s+"[^"]*")?\)/g)) urls.push(match[1]);
      if (/^(https:\/\/|\/files\/)[^\s<>"]+$/.test(item)) urls.push(item);
      for (const match of item.matchAll(/https:\/\/[^\s<>"()\[\]]+?\.(?:png|jpe?g|webp)(?:\?[^\s<>"()\[\]]*)?/gi)) urls.push(match[0]);
    }
  }
  visit(value);
  return [...new Set(urls.map(link => link.replaceAll('&amp;', '&')))];
}

export function imageType(bytes) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg';
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png';
  if (bytes.toString('ascii', 0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP') return 'webp';
  return null;
}

export async function readImage(link, signal) {
  let url = new URL(link, 'https://api.dify.ai');
  for (let hop = 0; hop < 4; hop++) {
    const allowed = ['dify.ai', ...(process.env.IMAGE_CDN_HOSTS || '').split(',').filter(Boolean)];
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !allowed.some(h => url.hostname === h || url.hostname.endsWith('.' + h))) {
      throw new Error('尚未配置出图服务的下载域名：' + url.hostname);
    }
    const response = await fetch(url, {signal, redirect: 'manual'});
    if ([301,302,303,307,308].includes(response.status) && response.headers.has('location')) {
      url = new URL(response.headers.get('location'), url);
      await response.body?.cancel();
      continue;
    }
    if (!response.ok) throw new Error('读取成片失败（' + response.status + '）');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 40_000_000) throw new Error('成片文件过大');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    const ext = imageType(bytes);
    if (!ext) throw new Error('出图服务返回的文件无法识别为图片');
    return { bytes, ext };
  }
  throw new Error('成片下载地址重定向过多');
}

async function cacheImage(link, signal) {
  const { bytes, ext } = await readImage(link, signal);
  const name = randomUUID() + '.' + ext;
  await mkdir(resultsDir, {recursive: true, mode: 0o700});
  await writeFile(new URL(name, resultsDir), bytes, {mode: 0o600});
  return '/results/' + name;
}

export async function generate({file, ratio, scene, count, prompt, conversation, user}, emit, signal, saveImage = cacheImage) {
  emit({step: '正在上传商品照'});
  const form = new FormData();
  form.set('file', file, file.name);
  form.set('user', user);
  const upload = await (await dify('/files/upload', {method:'POST', body:form}, signal)).json();
  const product = {type:'image', transfer_method:'local_file', upload_file_id:upload.id};
  const payload = {
    inputs: {product_image:product, ratio, scene, count}, user,
    query: '生成' + count + '张' + ratio + '的商品图，场景类型：' + scene + '。' + prompt,
    response_mode:'streaming', auto_generate_name:false
  };
  if (conversation) payload.conversation_id = conversation;
  emit({step:'已上传，等待 Chatflow 启动'});
  const response = await dify('/chat-messages', {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}, signal);
  const files = [];
  let answer = '', outputs = {}, ended = false, conversationId;
  for await (const e of events(response.body)) {
    conversationId = e.conversation_id || conversationId;
    if (e.event === 'error') throw new Error('Dify 生成失败：' + (e.code || '服务异常'));
    if (e.event === 'workflow_started') emit({step:'工作流已启动'});
    if (e.event === 'node_started' && e.data?.title) emit({step:e.data.title});
    if (e.event === 'message') answer += e.answer || '';
    if (e.event === 'message_replace') answer = e.answer || '';
    if (e.event === 'message_file' && e.type === 'image' && e.belongs_to !== 'user') files.push(e.url);
    if (e.event === 'workflow_finished') {
      if (!['succeeded','partial-succeeded'].includes(e.data?.status)) throw new Error('Dify 工作流执行失败：' + String(e.data?.error || e.data?.status || '').replace(/app-[\w-]+/g,'[已隐藏]').slice(0,220));
      outputs = e.data.outputs;
      ended = true;
    }
    if (e.event === 'message_end') { ended = true; files.push(...(e.files || []).filter(f=>f.type==='image' && f.belongs_to !== 'user').map(f=>f.url)); }
  }
  if (!ended) throw new Error('生成连接提前结束，请查看 Dify 运行记录');
  const links = [...new Set([...files.filter(Boolean), ...imageLinks([answer,outputs])])];
  if (!links.length) throw new Error('Chatflow 已结束，但没有返回成片。' + String(answer || '').slice(0,180));
  emit({step:'正在保存成片'});
  const images = [];
  for (const link of links.slice(0,count)) {
    const src = await saveImage(link,signal);
    images.push(src);
    emit({image:src});
  }
  emit({done:true, images, conversationId});
}
