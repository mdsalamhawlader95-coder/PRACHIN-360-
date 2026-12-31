import { seedDivisionalCardPool } from '../src/lib/gradeCardPool.ts';
import { pool } from '../src/db/index.ts';

async function main() {
  const result = await seedDivisionalCardPool('root_owner');
  console.log(
    JSON.stringify(
      {
        ok: true,
        seededCount: result.seededCount,
        totalDivisionalCards: result.divisionalCards.length,
        cards: result.divisionalCards.map((c) => ({
          slot: c.slotIndex,
          displayCard4x4: c.displayCard4x4,
          grade: c.grade,
          status: c.status,
          assignedUid: c.assignedUid,
          minRequiredPoints: c.minRequiredPoints,
        })),
      },
      null,
      2,
    ),
  );
  await pool.end();
}

main().catch(async (err) => {
  console.error('Seed divisional cards error:', err);
  await pool.end();
  process.exit(1);
});
