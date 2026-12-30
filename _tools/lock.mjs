// Locks every page in _private/ with the password of research-notes.html.
// Edit the readable pages in _private/ (git-ignored), then run: node _tools/lock.mjs
// The password is asked for in the terminal and is never saved.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, '_private');
const { subtle } = globalThis.crypto;
const b64 = b => Buffer.from(b).toString('base64');

async function key(password, salt, use){
  const raw = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, [use]);
}

function askPassword(){
  const muted = new Writable({ write(chunk, enc, done){ done(); } });
  const rl = createInterface({ input: process.stdin, output: muted, terminal: Boolean(process.stdin.isTTY) });
  process.stdout.write('Κωδικός του research-notes.html (δεν εμφανίζεται): ');
  return new Promise(resolve => rl.once('line', line => { rl.close(); process.stdout.write('\n'); resolve(line); }));
}

async function opensResearchNotes(password){
  const html = readFileSync(join(ROOT, 'research-notes.html'), 'utf8');
  const [, s, v, c] = html.match(/\{s:"([^"]+)",v:"([^"]+)",c:"([^"]+)"\}/);
  const from = t => Buffer.from(t, 'base64');
  try{ await subtle.decrypt({ name: 'AES-GCM', iv: from(v) }, await key(password, from(s), 'decrypt'), from(c)); return true; }
  catch(e){ return false; }
}

// The script is wrapped in a function so its names cannot clash with those of the page it opens.
const page = (data, up) => `<!doctype html><html lang="el"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Κλειδωμένη σελίδα</title><link rel="icon" href="${up}assets/td-favicon.svg">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@800&family=Inter:wght@400;600&display=swap">
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;align-content:center;padding:24px;background:#03f;color:#fff;font:400 18px/1.5 Inter,system-ui,sans-serif}form{width:100%;max-width:560px;margin:auto}h1{font:800 clamp(44px,11vw,84px)/.95 Manrope,system-ui,sans-serif;letter-spacing:-.045em;margin:0 0 24px}label{display:block;border-top:1px solid #fff;padding-top:20px}div{display:flex;margin:14px 0}input,button{font:600 18px/1 Inter,system-ui,sans-serif;border:2px solid #fff;border-radius:0;min-height:52px;padding:0 16px}input{flex:1;min-width:0;background:#fff;color:#0a0a0a}button{background:#0a0a0a;color:#fff;cursor:pointer}:focus-visible{outline:3px solid #0a0a0a;outline-offset:2px}p{margin:0;min-height:1.5em}a{display:inline-block;margin-top:16px;color:#fff}</style></head>
<body><form><h1>ΚΛΕΙΔΩΜΕΝΗ ΣΕΛΙΔΑ</h1><label for="p">Γράψε τον κωδικό για να ανοίξει.</label><div><input id="p" type="password" autocomplete="current-password" autocapitalize="off" required><button>Άνοιγμα</button></div><p role="status" id="m"></p><a href="${up}index.html">Πίσω στο portfolio</a></form>
<script>(function(){const D=${JSON.stringify(data)},B=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0)),m=document.getElementById('m');
async function go(w,quiet){w=w.toLowerCase().replace(/[^a-z0-9]/g,'');m.textContent='Ανοίγει…';let t;try{const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(w),'PBKDF2',false,['deriveKey']),a=await crypto.subtle.deriveKey({name:'PBKDF2',salt:B(D.s),iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['decrypt']);t=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:B(D.v)},a,B(D.c)))}catch(e){m.textContent=quiet?'':'Ο κωδικός δεν ταιριάζει. Δοκίμασε ξανά.';return}
try{sessionStorage.setItem('rn',w)}catch(e){}document.open();document.write(t);document.close()}
document.querySelector('form').onsubmit=e=>{e.preventDefault();go(document.getElementById('p').value)};let w0=null;try{w0=sessionStorage.getItem('rn')}catch(e){}if(w0)go(w0,true)})()</script></body></html>
`;

const password = (await askPassword()).toLowerCase().replace(/[^a-z0-9]/g, '');
if(!password || !(await opensResearchNotes(password))){
  console.error('Ο κωδικός δεν ανοίγει το research-notes.html. Δεν άλλαξε τίποτα.');
  process.exit(1);
}

const files = readdirSync(SRC, { recursive: true }).filter(f => f.endsWith('.html')).sort();
const locked = await Promise.all(files.map(async f => {
  const s = crypto.getRandomValues(new Uint8Array(16)), v = crypto.getRandomValues(new Uint8Array(12));
  const c = await subtle.encrypt({ name: 'AES-GCM', iv: v }, await key(password, s, 'encrypt'), readFileSync(join(SRC, f)));
  return [f, page({ s: b64(s), v: b64(v), c: b64(c) }, '../'.repeat(f.split(sep).length - 1))];
}));
for(const [f, html] of locked){
  const out = join(ROOT, f);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  console.log('Κλειδώθηκε: ' + relative(ROOT, out));
}
