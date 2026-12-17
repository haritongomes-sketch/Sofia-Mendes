// Atualiza ZAPI_TOKEN no Vercel production
const { execSync, spawn } = require('child_process');

const NEW_TOKEN = process.argv[2];
if (!NEW_TOKEN) { console.error('Use: node set_token.js <TOKEN>'); process.exit(1); }

try { execSync('vercel env rm ZAPI_TOKEN production --yes', { stdio: 'inherit' }); }
catch (e) { console.log('(remoção: ok se nao existia)'); }

const proc = spawn('vercel', ['env', 'add', 'ZAPI_TOKEN', 'production'], { stdio: ['pipe', 'inherit', 'inherit'], shell: true });
proc.stdin.write(NEW_TOKEN + '\n');
proc.stdin.end();
proc.on('exit', (code) => process.exit(code));
