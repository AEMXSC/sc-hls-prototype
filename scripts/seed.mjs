#!/usr/bin/env node
/**
 * Puts the demo into a DA site (default aemxsc/hls-structured):
 *   1. schemas      → /.da/forms/schemas/<name>.html (where both schema editors read them)
 *   2. taxonomy     → /taxonomy (a sheet), previewed and published so anyone can read the titles
 *   3. records      → /<folder>/<name> through the Structured Content API, then published
 *   4. governance   → /.governance/<folder>/<name>, saved to source only: never published
 *   5. --build-index: builds the preview and live query indexes, once for a new site
 *
 * Runs validate first and stops on any problem. Dry run with --dry-run.
 * --only <model>: just that model, its records and their governance (no taxonomy), so a
 * new model goes in without overwriting edits authors made to the others in DA.
 * Auth: DA_TOKEN or ~/.aem/da-token.json (npx github:adobe-rnd/da-auth-helper token).
 */
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  CONTENT, loadGovernance, loadRecords, loadSchemas,
} from './lib/content.mjs';

const ORG = process.env.SC_ORG || 'aemxsc';
const SITE = process.env.SC_SITE || 'hls-structured';
const SC_API = (process.env.SC_API || 'https://sc-api.aem.services').replace(/\/+$/, '');
const DA_ADMIN = 'https://admin.da.live';
const HLX_ADMIN = 'https://admin.hlx.page';
const DRY_RUN = process.argv.includes('--dry-run');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
if (ONLY !== null && !/^[a-z0-9][a-z0-9-]*$/.test(ONLY ?? '')) throw new Error('--only takes a model name, e.g. --only landing-page');
let failures = 0;

async function loadToken() {
  if (process.env.DA_TOKEN) return process.env.DA_TOKEN;
  try {
    const cached = JSON.parse(await readFile(join(homedir(), '.aem/da-token.json'), 'utf8'));
    if (cached.access_token || cached.token) return cached.access_token || cached.token;
  } catch { /* say how to get one below */ }
  throw new Error('No IMS token. Set DA_TOKEN or run: npx github:adobe-rnd/da-auth-helper token');
}

async function call(label, url, opts) {
  if (DRY_RUN) {
    console.log(`[dry-run] ${opts.method} ${url}`);
    return null;
  }
  const resp = await fetch(url, { ...opts, signal: AbortSignal.timeout(60000) });
  const detail = resp.ok ? '' : ` ${resp.headers.get('x-error') || (await resp.text()).slice(0, 200)}`;
  console.log(`${resp.ok ? 'ok  ' : 'FAIL'} ${resp.status} ${label}${detail}`);
  if (resp.status === 401) throw new Error('401: the IMS token expired. Run: npx github:adobe-rnd/da-auth-helper token');
  if (!resp.ok) failures += 1;
  return resp;
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const daUpload = (auth, path, blob) => {
  const body = new FormData();
  body.append('data', blob);
  return call(`save ${path}`, `${DA_ADMIN}/source/${ORG}/${SITE}${path}`, { method: 'POST', headers: auth, body });
};

async function main() {
  execFileSync(process.execPath, [join(CONTENT, '../scripts/validate.mjs')], { stdio: 'inherit' });
  const token = DRY_RUN ? 'dry-run' : await loadToken();
  const auth = { Authorization: `Bearer ${token}` };
  const hlx = { ...auth, 'x-content-source-authorization': `Bearer ${token}` };

  for (const [name, schema] of Object.entries(await loadSchemas()).filter(([n]) => !ONLY || n === ONLY)) {
    const html = `<body><header></header><main><div><pre><code>${escapeHtml(JSON.stringify(schema, null, 2))}</code></pre></div></main><footer></footer></body>`;
    await daUpload(auth, `/.da/forms/schemas/${name}.html`, new Blob([html], { type: 'text/html' }));
    // published, as SC Model Editor does on save: apps read the model from the site
    for (const tier of ['preview', 'live']) {
      await call(`${tier} model ${name}`, `${HLX_ADMIN}/${tier}/${ORG}/${SITE}/main/.da/forms/schemas/${name}`, { method: 'POST', headers: hlx });
    }
  }

  if (!ONLY) {
    const sheet = await readFile(join(CONTENT, 'taxonomy.json'), 'utf8');
    await daUpload(auth, '/taxonomy.json', new Blob([sheet], { type: 'application/json' }));
    for (const tier of ['preview', 'live']) {
      await call(`${tier} /taxonomy.json`, `${HLX_ADMIN}/${tier}/${ORG}/${SITE}/main/taxonomy.json`, { method: 'POST', headers: hlx });
    }
  }

  const put = (path, doc) => call(`save ${path}`, `${SC_API}/source/${ORG}/${SITE}${path}.json`, {
    method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(doc),
  });
  const records = (await loadRecords()).filter(({ doc }) => !ONLY || doc.metadata.schemaName === ONLY);
  const paths = new Set(records.map((r) => r.path));
  for (const { path, doc } of records) {
    await put(path, doc);
    await call(`publish ${path}`, `${SC_API}/source/${ORG}/${SITE}${path}.json`, { method: 'POST', headers: auth });
  }
  const governance = (await loadGovernance()).filter(({ path }) => !ONLY || paths.has(path.slice('/.governance'.length)));
  for (const { path, doc } of governance) await put(path, doc); // source only

  if (process.argv.includes('--build-index')) {
    for (const tier of ['preview', 'live']) {
      await call(`build ${tier} index`, `${SC_API}/${tier}/${ORG}/${SITE}/query.json`, { method: 'POST', headers: auth });
    }
  }
  if (failures) {
    console.error(`${failures} request(s) failed.`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
