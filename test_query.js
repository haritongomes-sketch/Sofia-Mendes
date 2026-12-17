require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

(async () => {
  try {
    console.log('Testing Neon connection...');
    const count = await prisma.lead.count();
    console.log(`✓ Total leads: ${count}`);

    console.log('Fetching with includes...');
    const leads = await prisma.lead.findMany({
      include: {
        mensagens: { orderBy: { timestamp: 'asc' } },
        reunioes:  { orderBy: { data: 'desc' } }
      },
      orderBy: [{ score: 'desc' }, { createdAt: 'desc' }],
      take: 3
    });
    console.log(`✓ Retrieved ${leads.length} leads with includes`);
    leads.forEach(l => console.log(`  - ${l.nome} (${l.mensagens.length} msgs, ${l.reunioes.length} reunioes)`));
  } catch (err) {
    console.error('✗ ERROR:', err.message);
    console.error(err.stack);
  } finally {
    await prisma.$disconnect();
  }
})();
