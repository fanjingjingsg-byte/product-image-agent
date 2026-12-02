import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const out = new URL('../dist/', import.meta.url);
const src = new URL('../public/', import.meta.url);
await mkdir(out, {recursive:true});
const page = await readFile(new URL('index.html',src),'utf8');
await writeFile(new URL('index.html',out),page.replace('<html lang="zh-CN">','<html lang="zh-CN" data-hosted>').replace('本地工作区','云端工作区'));
for (const file of ['app.js','style.css']) await copyFile(new URL(file,src),new URL(file,out));
await copyFile(new URL(import.meta.resolve('heic-to/csp')),new URL('heic.js',out));
