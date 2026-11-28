// The GraphQL source over the local demo content, for tests: same interface as lib/source.mjs.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GraphQLError } from 'graphql';
import { referencedBy } from '../../lib/annotations.mjs';
import {
  CONTENT, loadGovernance, loadRecords, loadSchemas,
} from '../../scripts/lib/content.mjs';

export async function memorySource({ token = null } = {}) {
  const schemas = await loadSchemas();
  const files = await loadRecords();
  const records = files.map(({ path, doc }) => ({ path, schemaName: doc.metadata.schemaName, data: doc.data }));
  const gov = new Map((await loadGovernance()).map(({ path, doc }) => [path, doc.data]));
  const taxonomy = JSON.parse(await readFile(join(CONTENT, 'taxonomy.json'), 'utf8')).data;
  const graph = referencedBy(files, schemas);
  return {
    schemas,
    source: {
      all: async () => records,
      byPath: async (path) => records.find((r) => r.path === path) ?? null,
      search: async (schemaName, text) => new Set(records
        .filter((r) => r.schemaName === schemaName && JSON.stringify(r.data).toLowerCase().includes(text.toLowerCase()))
        .map((r) => r.path)),
      taxonomy: async () => new Map(taxonomy.map((t) => [t.tag, t])),
      referrers: async (path) => graph.get(path) ?? [],
      governance: async (path) => {
        if (!token) throw new GraphQLError('Governance metadata is for signed-in callers only.', { extensions: { code: 'UNAUTHENTICATED' } });
        return gov.get(`/.governance${path}`) ?? null;
      },
    },
  };
}
