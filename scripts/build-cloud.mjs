import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const pages = process.argv.includes('--pages');
const out = new URL(pages ? '../dist-pages/' : '../dist/', import.meta.url);
const src = new URL('../public/', import.meta.url);
await mkdir(out, {recursive:true});
const page = await readFile(new URL('index.html',src),'utf8');
const attributes = pages ? 'data-hosted data-pages' : 'data-hosted';
const html = page.replace('<html lang="zh-CN">','<html lang="zh-CN" '+attributes+'>').replace('本地工作区','云端工作区');
await writeFile(new URL('index.html',out),html.replace('href="/style.css"','href="./style.css"').replace('src="/app.js"','src="./app.js"'));
for (const file of ['app.js','style.css']) await copyFile(new URL(file,src),new URL(file,out));
if (pages) await writeFile(new URL('.nojekyll',out),'');
else await copyFile(new URL(import.meta.resolve('heic-to/csp')),new URL('heic.js',out));
