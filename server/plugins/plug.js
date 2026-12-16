/**
 * Plug da Sofia — conexão com outros CRMs e sistemas (HubSpot, RD, Pipedrive,
 * Make, Zapier, n8n, planilhas…).
 *
 * ENTRADA (o outro sistema chama a Sofia) — header obrigatório: x-plug-key: <PLUG_KEY>
 *   POST /api/plug/leads                       cria ou atualiza um contato
 *   GET  /api/plug/leads/:whatsapp             status do contato + última conversa
 *   POST /api/plug/leads/:whatsapp/pausar      { "pausar": true|false }
 *   GET  /api/plug/reunioes                    próximas reuniões agendadas
 *
 * SAÍDA (a Sofia avisa o outro sistema) — se PLUG_WEBHOOK_URL estiver definida
 * (uma ou mais URLs separadas por vírgula), a Sofia envia POST JSON nos eventos:
 *   lead_respondeu, reuniao_confirmada, chamar_hariton, opt_out
 * Cada envio leva o header x-sofia-assinatura = HMAC-SHA256 do corpo com PLUG_SECRET,
 * para o outro sistema conferir que veio mesmo da Sofia.
 */
const crypto = require('crypto');
const express = require('express');
const { ehCliente, textoUltimaConversa, TAGS_CLIENTE } = require('../persona');

function parseTags(j) { try { return JSON.parse(j || '[]'); } catch { return []; } }
function normalizarWhatsapp(v) {
  let d = String(v == null ? '' : v).replace(/\D/g, '');
  if (d && d.length <= 11 && !d.startsWith('55')) d = '55' + d;
  return d;
}
const sufixo = (w) => String(w || '').replace(/\D/g, '').slice(-8);

function resumoLead(lead) {
  return {
    id: lead.id,
    nome: lead.nome,
    whatsapp: lead.whatsapp,
    email: lead.email || null,
    estagio: lead.estagio,
    estagioConversa: lead.estagioConv,
    score: lead.score,
    cliente: ehCliente(lead),
    sofiaPausada: Boolean(lead.pausarIA),
    optOut: Boolean(lead.cessarContato),
    ultimaInteracao: lead.ultimaInteracao || null,
  };
}

// ─── Saída: eventos para outros sistemas ─────────────────────────────────────
async function dispararPlug(evento, lead, extra = {}) {
  const urls = (process.env.PLUG_WEBHOOK_URL || '').split(',').map(u => u.trim()).filter(Boolean);
  if (!urls.length || !lead) return;
  const corpo = JSON.stringify({ evento, em: new Date().toISOString(), contato: resumoLead(lead), ...extra });
  const assinatura = crypto.createHmac('sha256', process.env.PLUG_SECRET || '').update(corpo).digest('hex');
  await Promise.all(urls.map(url =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sofia-assinatura': assinatura, 'x-sofia-evento': evento },
      body: corpo,
      signal: AbortSignal.timeout(4000)
    }).catch(err => console.error(`[Plug] falha ao avisar ${evento}:`, err.message))
  ));
}

// ─── Entrada: rotas para outros sistemas ─────────────────────────────────────
function criarRotasPlug(getPrisma) {
  const r = express.Router();

  r.use((req, res, next) => {
    const key = process.env.PLUG_KEY;
    if (!key) return res.status(503).json({ error: 'plug_desligado', dica: 'defina PLUG_KEY na Vercel' });
    const enviada = String(req.headers['x-plug-key'] || '');
    const ok = enviada.length === key.length && crypto.timingSafeEqual(Buffer.from(enviada), Buffer.from(key));
    if (!ok) return res.status(401).json({ error: 'chave_invalida' });
    next();
  });

  async function acharPorWhatsapp(db, whatsapp, include) {
    const suf = sufixo(whatsapp);
    if (suf.length < 8) return null;
    let candidatos = await db.lead.findMany({ where: { whatsapp: { endsWith: suf } }, include });
    let achado = candidatos.find(l => sufixo(l.whatsapp) === suf);
    if (!achado) { // número gravado com pontuação: compara só os dígitos
      const todos = await db.lead.findMany({ select: { id: true, whatsapp: true } });
      const id = todos.find(l => sufixo(l.whatsapp) === suf)?.id;
      if (id) achado = await db.lead.findUnique({ where: { id }, include });
    }
    return achado || null;
  }

  // Cria ou atualiza. Contato novo que não é cliente entra na FILA: a Sofia
  // começa a conversa pela liberação diária (respeita o limite de leads/dia).
  // Cliente ("cliente": true) não recebe prospecção.
  r.post('/leads', async (req, res) => {
    const b = req.body || {};
    const whatsapp = normalizarWhatsapp(b.whatsapp || b.telefone || b.phone);
    if (!whatsapp || !b.nome) return res.status(400).json({ error: 'nome e whatsapp são obrigatórios' });
    const db = getPrisma();
    try {
      const existente = await acharPorWhatsapp(db, whatsapp);
      const campos = {};
      for (const k of ['email', 'profissao', 'cidade', 'estado', 'patrimonio', 'nicho', 'regiao']) {
        if (b[k]) campos[k] = String(b[k]).slice(0, 200);
      }
      const origem = String(b.origem || 'Plug').slice(0, 60);
      let tags = parseTags(existente?.tags);
      if (Array.isArray(b.tags)) tags = [...new Set([...tags, ...b.tags.map(t => String(t).slice(0, 60))])];
      if (b.cliente === true && !tags.includes('cliente')) tags.push('cliente');
      if (b.cliente === false) tags = tags.filter(t => !TAGS_CLIENTE.includes(t));
      tags.push(`plug:${origem}`); tags = [...new Set(tags)];

      let lead;
      if (existente) {
        const data = { ...campos, tags: JSON.stringify(tags) };
        if (b.cliente === true) data.estagio = 'conversao';
        lead = await db.lead.update({ where: { id: existente.id }, data });
        return res.json({ ok: true, criado: false, contato: resumoLead(lead) });
      }
      lead = await db.lead.create({
        data: {
          nome: String(b.nome).slice(0, 120), whatsapp, origem,
          nicho: campos.nicho || 'medico_cirurgiao', regiao: campos.regiao || 'sudeste',
          ...campos,
          estagio: b.cliente === true ? 'conversao' : 'fila',
          tags: JSON.stringify(b.cliente === true ? tags : [...tags, `importado:${new Date().toISOString()}`])
        }
      });
      res.json({ ok: true, criado: true, contato: resumoLead(lead) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  r.get('/leads/:whatsapp', async (req, res) => {
    const db = getPrisma();
    const lead = await acharPorWhatsapp(db, req.params.whatsapp, {
      mensagens: { orderBy: { timestamp: 'desc' }, take: 8 },
      reunioes: { where: { status: 'agendada' }, orderBy: { data: 'asc' } }
    });
    if (!lead) return res.status(404).json({ error: 'nao_encontrado' });
    res.json({
      ...resumoLead(lead),
      proximaReuniao: lead.reunioes[0]?.data || null,
      ultimaConversa: textoUltimaConversa(lead.mensagens)
    });
  });

  r.post('/leads/:whatsapp/pausar', async (req, res) => {
    const db = getPrisma();
    const lead = await acharPorWhatsapp(db, req.params.whatsapp);
    if (!lead) return res.status(404).json({ error: 'nao_encontrado' });
    const atualizado = await db.lead.update({ where: { id: lead.id }, data: { pausarIA: req.body?.pausar !== false } });
    res.json({ ok: true, contato: resumoLead(atualizado) });
  });

  r.get('/reunioes', async (req, res) => {
    const db = getPrisma();
    const reunioes = await db.reuniao.findMany({
      where: { status: 'agendada', data: { gte: new Date() } },
      include: { lead: true }, orderBy: { data: 'asc' }, take: 50
    });
    res.json(reunioes.map(x => ({ data: x.data, canal: x.canal, contato: resumoLead(x.lead) })));
  });

  return r;
}

module.exports = { criarRotasPlug, dispararPlug, resumoLead };
