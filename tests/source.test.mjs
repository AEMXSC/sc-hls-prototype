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
