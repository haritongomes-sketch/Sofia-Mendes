/**
 * Plugin: BI da Sofia
 * Números do mês, histórico mensal e personas que se formam a partir dos leads reais.
 * As personas NÃO são uma lista pronta: a IA agrupa as profissões que aparecem nos
 * leads (e, quando a profissão está vazia, o que o lead contou na conversa).
 * Conta leads do HUB e do Arquivo.
 */

const Anthropic = require('@anthropic-ai/sdk');
const { ehCliente } = require('../persona');
const { ehArquivado } = require('./arquivo');

const mesDe = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
const norm = (s) => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const ehConvertido = (l) => ehCliente(l);
const respondeu = (l) => (l.mensagens || []).some(m => m.role === 'user');

let cachePersonas = { chave: '', mapa: null, em: 0 };

// Agrupa descrições em personas com a IA. Entrada: [{chave, texto}] → { chave: persona }
async function agruparPersonas(itens) {
  if (!itens.length) return {};
  const chave = itens.map(i => i.chave).sort().join('|');
  if (cachePersonas.chave === chave && Date.now() - cachePersonas.em < 6 * 3600000) return cachePersonas.mapa;
  let mapa = {};
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const client = new Anthropic();
      const lista = itens.slice(0, 300).map((i, n) => `${n + 1}. ${i.texto.slice(0, 160)}`).join('\n');
      const res = await client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 4000,
        system: 'Você agrupa leads de um consultor patrimonial em personas profissionais, a partir do que cada linha diz (profissão ou trecho da conversa). Crie os grupos a partir dos dados, sem lista pronta: nomes curtos em português, no plural, como "Médicos cirurgiões" ou "Empresários do varejo". Junte variações da mesma profissão. Use "Não identificado" quando a linha não disser a profissão. Responda só com JSON: {"1":"Persona", "2":"Persona", ...}.',
        messages: [{ role: 'user', content: lista }]
      });
      const txt = res.content[0].text;
      const json = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
      itens.slice(0, 300).forEach((i, n) => { if (json[String(n + 1)]) mapa[i.chave] = String(json[String(n + 1)]).slice(0, 60); });
    } catch (err) {
      console.error('[BI] agrupamento de personas falhou:', err.message);
      mapa = {};
    }
  }
  cachePersonas = { chave, mapa, em: Date.now() };
  return mapa;
}

async function calcularBI(db, { meses = 6 } = {}) {
  const leads = await db.lead.findMany({ include: { mensagens: { select: { role: true, content: true, timestamp: true } }, reunioes: { select: { data: true, status: true } } } });
  const agora = new Date();
  const mesAtual = mesDe(agora);

  // Histórico mensal
  const mesesLista = [];
  for (let i = meses - 1; i >= 0; i--) { const d = new Date(agora.getFullYear(), agora.getMonth() - i, 15); mesesLista.push(mesDe(d)); }
  const porMes = Object.fromEntries(mesesLista.map(m => [m, { mes: m, leads: 0, interacoes: 0, respostas: 0, reunioes: 0, conversoes: 0 }]));
  for (const l of leads) {
    const mEntrada = mesDe(l.createdAt);
    if (porMes[mEntrada]) { porMes[mEntrada].leads++; if (ehConvertido(l)) porMes[mEntrada].conversoes++; }
    for (const m of l.mensagens) { const mm = mesDe(m.timestamp); if (porMes[mm]) { porMes[mm].interacoes++; if (m.role === 'user') porMes[mm].respostas++; } }
    for (const r of l.reunioes) { const mr = mesDe(r.data); if (porMes[mr]) porMes[mr].reunioes++; }
  }

  // Personas emergentes
  const itens = []; const chaveDoLead = {};
  for (const l of leads) {
    let texto = l.profissao && l.profissao.trim();
    if (!texto) {
      const falas = l.mensagens.filter(m => m.role === 'user').slice(0, 4).map(m => m.content).join(' / ');
      texto = falas ? `(sem profissão cadastrada) o lead disse: ${falas}` : '';
    }
    if (!texto) { chaveDoLead[l.id] = '__vazio'; continue; }
    const k = l.profissao ? 'p:' + norm(l.profissao) : 'l:' + l.id;
    chaveDoLead[l.id] = k;
    if (!itens.some(i => i.chave === k)) itens.push({ chave: k, texto });
  }
  const mapa = await agruparPersonas(itens);
  const personas = {};
  for (const l of leads) {
    const k = chaveDoLead[l.id];
    const nome = k === '__vazio' ? 'Não identificado' : (mapa[k] || (l.profissao ? l.profissao.trim() : 'Não identificado'));
    const p = personas[nome] || (personas[nome] = { persona: nome, leads: 0, responderam: 0, interacoes: 0, respostas: 0, reunioes: 0, conversoes: 0, noHub: 0 });
    p.leads++;
    if (respondeu(l)) p.responderam++;
    p.interacoes += l.mensagens.length;
    p.respostas += l.mensagens.filter(m => m.role === 'user').length;
    p.reunioes += l.reunioes.length;
    if (ehConvertido(l)) p.conversoes++;
    if (!ehArquivado(l)) p.noHub++;
  }
  const listaPersonas = Object.values(personas).map(p => ({
    ...p,
    taxaResposta: p.leads ? Math.round(p.responderam / p.leads * 100) : 0,
    respostasPorLead: p.leads ? +(p.respostas / p.leads).toFixed(1) : 0,
    taxaConversao: p.leads ? Math.round(p.conversoes / p.leads * 100) : 0
  })).sort((a, b) => b.respostas - a.respostas);
  // "Quem mais conversa com a Sofia": mais respostas por lead, com pelo menos 3 leads
  const destaque = listaPersonas.filter(p => p.persona !== 'Não identificado' && p.leads >= 3)
    .sort((a, b) => b.respostasPorLead - a.respostasPorLead)[0] || null;

  const doMes = porMes[mesAtual] || { leads: 0, interacoes: 0, respostas: 0, reunioes: 0, conversoes: 0 };
  return {
    geradoEm: agora.toISOString(),
    mesAtual,
    resumo: {
      leadsDoMes: doMes.leads, interacoesDoMes: doMes.interacoes, respostasDoMes: doMes.respostas,
      reunioesDoMes: doMes.reunioes, conversoesDoMes: doMes.conversoes,
      totalLeads: leads.length, noHub: leads.filter(l => !ehArquivado(l)).length,
      noArquivo: leads.filter(ehArquivado).length, totalConversoes: leads.filter(ehConvertido).length
    },
    porMes: mesesLista.map(m => porMes[m]),
    personas: listaPersonas,
    personaDestaque: destaque ? destaque.persona : null,
    personasPorIA: Boolean(Object.keys(mapa).length)
  };
}

module.exports = { calcularBI };
