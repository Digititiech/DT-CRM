import type { Pool } from "pg";
import { CONTACT_FIELDS_KEY, defaultContactFields, defaultTypes } from "@/lib/work/defaults";

/** Idempotent: inserts default types and settings only if they do not exist. */
export async function seedDefaults(pool: Pool) {
  for (const t of defaultTypes) {
    await pool.query(
      `INSERT INTO work_item_type (key, name_ar, name_en, stages, fields, rules, position)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (key) DO NOTHING`,
      [t.key, t.nameAr, t.nameEn, JSON.stringify(t.stages), JSON.stringify(t.fields), JSON.stringify(t.rules), t.position],
    );
  }
  await pool.query(`INSERT INTO setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, [
    CONTACT_FIELDS_KEY,
    JSON.stringify(defaultContactFields),
  ]);
}
