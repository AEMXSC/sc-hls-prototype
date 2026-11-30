import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSource } from '../lib/source.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
// the query index still has the version from before the last publish
const staleIndex = { data: [{ path: '/a', metadata: { schemaName: 'x' }, data: { v: 'old' } }] };

test('a page shows the published record, not a query index that lags the publish', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('query.json')) return json(staleIndex);
    return url.endsWith('/a.json') ? json({ metadata: { schemaName: 'x' }, data: { v: 'new' } }) : json({}, 404);
  };
  const source = createSource({
    org: 'fresh', site: 's', tier: 'live', schemas: {}, fetchImpl,
  });
  assert.equal((await source.byPath('/a')).data.v, 'new');
  assert.equal(await source.byPath('/not-published'), null);
});

test('the index answers when the record read fails', async () => {
  const fetchImpl = async (url) => (url.includes('query.json') ? json(staleIndex) : json({}, 500));
  const source = createSource({
    org: 'failing', site: 's', tier: 'live', schemas: {}, fetchImpl,
  });
  assert.equal((await source.byPath('/a')).data.v, 'old');
});

test('a record\'s rich text comes resolved: da-sc first, not the SC API\'s self:// link', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('query.json')) return json({ data: [] });
    if (url.startsWith('https://da-sc.adobeaem.workers.dev/preview/rich/s/drugs/c')) return json({ metadata: { schemaName: 'drug' }, data: { summary: '<p>Lowers LDL.</p>' } });
    return json({ metadata: { schemaName: 'drug' }, data: { summary: 'self://rich-text#summary-1' } });
  };
  const source = createSource({
    org: 'rich', site: 's', tier: 'preview', schemas: {}, fetchImpl,
  });
  assert.equal((await source.byPath('/drugs/c')).data.summary, '<p>Lowers LDL.</p>');
});

test('index entries with self:// links are read from the record; the rest stay as indexed', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('query.json')) {
      return json({ data: [
        { path: '/drugs/c', metadata: { schemaName: 'drug' }, data: { summary: 'self://rich-text#summary-1' } },
        { path: '/drugs/r', metadata: { schemaName: 'drug' }, data: { summary: '<p>Plain.</p>' } },
      ] });
    }
    if (url.endsWith('/drugs/c')) return json({ metadata: { schemaName: 'drug' }, data: { summary: '<p>Resolved.</p>' } });
    return json({}, 404);
  };
  const source = createSource({
    org: 'list', site: 's', tier: 'preview', schemas: {}, fetchImpl,
  });
  const byPath = Object.fromEntries((await source.all()).map((r) => [r.path, r.data.summary]));
  assert.deepEqual(byPath, { '/drugs/c': '<p>Resolved.</p>', '/drugs/r': '<p>Plain.</p>' });
});
