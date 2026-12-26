import type { Pool } from "pg";
import { CONTACT_FIELDS_KEY, defaultContactFields, defaultTypes, ghlContactFields, ghlTypes, type FieldDef } from "@/lib/work/defaults";

/**
 * Gives a company its starting workflows and customer fields if it lacks them. "generic" (every
 * new company) holds only what suits any business; "ghl" is the GoHighLevel client's set, used
 * by the importer (and tests built on it).
 */
export async function seedDefaults(pool: Pool, companyId: string, profile: "generic" | "ghl" = "generic") {
  const types = profile === "ghl" ? ghlTypes : defaultTypes;
  for (const t of types) {
    await pool.query(
      `INSERT INTO work_item_type (company_id, key, name_ar, name_en, stages, fields, rules, position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (company_id, key) DO NOTHING`,
      [companyId, t.key, t.nameAr, t.nameEn, JSON.stringify(t.stages), JSON.stringify(t.fields), JSON.stringify(t.rules), t.position],
    );
  }
  await mergeContactFields(pool, companyId, profile === "ghl" ? ghlContactFields : defaultContactFields);
}

/** Adds the customer fields a company does not have yet (by key); its own fields stay as they are. */
export async function mergeContactFields(pool: Pool, companyId: string, fields: FieldDef[]) {
  const { rows } = await pool.query<{ value: FieldDef[] }>(`SELECT value FROM setting WHERE company_id = $1 AND key = $2`, [companyId, CONTACT_FIELDS_KEY]);
  const have = rows[0]?.value ?? [];
  const add = fields.filter((f) => !have.some((h) => h.key === f.key));
  if (rows.length && !add.length) return;
  await pool.query(
    `INSERT INTO setting (company_id, key, value) VALUES ($1, $2, $3)
     ON CONFLICT (company_id, key) DO UPDATE SET value = excluded.value`,
    [companyId, CONTACT_FIELDS_KEY, JSON.stringify([...have, ...add])],
  );
}

/**
 * After migrations: seeds only companies that were never seeded (no workflow at all), so a
 * workflow a company deleted never comes back.
 */
export async function seedAllCompanies(pool: Pool) {
  const { rows } = await pool.query<{ id: string }>(`SELECT c.id FROM company c WHERE NOT EXISTS (SELECT 1 FROM work_item_type t WHERE t.company_id = c.id)`);
  for (const r of rows) await seedDefaults(pool, r.id);
}
