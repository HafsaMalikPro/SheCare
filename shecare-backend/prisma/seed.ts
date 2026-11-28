import { PrismaClient } from '@prisma/client';
import { ensureReferenceData } from '../src/modules/reference/reference-data';

/** Reference data only — never fake users or health records (§12.4). */
async function main() {
  const prisma = new PrismaClient();
  try {
    await ensureReferenceData(prisma);
    console.warn('Reference data ensured (consent versions, symptom catalog, content categories).');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
