/**
 * Plugin: Arquivo de leads
 *
 * Regra combinada com o Hariton (16/12/2026):
 * - Todo lead fica 30 dias no HUB (contados da entrada).
 * - No dia 30 a Sofia pergunta ao Hariton (WhatsApp + tela Arquivo no HUB)
 *   quais leads continuam até 60 dias. Os outros vão para o Arquivo.
 * - Se ele não decidir em 7 dias, os não marcados vão para o Arquivo.
 * - Quem foi marcado para ficar vai para o Arquivo aos 60 dias.
 * - Clientes (ver persona.ehCliente) não entram na regra automática.
 *
 * Arquivar NÃO apaga nada: o lead sai do HUB, a Sofia para de falar com ele,
 * e tudo (dados + conversa) fica guardado e pode ser baixado em planilha ou restaurado.
 * Não exige mudança de banco: usa tags.
 */

const { ehCliente } = require('../persona');

const DIA = 86400000;
const PRAZO_1 = Number(process.env.ARQUIVO_DIAS || 30);
const PRAZO_2 = Number(process.env.ARQUIVO_DIAS_MAX || 60);
const PRAZO_DECISAO = Number(process.env.ARQUIVO_DIAS_DECISAO || 7);

const T_ARQ = 'arquivado:';
const T_MANTER = 'manter_ate_60';
const T_REVISAO = 'revisao30:';
const T_OPTOUT_ANTES = 'arq_optout_antes';
const T_PAUSA_ANTES = 'arq_pausa_antes';

const tagsDe = (lead) => { try { const t = JSON.parse(lead.tags || '[]'); return Array.isArray(t) ? t : []; } catch { return []; } };
const tagValor = (tags, prefixo) => { const t = tags.find(x => typeof x === 'string' && x.startsWith(prefixo)); return t ? t.slice(prefixo.length) : null; };
const ehArquivado = (lead) => tagsDe(lead).some(t => typeof t === 'string' && t.startsWith(T_ARQ));
const diasNoHub = (lead) => Math.floor((Date.now() - new Date(lead.createdAt).getTime()) / DIA);

// Filtro Prisma para "não arquivado" (tags é JSON em texto)
const ONDE_ATIVO = { NOT: { tags: { contains: `"${T_ARQ}` } } };
const ONDE_ARQUIVADO = { tags: { contains: `"${T_ARQ}` } };

async function arquivarLead(db, lead, motivo = 'manual') {
  if (ehArquivado(lead)) return false;
  const tags = tagsDe(lead).filter(t => !(typeof t === 'string' && t.startsWith(T_REVISAO)));
  tags.push(`${T_ARQ}${new Date().toISOString().slice(0, 10)}`, `arquivo_motivo:${motivo}`);
  if (lead.cessarContato) tags.push(T_OPTOUT_ANTES);
  if (lead.pausarIA) tags.push(T_PAUSA_ANTES);
  await db.lead.update({ where: { id: lead.id }, data: { tags: JSON.stringify(tags), cessarContato: true, pausarIA: true } });
  return true;
}

async function restaurarLead(db, lead) {
  const tags = tagsDe(lead);
  const optoutAntes = tags.includes(T_OPTOUT_ANTES);
  const pausaAntes = tags.includes(T_PAUSA_ANTES);
  const limpas = tags.filter(t => typeof t === 'string' && !t.startsWith(T_ARQ) && !t.startsWith('arquivo_motivo:')
    && t !== T_OPTOUT_ANTES && t !== T_PAUSA_ANTES && !t.startsWith(T_REVISAO));
  await db.lead.update({ where: { id: lead.id }, data: {
    tags: JSON.stringify(limpas), cessarContato: optoutAntes, pausarIA: pausaAntes,
    createdAt: new Date() // volta com um novo prazo de 30 dias
  } });
}

// Leads que completaram 30 dias e esperam a decisão do Hariton
async function pendentesDecisao(db) {
  const limite = new Date(Date.now() - PRAZO_1 * DIA);
  const leads = await db.lead.findMany({ where: { ...ONDE_ATIVO, createdAt: { lte: limite } }, include: { mensagens: { select: { role: true, timestamp: true } } } });
  return leads.filter(l => !ehCliente(l) && !tagsDe(l).includes(T_MANTER));
}

// Hariton decide: os ids em `manter` ficam até 60 dias; os outros pendentes vão para o Arquivo
async function decidir(db, manter = []) {
  const pend = await pendentesDecisao(db);
  let mantidos = 0, arquivados = 0;
  for (const l of pend) {
    if (manter.includes(l.id)) {
      const tags = tagsDe(l).filter(t => !(typeof t === 'string' && t.startsWith(T_REVISAO)));
      tags.push(T_MANTER);
      await db.lead.update({ where: { id: l.id }, data: { tags: JSON.stringify(tags) } });
      mantidos++;
    } else if (await arquivarLead(db, l, '30_dias')) arquivados++;
  }
  return { mantidos, arquivados };
}

// Rotina diária: marca e avisa os que fizeram 30 dias, arquiva sem decisão após 7 dias e os de 60 dias
async function rotinaArquivo(db, { avisar } = {}) {
  const hoje = new Date().toISOString().slice(0, 10);
  const pend = await pendentesDecisao(db);
  const novos = [];
  let arquivadosSemDecisao = 0;
  for (const l of pend) {
    const tags = tagsDe(l);
    const desde = tagValor(tags, T_REVISAO);
    if (!desde) {
      tags.push(`${T_REVISAO}${hoje}`);
      await db.lead.update({ where: { id: l.id }, data: { tags: JSON.stringify(tags) } });
      novos.push(l);
    } else if ((Date.now() - new Date(desde).getTime()) / DIA >= PRAZO_DECISAO) {
      if (await arquivarLead(db, l, 'sem_decisao')) arquivadosSemDecisao++;
    }
  }
  const limite60 = new Date(Date.now() - PRAZO_2 * DIA);
  const de60 = await db.lead.findMany({ where: { ...ONDE_ATIVO, createdAt: { lte: limite60 }, tags: { contains: T_MANTER } } });
  let arquivados60 = 0;
  for (const l of de60) if (!ehCliente(l) && await arquivarLead(db, l, '60_dias')) arquivados60++;

  if (novos.length && avisar) {
    const nomes = novos.slice(0, 15).map(l => `• ${l.nome}${l.profissao ? ` (${l.profissao})` : ''}`).join('\n');
    const resto = novos.length > 15 ? `\n…e mais ${novos.length - 15}.` : '';
    await avisar(`📁 *${novos.length} lead(s) completaram ${PRAZO_1} dias no HUB.*\n\n${nomes}${resto}\n\nNo HUB, em *Arquivo*, marque quais continuam até ${PRAZO_2} dias. Os que não forem marcados em ${PRAZO_DECISAO} dias vão para o Arquivo (nada é apagado).`);
  }
  return { avisados: novos.length, arquivadosSemDecisao, arquivados60 };
}

// ── Exportação (planilha CSV que abre no Excel) ──────────────────────────────
const csvCampo = (v) => {
  const s = v == null ? '' : String(v);
  const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // evita fórmula no Excel
  return `"${seguro.replace(/"/g, '""')}"`;
};

function leadsParaCSV(leads) {
  const cab = ['Nome', 'WhatsApp', 'Email', 'Profissão', 'Nicho', 'Cidade', 'Estado', 'Estágio', 'Cliente', 'Situação',
    'Arquivado em', 'Entrou em', 'Última interação', 'Mensagens da Sofia', 'Respostas do lead', 'Reuniões', 'Tags', 'Conversa completa'];
  const linhas = leads.map(l => {
    const tags = tagsDe(l);
    const msgs = (l.mensagens || []).slice().sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    const conversa = msgs.map(m => `[${new Date(m.timestamp).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}] ${m.role === 'user' ? l.nome : 'Sofia'}: ${m.content}`).join('\n');
    return [l.nome, l.whatsapp, l.email, l.profissao, l.nicho, l.cidade, l.estado, l.estagio, ehCliente(l) ? 'sim' : 'não',
      ehArquivado(l) ? 'Arquivo' : 'HUB', tagValor(tags, T_ARQ) || '', l.createdAt ? new Date(l.createdAt).toISOString().slice(0, 10) : '',
      l.ultimaInteracao ? new Date(l.ultimaInteracao).toISOString().slice(0, 10) : '',
      msgs.filter(m => m.role !== 'user').length, msgs.filter(m => m.role === 'user').length, (l.reunioes || []).length,
      tags.join(' | '), conversa].map(csvCampo).join(';');
  });
  return '﻿' + [cab.map(csvCampo).join(';'), ...linhas].join('\r\n');
}

module.exports = {
  ehArquivado, diasNoHub, tagsDe, ONDE_ATIVO, ONDE_ARQUIVADO, T_MANTER, T_REVISAO,
  arquivarLead, restaurarLead, pendentesDecisao, decidir, rotinaArquivo, leadsParaCSV,
  PRAZO_1, PRAZO_2, PRAZO_DECISAO
};
