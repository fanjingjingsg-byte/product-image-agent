import { configure } from '../server/vault.mjs';
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const terminal = process.stdin.isTTY;
const input = createInterface({ input: process.stdin, terminal: false });
try {
  if (terminal) execFileSync('stty', ['-echo'], { stdio: 'inherit' });
  process.stdout.write('输入 Dify Key（隐藏输入）\n');
  const key = await input.question('');
  await configure(key.trim());
  console.log('已保存加密配置');
} finally {
  if (terminal) execFileSync('stty', ['echo'], { stdio: 'inherit' });
  input.close();
}
