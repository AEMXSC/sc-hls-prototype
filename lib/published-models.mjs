/*
 * The models as published, which is what apps and the public API follow, as AEM and Contentful
 * update their GraphQL schema when a model changes. SC Model Editor publishes a model when it
 * saves it, to /.da/forms/schemas/<name> on the site; this reads them there, without a sign-in.
 * A model that isn't published yet falls back to the copy bundled at deploy.
 */
import { schemaFromHtml } from './da-schemas.mjs';

const cache = new Map(); // `${host} ${name}` → { at, schema }

/** Model names to look for: the bundled ones, the ones records use, and governance models. */
export function modelNames(bundled, records = []) {
  const names = new Set([...Object.keys(bundled), ...records.map((r) => r.schemaName).filter(Boolean)]);
  Object.values(bundled).forEach((s) => s?.['x-governance'] && names.add(s['x-governance']));
  return [...names].filter((n) => /^[a-z0-9][a-z0-9-]*$/.test(n));
}

export async function publishedModels({
  org, site, tier = 'live', names, fallback = {}, fetchImpl = fetch, ttl = 30000,
}) {
  const host = `https://main--${site}--${org}.aem.${tier === 'live' ? 'live' : 'page'}`;
  const found = await Promise.all(names.map(async (name) => {
    const key = `${host} ${name}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttl) return [name, hit.schema];
    let schema = null;
    try {
      const resp = await fetchImpl(`${host}/.da/forms/schemas/${name}.plain.html`, { signal: AbortSignal.timeout(10000) });
      if (resp.ok) schema = schemaFromHtml(await resp.text());
    } catch { /* not reachable now: the bundled copy answers */ }
    cache.set(key, { at: Date.now(), schema });
    return [name, schema];
  }));
  const models = { ...fallback };
  found.forEach(([name, schema]) => { if (schema && typeof schema === 'object') models[name] = schema; });
  return models;
}
