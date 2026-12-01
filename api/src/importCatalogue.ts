import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parse } from 'csv-parse/sync';
import pg from 'pg';

const columns = [
  'ref', 'nom', 'famille', 'role', 'naturel', 'vegan', 'halal', 'casher',
  'dosage_boisson_lactee', 'notes', 'profil_knowde',
] as const;

type CatalogueRow = {
  ref: string;
  nom: string;
  famille: string;
  role: string;
  naturel: boolean | null;
  vegan: boolean | null;
  halal: boolean | null;
  casher: boolean | null;
  dosage_boisson_lactee: number | null;
  notes: string | null;
  profil_knowde: string | null;
};

export function parseCatalogue(csv: string): CatalogueRow[] {
  const rows: string[][] = parse(csv, { bom: true, delimiter: ';', skip_empty_lines: true });
  const header = rows.shift();
  if (!header || header.length !== columns.length ||
      header.some((value, index) => value.trim() !== columns[index]))
    throw new Error('Catalogue : colonnes CSV incorrectes.');
  if (!rows.length) throw new Error('Catalogue : aucune référence à importer.');
  const references = new Set<string>();

  return rows.map((row, index) => {
    const line = index + 2;
    if (row.length !== columns.length) throw new Error(`Catalogue : ligne ${line} incomplète.`);
    const [ref, nom, famille, role, naturel, vegan, halal, casher, dosage, notes, profil] =
      row.map((value) => value.trim());
    if (!ref || !nom || !famille || !role)
      throw new Error(`Catalogue : ligne ${line}, référence, nom, famille et rôle sont requis.`);
    if (references.has(ref)) throw new Error(`Catalogue : référence en double à la ligne ${line}.`);
    references.add(ref);
    function boolean(value: string | undefined): boolean | null {
      if (!value) return null;
      if (value === 'True') return true;
      if (value === 'False') return false;
      throw new Error(`Catalogue : booléen invalide à la ligne ${line}.`);
    }
    let percentage: number | null = null;
    if (dosage) {
      const match = /^(\d+(?:[.,]\d+)?)\s*%$/.exec(dosage);
      if (!match || !Number.isFinite(Number(match[1]!.replace(',', '.'))) ||
          Number(match[1]!.replace(',', '.')) <= 0)
        throw new Error(`Catalogue : dosage invalide à la ligne ${line}.`);
      percentage = Number(match[1]!.replace(',', '.'));
    }
    return {
      ref, nom, famille, role,
      naturel: boolean(naturel), vegan: boolean(vegan), halal: boolean(halal), casher: boolean(casher),
      dosage_boisson_lactee: percentage, notes: notes || null, profil_knowde: profil || null,
    };
  });
}

export async function importCatalogue(db: pg.Pool, csv: string): Promise<number> {
  const rows = parseCatalogue(csv);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      INSERT INTO knowde_catalogue
        (ref, nom, famille, role, naturel, vegan, halal, casher,
         dosage_boisson_lactee, notes, profil_knowde)
      SELECT ref, nom, famille, role, naturel, vegan, halal, casher,
        dosage_boisson_lactee, notes, profil_knowde
      FROM jsonb_to_recordset($1::jsonb) AS source
        (ref TEXT, nom TEXT, famille TEXT, role TEXT, naturel BOOLEAN, vegan BOOLEAN,
         halal BOOLEAN, casher BOOLEAN, dosage_boisson_lactee NUMERIC, notes TEXT, profil_knowde TEXT)
      ON CONFLICT (ref) DO UPDATE SET
        nom = EXCLUDED.nom, famille = EXCLUDED.famille, role = EXCLUDED.role,
        naturel = EXCLUDED.naturel, vegan = EXCLUDED.vegan, halal = EXCLUDED.halal,
        casher = EXCLUDED.casher, dosage_boisson_lactee = EXCLUDED.dosage_boisson_lactee,
        notes = EXCLUDED.notes, profil_knowde = EXCLUDED.profil_knowde, imported_at = now()
    `, [JSON.stringify(rows)]);
    await client.query('COMMIT');
    return rows.length;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function main() {
  try {
    process.loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL est requis pour importer le catalogue.');
  if (process.argv.length !== 3) throw new Error('Indiquez le chemin du fichier CSV à importer.');
  const csv = await readFile(process.argv[2]!, 'utf8');
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    console.log(`Catalogue : ${await importCatalogue(db, csv)} références importées ou mises à jour.`);
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error('Import du catalogue impossible :', error);
    process.exitCode = 1;
  });
}
