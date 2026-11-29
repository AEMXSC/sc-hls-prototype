/*
 * POST /api/graphql (or GET ?query=…): GraphQL over David's Structured Content API.
 *   ?site=<org>/<site>  one of SITES (default aemxsc/hls-structured)   ?tier=live|preview
 * With "Authorization: Bearer <IMS token>": schemas are DA's current copy and _governance is
 * readable. The token is passed to DA and the SC API for this request only: never logged or kept.
 */
import { graphql } from 'graphql';
import { buildGraphQLSchema } from '../lib/graphql.mjs';
import { createSource } from '../lib/source.mjs';
import { loadSchemasFromDA } from '../lib/da-schemas.mjs';
import { modelNames, publishedModels } from '../lib/published-models.mjs';
import bundled from '../lib/schemas.json' with { type: 'json' };

const SITES = (process.env.SITES || 'aemxsc/hls-structured').split(',').map((s) => s.trim());

function send(res, status, body, cacheControl = 'no-store') {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', cacheControl);
  res.status(status).send(JSON.stringify(body));
}

function readRequest(req, url) {
  if (req.method === 'POST') {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
    return { query: body.query, variables: body.variables, operationName: body.operationName };
  }
  const variables = url.searchParams.get('variables');
  return { query: url.searchParams.get('query'), variables: variables ? JSON.parse(variables) : undefined };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  const url = new URL(req.url, 'https://localhost');
  const siteKey = url.searchParams.get('site') || SITES[0];
  if (!SITES.includes(siteKey)) {
    send(res, 400, { errors: [{ message: `This prototype serves ${SITES.join(', ')} only.` }] });
    return;
  }
  const [org, site] = siteKey.split('/');
  const tier = url.searchParams.get('tier') === 'preview' ? 'preview' : 'live';
  const auth = req.headers.authorization;
  const token = /^Bearer \S+$/.test(auth ?? '') ? auth : null;

  let request;
  try {
    request = readRequest(req, url);
  } catch {
    send(res, 400, { errors: [{ message: 'The request body isn\'t JSON.' }] });
    return;
  }
  if (!request.query) {
    send(res, 400, { errors: [{ message: 'Send a GraphQL query: POST {"query": "…"} or GET ?query=…' }] });
    return;
  }

  // the published models: the public API follows the model, without a redeploy
  const records = await createSource({
    org, site, tier, schemas: bundled,
  }).all().catch(() => []);
  let schemas = await publishedModels({
    org, site, tier, names: modelNames(bundled, records), fallback: bundled,
  });
  let schemaSource = 'published';
  if (token) {
    try {
      schemas = await loadSchemasFromDA({ org, site, token });
      schemaSource = 'da';
    } catch { /* not allowed or DA unreachable: the published models still answer */ }
  }
  const result = await graphql({
    schema: buildGraphQLSchema(schemas),
    source: request.query,
    variableValues: request.variables,
    operationName: request.operationName,
    contextValue: {
      source: createSource({
        org, site, tier, token, schemas,
      }),
    },
  });
  send(res, 200, { ...result, extensions: { site: siteKey, tier, schemas: schemaSource } }, token ? 'private, no-store' : 'public, max-age=30');
}
