import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelNames, publishedModels } from '../lib/published-models.mjs';

const doc = (schema) => `<body><main><div><pre><code>${JSON.stringify(schema).replace(/</g, '&lt;')}</code></pre></div></main></body>`;

test('published models win; unpublished ones fall back to the bundled copy', async () => {
  const bundled = { drug: { title: 'Drug (bundled)' }, provider: { title: 'Provider (bundled)' } };
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.endsWith('/drug.plain.html')) return new Response(doc({ title: 'Drug (published)', properties: { testName: { type: 'string' } } }));
    return new Response('', { status: 404 });
  };
  const models = await publishedModels({
    org: 'o', site: 's', tier: 'live', names: ['drug', 'provider'], fallback: bundled, fetchImpl, ttl: 0,
  });
  assert.equal(models.drug.title, 'Drug (published)');
  assert.ok(models.drug.properties.testName, 'a field added in the editor is in the API');
  assert.equal(models.provider.title, 'Provider (bundled)');
  assert.equal(urls[0], 'https://main--s--o.aem.live/.da/forms/schemas/drug.plain.html');
});

test('preview reads previewed models', async () => {
  const urls = [];
  await publishedModels({
    org: 'o', site: 's', tier: 'preview', names: ['x'], fetchImpl: async (u) => { urls.push(u); return new Response('', { status: 404 }); }, ttl: 0,
  });
  assert.equal(urls[0], 'https://main--s--o.aem.page/.da/forms/schemas/x.plain.html');
});

test('model names: bundled, used by records, and governance models', () => {
  const names = modelNames({ drug: { 'x-governance': 'gov' } }, [{ schemaName: 'faq' }, { schemaName: '../x' }]);
  assert.deepEqual(names.sort(), ['drug', 'faq', 'gov']);
});
