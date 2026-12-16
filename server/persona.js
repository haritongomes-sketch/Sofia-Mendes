/**
 * Persona compartilhada da Sofia + regras usadas por todos os prompts.
 * Centraliza identidade do Hariton, honestidade sobre ser IA, checagem de
 * cliente e memória da última conversa.
 */

// Como o Hariton é apresentado (o texto adapta conforme nicho e abordagem).
const HARITON = 'Hariton Andrade, consultor patrimonial e de investimentos';

const IDENTIDADE = `O Hariton é consultor patrimonial com mais de 10 anos no mercado financeiro. Conforme a abordagem, o nicho e a resposta do cliente, ele pode ser apresentado como consultor patrimonial, consultor de investimentos ou consultor de planejamento, sempre falando em consultoria patrimonial e investimentos. Nunca cite marca ou nome de empresa (nada de Altum, Alta Vista, Wealth ou outro nome institucional). O atendimento é consultivo e holístico: olha o patrimônio da família como um todo, não produtos isolados. Ele atua com XP e BTG, além de bancos internacionais; cite essas instituições SOMENTE se o cliente perguntar onde o Hariton atua ou onde o dinheiro ficaria, e volte o foco para o atendimento consultivo.`;

const REGRA_IA = `Escreva de forma humana e natural e não se anuncie como IA. Mas, se a pessoa perguntar com sinceridade se está falando com uma pessoa ou com uma IA, responda com honestidade que é a assistente virtual do Hariton e ofereça que ele mesmo continue a conversa. Nunca afirme ser humana.`;

function parseTags(j) { try { return JSON.parse(j || '[]'); } catch { return []; } }

// Já é cliente? Estágio "conversao" no HUB ou tags de cliente/parceiro.
const TAGS_CLIENTE = ['cliente', 'cliente_xp', 'cliente_btg', 'vip', 'parceiro'];
function ehCliente(lead) {
  if (!lead) return false;
  if (['conversao', 'cliente'].includes(lead.estagio)) return true;
  return parseTags(lead.tags).some(t => TAGS_CLIENTE.includes(t));
}

// Texto curto da última conversa (para relembrar contexto e próximos passos).
function textoUltimaConversa(mensagens = [], n = 8) {
  const msgs = [...mensagens]
    .sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0))
    .slice(-n);
  if (!msgs.length) return '';
  return msgs.map(m => `${m.role === 'assistant' ? 'Sofia' : 'Cliente'}: ${String(m.content || '').replace(/\s+/g, ' ').slice(0, 300)}`).join('\n');
}

function instrucaoMemoria(mensagens) {
  const txt = textoUltimaConversa(mensagens);
  if (!txt) return 'Não há conversa anterior registrada. Não invente nenhuma: faça um contato simples.';
  return `ÚLTIMA CONVERSA (use para relembrar com naturalidade o que foi falado e os próximos passos combinados, se houver; não invente nada que não esteja aqui e não copie trechos literalmente):
${txt}`;
}

module.exports = { HARITON, IDENTIDADE, REGRA_IA, ehCliente, textoUltimaConversa, instrucaoMemoria, TAGS_CLIENTE };
