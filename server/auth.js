/**
 * Senha do HUB.
 * - POST /api/auth/login { senha } → { token, expiraEm } (30 dias)
 * - Toda rota /api/* exige "Authorization: Bearer <token>", exceto as rotas
 *   que já têm proteção própria (webhook do Z-API, crons, plug, importação).
 * - A senha vem da variável de ambiente HUB_SENHA. Trocar a senha derruba
 *   todos os acessos já abertos.
 * - Se HUB_SENHA não estiver definida, o HUB fica aberto (como antes) e o
 *   /health avisa "hubSenha": false.
 */
const crypto = require('crypto');

const VALIDADE_MS = 30 * 24 * 60 * 60 * 1000;

function chave() {
  return crypto.createHash('sha256').update('sofia-hub:' + (process.env.HUB_SENHA || '')).digest();
}
function assinar(payload) {
  return crypto.createHmac('sha256', chave()).update(payload).digest('base64url');
}
function iguais(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function gerarToken() {
  const exp = Date.now() + VALIDADE_MS;
  const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url');
  return { token: `${payload}.${assinar(payload)}`, expiraEm: new Date(exp).toISOString() };
}

function tokenValido(token) {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!iguais(sig, assinar(payload))) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}

const senhaAtiva = () => Boolean(process.env.HUB_SENHA);

// Rotas que NÃO usam a senha do HUB (já têm proteção própria ou são públicas).
const LIVRES = [
  /^\/auth\/login$/,
  /^\/webhook\/whatsapp$/,       // Z-API
  /^\/cron\//,                   // crons (x-cron-secret / Vercel)
  /^\/plug(\/|$)/,               // conexão externa (x-plug-key)
  /^\/leads\/import$/,           // ferramenta de importação (x-cron-secret)
  /^\/leads\/liberar$/,          // idem
  /^\/agenda\/diagnostico$/,     // secret próprio
  /^\/one-pager$/                // material público
];

function exigirSenha(req, res, next) {
  if (req.method === 'OPTIONS') return next();
  if (!senhaAtiva()) return next();
  if (LIVRES.some(r => r.test(req.path))) return next();
  // A ferramenta /importar usa a chave do cron
  const cron = process.env.CRON_SECRET;
  if (cron && req.headers['x-cron-secret'] && iguais(req.headers['x-cron-secret'], cron)) return next();
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (tokenValido(token)) return next();
  return res.status(401).json({ error: 'senha_necessaria' });
}

async function login(req, res) {
  if (!senhaAtiva()) return res.json({ ...gerarToken(), aviso: 'HUB_SENHA não definida: HUB aberto' });
  // Ignora espaços ou quebra de linha sobrando no começo/fim (comum ao colar a senha).
  const limpa = v => String(v || '').normalize('NFC').trim();
  const senha = limpa(req.body?.senha);
  if (senha && iguais(senha, limpa(process.env.HUB_SENHA))) return res.json(gerarToken());
  await new Promise(r => setTimeout(r, 1200)); // freia tentativas
  return res.status(401).json({ error: 'senha_incorreta' });
}

module.exports = { exigirSenha, login, senhaAtiva };
