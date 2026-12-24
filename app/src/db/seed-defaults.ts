import type { Pool } from "pg";
import { CONTACT_FIELDS_KEY, defaultContactFields, defaultTypes } from "@/lib/work/defaults";

/** Idempotent: gives a company the default ticket types and settings if it lacks them. */
export async function seedDefaults(pool: Pool, companyId: string) {
  for (const t of defaultTypes) {
    await pool.query(
      `INSERT INTO work_item_type (company_id, key, name_ar, name_en, stages, fields, rules, position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (company_id, key) DO NOTHING`,
      [companyId, t.key, t.nameAr, t.nameEn, JSON.stringify(t.stages), JSON.stringify(t.fields), JSON.stringify(t.rules), t.position],
    );
  }
  await pool.query(
    `INSERT INTO setting (company_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (company_id, key) DO NOTHING`,
    [companyId, CONTACT_FIELDS_KEY, JSON.stringify(defaultContactFields)],
  );
}

/** Runs seedDefaults for every company (used after migrations). */
export async function seedAllCompanies(pool: Pool) {
  const { rows } = await pool.query<{ id: string }>(`SELECT id FROM company`);
  for (const r of rows) await seedDefaults(pool, r.id);
}
