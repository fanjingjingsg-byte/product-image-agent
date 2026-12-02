import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const vault = fileURLToPath(new URL('../.local/dify.enc', import.meta.url));
const project = createHash('sha256').update(vault).digest('hex').slice(0, 16);
const masterFile = join(homedir(), 'Library/Application Support/StillStudio', project + '.key');

export async function configure(token) {
  if (!/^app-[A-Za-z0-9_-]+$/.test(token)) throw new Error('API Key 格式有误');
  await mkdir(dirname(vault), { recursive: true, mode: 0o700 });
  await mkdir(dirname(masterFile), { recursive: true, mode: 0o700 });
  try {
    await writeFile(masterFile, randomBytes(32), { flag: 'wx', mode: 0o600 });
  } catch (error) { if (error.code !== 'EEXIST') throw error; }
  const master = await readFile(masterFile);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', master, iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  await writeFile(vault, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), { mode: 0o600 });
}

export async function getToken() {
  const [master, encrypted] = process.env.VERCEL || process.env.DIFY_CREDENTIAL
    ? [Buffer.from(process.env.STUDIO_MASTER_KEY || '', 'base64'), Buffer.from(process.env.DIFY_CREDENTIAL || '', 'base64')]
    : await Promise.all([readFile(masterFile), readFile(vault)]);
  const decipher = createDecipheriv('aes-256-gcm', master, encrypted.subarray(0, 12));
  decipher.setAuthTag(encrypted.subarray(12, 28));
  return Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString();
}
