import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  annotatedFields, checkRecords, governancePath, valuesAt,
} from '../lib/annotations.mjs';
import { loadRecords, loadSchemas } from '../scripts/lib/content.mjs';

const taxonomy = [
  { tag: 'therapeutic-area:cardiology', category: 'therapeutic-area' },
  { tag: 'specialty:cardiology', category: 'specialty' },
];

test('finds annotated fields, inside arrays and components too', async () => {
  const { provider, drug } = await loadSchemas();
  const fields = annotatedFields(provider);
  const at = (path) => fields.find((f) => f.path.join('/') === path);
  assert.deepEqual(at('prescribes/*'), {
    path: ['prescribes', '*'], kind: 'reference', schemas: ['drug'], translatable: false, unique: false,
  });
  assert.equal(at('npi').unique, true);
  assert.equal(at('specialties').category, 'specialty');
  assert.equal(at('photo').kind, 'asset');
  assert.equal(at('bio').translatable, true);
  assert.equal(annotatedFields(drug).find((f) => f.path[0] === 'safetyInfo').schemas[0], 'safety-info');
});

test('values at a path, through arrays', () => {
  const data = { locations: [{ city: 'A' }, { city: 'B' }] };
  assert.deepEqual(valuesAt(data, ['locations', '*', 'city']).map((v) => v.value), ['A', 'B']);
  assert.deepEqual(valuesAt(data, ['missing']), []);
});

test('the demo content has no broken references, duplicates or unknown tags', async () => {
  const records = await loadRecords();
  const sheet = (await import('../content/taxonomy.json', { with: { type: 'json' } })).default.data;
  assert.deepEqual(checkRecords(records, await loadSchemas(), sheet), []);
});

test('reports a missing reference, the wrong schema, a duplicate and a tag from another category', async () => {
  const schemas = await loadSchemas();
  const drug = (path, ndc, extra = {}) => ({ path, doc: { metadata: { schemaName: 'drug' }, data: { name: 'X', genericName: 'x', ndc, ...extra } } });
  const records = [
    drug('/drugs/a', '11111-111', { safetyInfo: '/safety-info/nope' }),
    drug('/drugs/b', '11111-111', { medicationGuide: '/drugs/a', therapeuticAreas: ['specialty:cardiology'] }),
  ];
  const codes = checkRecords(records, schemas, taxonomy).map((p) => `${p.path}${p.pointer} ${p.code}`);
  assert.deepEqual(codes.sort(), [
    '/drugs/a/safetyInfo reference-missing',
    '/drugs/b/medicationGuide reference-schema',
    '/drugs/b/ndc not-unique',
    '/drugs/b/therapeuticAreas/0 tag-category',
  ]);
});

test('governance lives beside the record, under /.governance', () => {
  assert.equal(governancePath('/drugs/corvanta'), '/.governance/drugs/corvanta');
});
