const $ = id => document.getElementById(id);
const el = (tag, text, css) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (css) node.className = css;
  return node;
};
const paths = {
  sliders:'M4 7h5m4 0h7M4 17h9m4 0h3M9 4v6m5 4v6',
  upload:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  frame:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M9 12h6m-3-3v6',
  film:'M3 5h18v14H3zM7 5v14m10-14v14M3 10h4m10 0h4m-18 4h4m10 0h4',
  chat:'M4 4h16v12H9l-5 4zM8 9h8',
  spark:'m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z'
};
for (const icon of document.querySelectorAll('[data-icon]')) {
  icon.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[icon.dataset.icon]+'"/></svg>';
}

const pages = document.documentElement.hasAttribute('data-pages');
const apiOrigin = pages ? 'https://product-image-agent-five.vercel.app' : '';
let pagesSession = '';
const hosted = document.documentElement.hasAttribute('data-hosted');
$('cloud-access').hidden = !hosted;

const samples = [
  {src:'/reference.jpg', label:'商品原图'},
  {src:'/sample-1.png', label:'纯商品展示', downloadable:true},
  {src:'/sample-2.png', label:'人机交互', downloadable:true}
];
let film = [], sampleMode = false, selected = 0;
let file, originalUrl, ratio = '1:1', count = 2, busy = false, preparing = false;
let revision = 0, turnNumber = 0, conversation = null;
const validResults = /^\/results\/[a-f0-9-]{36}\.(png|webp|jpeg)$/;
const status = text => { $('preview-status').textContent = text; };
const error = message => { $('error').textContent = message; $('error').hidden = !message; };

function download(item, label) {
  const a = el('a',label);
  a.href = item.filename ? item.src : item.src + '?download';
  a.download = item.filename || item.src.split('/').pop();
  return a;
}
function zoom(item) {
  $('zoom-image').src = item.src;
  $('zoom-image').alt = item.label;
  $('lightbox').showModal();
}
$('close').onclick = () => $('lightbox').close();
$('lightbox').onclick = e => { if (e.target === $('lightbox')) $('lightbox').close(); };

function showFilm() {
  const wall = selected === -1;
  const view = wall ? film.filter(x=>x.downloadable) : [film[selected]];
  $('stage-images').replaceChildren();
  if (!film.length) {
    $('stage-images').append(el('p','上传商品照后，可在这里查看原图和生成结果。','empty-stage'));
  }
  $('stage-images').classList.toggle('wall',wall && view.length>1);
  for (const item of view.filter(Boolean)) {
    const figure = el('figure'), btn = el('button'), img = el('img');
    img.src = item.src; img.alt = item.label; btn.type = 'button';
    btn.setAttribute('aria-label','放大'+item.label); btn.append(img); btn.onclick = ()=>zoom(item);
    const caption = el('figcaption',item.label);
    if (item.downloadable) caption.append(download(item,'下载原图'));
    figure.append(btn,caption); $('stage-images').append(figure);
  }
  $('film').replaceChildren();
  const tab = (item, index) => {
    const btn = el('button',undefined,'thumb'); btn.type='button';
    btn.setAttribute('aria-pressed',String(index === selected));
    if (item.src) {const img=el('img');img.src=item.src;img.alt='';btn.append(img);}
    btn.append(el('span',item.label));
    btn.onclick = ()=>{selected=index;showFilm();};
    $('film').append(btn);
  };
  film.forEach(tab);
  if (film.filter(x=>x.downloadable).length > 1) tab({label:'图片墙'},-1);
  $('film-count').textContent = (sampleMode ? '实拍生成示例 · ' : '') + Math.max(0, film.length-1) + ' 张成片';
  if (!busy) status(sampleMode?'示例作品':wall?'图片墙':film[selected]?.label || '待生成');
}
showFilm();
async function loadSamples() {
  const available = await Promise.all(samples.map(async item =>
    (await fetch(item.src, { method: 'HEAD' })).ok
  ));
  if (!available.every(Boolean)) return;
  $('use-sample').hidden = false;
  if (revision || busy) return;
  film = samples;
  sampleMode = true;
  selected = 1;
  showFilm();
}
if (!hosted) loadSamples().catch(() => {});

function controls() {
  $('settings').disabled = busy;
  $('generate').disabled = busy || preparing;
  $('minus').disabled = count <= 1;
  $('plus').disabled = count >= 4;
  $('count').value = count + ' 张';
}
$('minus').onclick = ()=>{ count=Math.max(1,count-1); conversation=null; controls(); };
$('plus').onclick = ()=>{ count=Math.min(4,count+1); conversation=null; controls(); };
$('scene').onchange = ()=>{ conversation=null; };
for (const value of ['1:1','3:4','4:3','2:3','3:2','16:9','9:16']) {
  const btn = el('button',undefined,'ratio'), rect = el('i');
  const [w,h]=value.split(':').map(Number);
  rect.style.width = (12*w/Math.max(w,h))+'px'; rect.style.height=(12*h/Math.max(w,h))+'px';
  btn.type='button';btn.append(rect,document.createTextNode(value));
  btn.setAttribute('aria-pressed',String(value===ratio));
  btn.onclick=()=>{
    ratio=value;conversation=null;
    for(const b of $('ratios').children) b.setAttribute('aria-pressed',String(b===btn));
  };
  $('ratios').append(btn);
}
controls();
async function decode(blob) {
  const img = new Image();
  const url = URL.createObjectURL(blob);
  try { img.src=url; await img.decode(); return img; }
  finally { URL.revokeObjectURL(url); }
}
async function compress(input) {
  let photo=input, img;
  try { img=await decode(photo); } catch {
    if (!/\.hei[cf]$/i.test(photo.name) && !/hei[cf]/i.test(photo.type)) throw new Error('这个文件无法读取，请选择商品照片');
    const {heicTo}=await import(pages ? apiOrigin+'/heic.js' : './heic.js');
    photo=await heicTo({blob:input,type:'image/jpeg',quality:.94});
    img=await decode(photo);
  }
  if (photo.size<=3000000 && ['image/jpeg','image/png','image/webp'].includes(photo.type)) {
    return photo===input ? input : new File([photo],'product.jpg',{type:photo.type});
  }
  const canvas = document.createElement('canvas');
  const scale=Math.min(1,3000/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  while(true) {
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for(const quality of [.9,.78,.65]) {
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
      if (!blob) throw new Error('压缩失败，请重新选择图片');
      if (blob.size<=3000000) return new File([blob],'product.jpg',{type:'image/jpeg'});
    }
    canvas.width=Math.max(1,Math.floor(canvas.width*.75));
    canvas.height=Math.max(1,Math.floor(canvas.height*.75));
  }
}
const sizeLabel = bytes => bytes >= 1000000 ? (bytes/1000000).toFixed(2)+' MB' : Math.ceil(bytes/1000)+' KB';
async function choose(input) {
  if(!input || busy) return;
  const id=++revision;
  preparing=true;controls();error('');status('正在处理照片');
  try {
    const result=await compress(input);
    if(id!==revision) return;
    conversation=null;file=result;
    if(originalUrl) URL.revokeObjectURL(originalUrl);
    originalUrl=URL.createObjectURL(result);
    const thumb=el('img'), box=el('div'), info=el('div',undefined,'attached');
    thumb.src=originalUrl;thumb.alt='所选商品';
    box.append(el('strong','商品照已就绪 · 点击更换'),el('small',sizeLabel(input.size)+(input.size!==result.size?' → '+sizeLabel(result.size):'')+' · '+(result.type.split('/')[1]||'图片').toUpperCase()));
    info.append(thumb,box);$('upload-contents').replaceChildren(info);
    film=[{src:originalUrl,label:'商品原图'}];selected=0;sampleMode=false;showFilm();
  } catch(e) { if(id===revision){error(e.message);showFilm();} }
  finally { if(id===revision){preparing=false;controls();} $('file').value=''; }
}
$('file').onchange=e=>choose(e.target.files[0]);
$('use-sample').onclick=async()=>{
  try {const r=await fetch('/reference.jpg');if(!r.ok)throw Error();await choose(new File([await r.blob()],'示例商品照.jpg',{type:'image/jpeg'}));}
  catch {error('示例图片读取失败');}
};
for(const type of ['dragenter','dragover','dragleave','drop']) $('drop').addEventListener(type,e=>{
  e.preventDefault();$('drop').classList.toggle('drag',type==='dragover'||type==='dragenter');
  if(type==='drop') choose(e.dataTransfer.files[0]);
});

function addTurn(brief) {
  $('empty')?.remove(); $('turn-count').textContent=(++turnNumber)+' 轮';
  const turn=el('article',undefined,'turn'), user=el('p',undefined,'user-line'), agent=el('p',undefined,'agent-line');
  user.append(el('span','你','speaker'),el('span',brief));
  const message=el('span','正在提交');
  agent.append(el('span','取景','speaker'),message);
  const steps=el('details'),list=el('ol'),links=el('div');
  steps.append(el('summary','运行步骤'),list);
  turn.append(user,agent,steps,links);$('messages').append(turn);
  return {message,list,links};
}
$('form').onsubmit = async e=>{
  e.preventDefault();
  if(busy || preparing) return;
  if(!file){ error('请先上传一张商品图。');$('file').focus();return; }
  if(hosted && !$('access-code').value.trim()){error('请输入生成访问码');$('access-code').focus();return;}
  busy=true;controls();error('');
  const scene=$('scene').value, prompt=$('prompt').value.trim();
  const turn=addTurn([ratio,scene,count+' 张',prompt].filter(Boolean).join(' · '));
  const start=Date.now();let step='正在提交',done=false;
  const tick=()=>{const seconds=Math.floor((Date.now()-start)/1000);$('button-label').textContent=step+' · '+seconds+' 秒';};
  const timer=setInterval(tick,1000);tick();
  film=[{src:originalUrl,label:'商品原图'}];selected=0;sampleMode=false;showFilm();status(step);
  try {
    const body=new FormData();
    for(const [k,v] of Object.entries({file,ratio,scene,count,prompt,conversation:conversation||''})) body.append(k,v);
    const headers={'X-Studio':'generate'};
    if(hosted) headers['X-Studio-Access']=$('access-code').value.trim();
    if (pagesSession) headers['X-Studio-Session']=pagesSession;
    const r=await fetch(apiOrigin+'/api/generate',{method:'POST',headers,body});
    if(!r.ok) throw new Error(await r.text());
    if (pages) pagesSession = r.headers.get('X-Studio-Session') || pagesSession;
    let pending='';
    const reader=r.body.getReader(), decoder=new TextDecoder();
    while(true) {
      const {done:finished,value}=await reader.read();
      if(finished) break;
      pending+=decoder.decode(value,{stream:true});
      let end;
      while((end=pending.indexOf('\n'))!==-1){
        const line=pending.slice(0,end);pending=pending.slice(end+1);
        if(!line) continue;
        const event=JSON.parse(line);
        if(event.error) throw new Error(event.error);
        if(event.step){step=event.step;tick();status(step);turn.message.textContent=step;turn.list.append(el('li',step));}
        if(event.image){
          const item={src:event.image,label:'成片 '+film.length,downloadable:true};
          if(hosted && /^\/api\/image\?ticket=[A-Za-z0-9_-]+$/.test(event.image)){
            const response=await fetch(apiOrigin+event.image,pages ? {headers:{'X-Studio-Session':pagesSession}} : {});
            if(!response.ok) throw new Error('成片读取失败，请重新生成');
            const blob=await response.blob();
            if(!['image/png','image/jpeg','image/webp'].includes(blob.type)) throw new Error('成片格式无效');
            item.src=URL.createObjectURL(blob);
            item.filename='商品图-'+turnNumber+'-'+film.length+'.'+blob.type.split('/')[1];
          } else if(!validResults.test(event.image)) throw new Error('成片地址无效');
          film.push(item);selected=-1;showFilm();
          const a=download(item,'下载'+item.label);a.className='conversation-download';turn.links.append(a);
        }
        if(event.done){
          done=true;conversation=event.conversationId;
          turn.message.textContent='已生成 '+(film.length-1)+' / '+count+' 张，耗时 '+Math.round((Date.now()-start)/1000)+' 秒。';
          $('prompt').value='';
        }
      }
    }
    if(!done) throw new Error('连接已中断，请查看本轮进度后重试');
  } catch(e) {turn.message.textContent=e.message;error(e.message);}
  finally{clearInterval(timer);busy=false;controls();$('button-label').textContent='生成';showFilm();}
};
for (const link of document.querySelectorAll('nav a')) link.onclick=()=>{
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a===link));
};
