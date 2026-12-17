// Lê DATABASE_URL do .env local, adiciona pgbouncer flags,
// remove e re-adiciona em Vercel production via stdin.
const fs = require('fs');
const { execSync, spawn } = require('child_process');

const envFile = fs.readFileSync('.env', 'utf-8');
const m = envFile.match(/^DATABASE_URL=(.+)$/m);
if (!m) { console.error('DATABASE_URL not found'); process.exit(1); }
let url = m[1].trim().replace(/^["']|["']$/g, '');

if (!/^postgres(ql)?:\/\//.test(url)) {
  console.error('URL não começa com postgresql:// — abortando. Início:', url.slice(0,12));
  process.exit(1);
}

const sep = url.includes('?') ? '&' : '?';
const flags = [];
if (!/pgbouncer=/.test(url))        flags.push('pgbouncer=true');
if (!/connection_limit=/.test(url)) flags.push('connection_limit=1');
if (!/connect_timeout=/.test(url))  flags.push('connect_timeout=15');

const newUrl = flags.length ? url + sep + flags.join('&') : url;
console.log(`URL prefix: ${newUrl.slice(0,18)}…  (${newUrl.length} chars)`);
console.log(`Flags adicionadas: ${flags.join(', ') || '(nenhuma — já tinha)'}`);

// Remove envvar
try {
  execSync('vercel env rm DATABASE_URL production --yes', { stdio: 'inherit' });
} catch (e) { console.log('(remoção: ok se nao existir)'); }

// Adiciona via stdin
const proc = spawn('vercel', ['env', 'add', 'DATABASE_URL', 'production'], { stdio: ['pipe', 'inherit', 'inherit'], shell: true });
proc.stdin.write(newUrl + '\n');
proc.stdin.end();
proc.on('exit', (code) => process.exit(code));
