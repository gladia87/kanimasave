/**
 * Completa una base de DESARROLLO ya sembrada con datos demo de cuidados, comedor e inventario,
 * sin borrar nada (se salta los centros que ya tienen inventario). Nunca en producción.
 *   pnpm --filter api exec tsx prisma/seed-care-demo.ts
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { seedCareDemo } from './demo-care.js';

if (process.env['NODE_ENV'] === 'production') {
  console.error('Los datos demo no se cargan en producción.');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL']! }),
});
try {
  for (const c of await prisma.center.findMany()) {
    const done = await seedCareDemo(prisma, c.id);
    console.log(
      `${done ? '✔' : '·'} ${c.name}${done ? '' : ' (ya tenía inventario o pocos perros: sin cambios)'}`,
    );
  }
} finally {
  await prisma.$disconnect();
}
