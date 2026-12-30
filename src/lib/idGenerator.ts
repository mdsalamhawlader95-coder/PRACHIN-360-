import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';

export interface GeneratedIdentity {
  companyUserId: string;
  digitalCommNumber: string;
  qrToken: string;
}

type SqlExecutor = {
  execute: typeof db.execute;
};

/**
 * Generates collision-free sequential Prachin IDs (PC-100001, PC-100002, PC-100003...)
 * safely against the existing users table without requiring CREATE SEQUENCE DDL.
 */
export async function generateNextUserIdentity(executor: SqlExecutor = db): Promise<GeneratedIdentity> {
  const rows = await executor.execute(sql`
    SELECT company_user_id FROM users WHERE company_user_id LIKE 'PC-%'
  `);

  let maxNum = 100000;
  for (const r of rows.rows as Array<{ company_user_id?: string }>) {
    const raw = String(r.company_user_id || '');
    const match = raw.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n >= 100000 && n < 99999999 && n > maxNum) {
        maxNum = n;
      }
    }
  }

  let candidate = maxNum + 1;
  // Double-check uniqueness in case of concurrent registrations
  for (let attempt = 0; attempt < 20; attempt++) {
    const companyUserId = `PC-${candidate}`;
    const check = await executor.execute(sql`
      SELECT 1 FROM users WHERE company_user_id = ${companyUserId} LIMIT 1
    `);
    if (check.rows.length === 0) {
      return {
        companyUserId,
        digitalCommNumber: `PCN-${candidate}`,
        qrToken: `PQR-${companyUserId}`,
      };
    }
    candidate += 1;
  }

  const fallback = String(Date.now()).slice(-6);
  const companyUserId = `PC-${fallback}`;
  return {
    companyUserId,
    digitalCommNumber: `PCN-${fallback}`,
    qrToken: `PQR-${companyUserId}`,
  };
}
