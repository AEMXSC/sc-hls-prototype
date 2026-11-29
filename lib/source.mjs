/*
 * The GraphQL layer's data, read from David's Structured Content API (sc-api.aem.services):
 * the query index for records, its full-text search, and source reads for governance. Nothing
 * is stored here. The caller's Authorization header is passed on for governance only, as is.
 */
import { GraphQLError } from 'graphql';
import { referencedBy } from './annotations.mjs';

const cache = new Map(); // shared by requests in a warm function: key → { at, promise }
const RECORD_TTL = 2000; // one page render; a publish shows on the next load
function cached(key, ttl, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.promise;
  const promise = load().catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { at: Date.now(), promise });
  return promise;
}

export function createSource({
  api = 'https://sc-api.aem.services', org, site, tier = 'live', token = null, schemas, fetchImpl = fetch, ttl = 15000,
}) {
  const base = `${api}/${tier}/${org}/${site}`;
  const getJson = async (url, headers = {}) => {
    const resp = await fetchImpl(url, { headers, signal: AbortSignal.timeout(15000) });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      const error = new Error(`${new URL(url).pathname}: HTTP ${resp.status}`);
      error.status = resp.status;
      throw error;
    }
    return resp.json();
  };
  const toRecord = (d) => ({ path: d.path, schemaName: d.metadata?.schemaName, data: d.data ?? {} });

  const all = () => cached(`all ${base}`, ttl, async () => ((await getJson(`${base}/query.json?limit=1000`))?.data ?? []).map(toRecord));
  // who uses whom: the preview tier has no index until it's built, so it borrows live's, as
  // references rarely differ between the two
  const liveAll = () => cached(`all ${api}/live/${org}/${site}`, ttl, async () => ((await getJson(`${api}/live/${org}/${site}/query.json?limit=1000`))?.data ?? []).map(toRecord));
  const graph = () => cached(`graph ${base}`, ttl, async () => referencedBy(
    ((await all()).length || tier === 'live' ? await all() : await liveAll()).map((r) => ({ path: r.path, doc: { metadata: { schemaName: r.schemaName }, data: r.data } })),
    schemas,
  ));

  return {
    all,
    /**
     * One record, read from the record itself: the query index can lag a publish (it's rebuilt
     * per path on request), and a page must show what was published. Cached briefly, so a page
     * that names a record twice reads it once. The index answers only if the read fails.
     */
    byPath: (path) => cached(`record ${base}${path}`, RECORD_TTL, async () => {
      try {
        const doc = await getJson(`${base}${path}.json`);
        return doc?.metadata?.schemaName ? { path, schemaName: doc.metadata.schemaName, data: doc.data ?? {} } : null;
      } catch (error) {
        const hit = (await all()).find((r) => r.path === path);
        if (hit) return hit;
        throw error;
      }
    }),
    async search(schemaName, text) {
      const q = `schemaName:${schemaName} ${text}`;
      const found = await getJson(`${base}/query.json?q=${encodeURIComponent(q)}&limit=1000`);
      return new Set((found?.data ?? []).map((d) => d.path));
    },
    taxonomy: () => cached(`taxonomy ${org}/${site}/${tier}`, ttl * 4, async () => {
      const host = `https://main--${site}--${org}.aem.${tier === 'live' ? 'live' : 'page'}`;
      const sheet = await getJson(`${host}/taxonomy.json`);
      return new Map((sheet?.data ?? []).map((row) => [row.tag, row]));
    }),
    referrers: async (path) => (await graph()).get(path) ?? [],
    async governance(path) {
      if (!token) {
        throw new GraphQLError('Governance metadata is for signed-in callers only. Send "Authorization: Bearer <your IMS token>".', {
          extensions: { code: 'UNAUTHENTICATED' },
        });
      }
      try {
        const doc = await getJson(`${api}/source/${org}/${site}/.governance${path}.json`, { Authorization: token });
        return doc?.data ?? null;
      } catch (error) {
        if (error.status === 401 || error.status === 403) {
          throw new GraphQLError('Your token can\'t read this site\'s governance metadata.', { extensions: { code: 'FORBIDDEN' } });
        }
        throw error;
      }
    },
  };
}
