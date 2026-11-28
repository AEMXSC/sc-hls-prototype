/*
 * The prototype's content on disk: schemas in content/schemas/<name>.schema.json, records in
 * content/records/<folder>/<name>.json (site path /<folder>/<name>), governance records in
 * content/governance/<folder>/<name>.json (site path /.governance/<folder>/<name>).
 */
import { readFile, readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CONTENT = join(dirname(fileURLToPath(import.meta.url)), '../../content');

export async function loadSchemas() {
  const dir = join(CONTENT, 'schemas');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.schema.json'));
  const entries = await Promise.all(files.map(async (f) => [basename(f, '.schema.json'), JSON.parse(await readFile(join(dir, f), 'utf8'))]));
  return Object.fromEntries(entries);
}

async function loadTree(sub, prefix) {
  const root = join(CONTENT, sub);
  const folders = (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  const out = [];
  for (const folder of folders) {
    for (const file of (await readdir(join(root, folder))).filter((f) => f.endsWith('.json'))) {
      const doc = JSON.parse(await readFile(join(root, folder, file), 'utf8'));
      out.push({ path: `${prefix}/${folder}/${basename(file, '.json')}`, doc });
    }
  }
  return out;
}

/** Content records: [{ path: '/drugs/corvanta', doc: { metadata: { schemaName }, data } }] */
export const loadRecords = () => loadTree('records', '');
/** Governance records, at /.governance/<the content record's path> */
export const loadGovernance = () => loadTree('governance', '/.governance');
