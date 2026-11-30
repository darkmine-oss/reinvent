// Shared bits for push/pull against a hosted planner (Railway).
// URL: first CLI argument or REMOTE_URL. Password: APP_PASSWORD.
import fs from 'node:fs/promises';

export const LOCAL_FILE = new URL('../data/local.json', import.meta.url);

export function remote(script) {
  const base = (process.argv[2] || process.env.REMOTE_URL || '').replace(/\/$/, '');
  if (!base || !process.env.APP_PASSWORD) {
    console.error(`Usage: APP_PASSWORD=... node scripts/${script} <url>   (or set REMOTE_URL)`);
    process.exit(1);
  }
  const headers = { authorization: 'Basic ' + Buffer.from(':' + process.env.APP_PASSWORD).toString('base64') };
  const call = async (method, path, body) => {
    const r = await fetch(base + path, {
      method, headers: body ? { ...headers, 'content-type': 'application/json' } : headers, body,
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  };
  return { base, call };
}

export async function backupLocal() {
  try {
    await fs.copyFile(LOCAL_FILE, new URL('../data/local.json.bak', import.meta.url));
    return true;
  } catch { return false; }
}
