/**
 * Plugin: Notificação Hariton
 * Hariton recebe alerta no WhatsApp quando:
 * - Sofia confirma uma reunião
 * - Lead muda para estágio "proposta"
 * - Lead quente (score > 80) não atendido há 2h+
 */

const Anthropic = require('@anthropic-ai/sdk');
const { sendWhatsApp } = require('../zapi');
const { textoUltimaConversa, ehCliente } = require('../persona');

// Resumo curto da conversa para o Hariton (perfil, onde investe, dores, objeções, próximos passos).
async function gerarResumoParaHariton(lead) {
  const conversa = textoUltimaConversa(lead.mensagens || [], 30);
  if (!conversa || !process.env.ANTHROPIC_API_KEY) return '';
  try {
    const client = new Anthropic();
    const res = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      system: 'Você resume conversas de WhatsApp para um consultor patrimonial. Use só o que está na conversa, sem inventar. Até 5 linhas curtas, em tópicos com "• ": perfil e momento, onde investe hoje (se disse), o que mais chamou a atenção, objeções, próximos passos combinados. Omita o tópico que não apareceu. Português, sem travessão.',
      messages: [{ role: 'user', content: `Lead: ${lead.nome}\n\n${conversa}` }]
    });
    return res.content[0].text.trim();
  } catch (err) {
    console.error('[Notificação] resumo falhou:', err.message);
    return '';
  }
}

const NICHOS_LABEL = {
  medico_cirurgiao: '🏥 Médico Cirurgião',
  advogado_tributarista: '⚖️ Adv. Tributarista',
  ceo_empresario: '💼 CEO/Empresário',
  dentista_especialista: '🦷 Dentista Especialista',
  engenheiro_executivo: '⚙️ Eng. Executivo'
};

async function notificarReuniaoConfirmada(lead, reuniao) {
  const haritonWA = process.env.HARITON_WHATSAPP;
  if (!haritonWA) return;

  const dataFormatada = new Date(reuniao.data).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
  });

  const resumo = await gerarResumoParaHariton(lead);
  const msg = [
    `🎉 *REUNIÃO CONFIRMADA!*`,
    ``,
    `*Lead:* ${lead.nome}`,
    `*Profissão:* ${lead.profissao}`,
    `*Nicho:* ${NICHOS_LABEL[lead.nicho] || lead.nicho}`,
    `*Patrimônio:* ${lead.patrimonio}`,
    `*Cidade:* ${lead.cidade}`,
    ``,
    `📅 *Data:* ${dataFormatada}`,
    `📱 *WhatsApp:* ${lead.whatsapp}`,
    `📧 *E-mail:* ${lead.email || 'a coletar'}`,
    ehCliente(lead) ? `⭐ *Já é cliente*` : null,
    resumo ? `\n*Resumo da conversa:*\n${resumo}` : null,
  ].filter(v => v !== null).join('\n');

  try {
    await sendWhatsApp(haritonWA, msg);
    console.log(`[Notificação] Hariton notificado sobre reunião com ${lead.nome}`);
  } catch (err) {
    console.error('[Notificação] Erro:', err.message);
  }
}

async function notificarLeadHot(lead) {
  const haritonWA = process.env.HARITON_WHATSAPP;
  if (!haritonWA) return;

  const msg = [
    `🔥 *Lead HOT detectado!*`,
    ``,
    `*${lead.nome}* (${NICHOS_LABEL[lead.nicho] || lead.nicho})`,
    `${lead.profissao} · ${lead.cidade}`,
    `Patrimônio: ${lead.patrimonio}`,
    `Score: ${lead.score}/100`,
    ``,
    `Sofia está cuidando — mas este lead merece atenção especial!`
  ].join('\n');

  try {
    await sendWhatsApp(haritonWA, msg);
  } catch {}
}

async function verificarLeadsHot(prisma) {
  if (!process.env.HARITON_WHATSAPP) return;

  const ha2h = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const leads = await prisma.lead.findMany({
    where: { score: { gte: 80 }, estagio: { in: ['qualificacao', 'reuniao'] } },
    include: { mensagens: { orderBy: { timestamp: 'desc' }, take: 1 } }
  });

  for (const lead of leads) {
    const ultimaMsg = lead.mensagens[0];
    if (ultimaMsg && ultimaMsg.role === 'user' && new Date(ultimaMsg.timestamp) < ha2h) {
      await notificarLeadHot(lead);
    }
  }
}

// Cliente pediu o Hariton (ou perguntou se fala com IA): Sofia pausa e avisa.
async function notificarChamarHariton(lead) {
  const haritonWA = process.env.HARITON_WHATSAPP;
  if (!haritonWA) return;
  const resumo = await gerarResumoParaHariton(lead);
  const msg = [
    `🙋 *${lead.nome} quer falar com você*`,
    `📱 ${lead.whatsapp}${ehCliente(lead) ? ' · ⭐ já é cliente' : ''}`,
    ``,
    `A Sofia avisou que você assume e ficou pausada nesse contato. Reative pelo HUB quando quiser.`,
    resumo ? `\n*Resumo da conversa:*\n${resumo}` : null,
  ].filter(v => v !== null).join('\n');
  try { await sendWhatsApp(haritonWA, msg); } catch (err) { console.error('[Notificação] Erro:', err.message); }
}

module.exports = { notificarReuniaoConfirmada, notificarChamarHariton, gerarResumoParaHariton, verificarLeadsHot };
