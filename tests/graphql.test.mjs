import { test } from 'node:test';
import assert from 'node:assert/strict';
import { graphql, printSchema } from 'graphql';
import { assetOf, buildGraphQLSchema, plaintext } from '../lib/graphql.mjs';
import { memorySource } from './helpers/memory-source.mjs';

async function run(query, { token } = {}) {
  const { schemas, source } = await memorySource({ token });
  const result = await graphql({ schema: buildGraphQLSchema(schemas), source: query, contextValue: { source } });
  return JSON.parse(JSON.stringify(result)); // graphql-js objects have no prototype
}

test('a type per content schema, not for the governance schema', async () => {
  const { schemas } = await memorySource();
  const sdl = printSchema(buildGraphQLSchema(schemas));
  ['type Drug implements Record', 'type SafetyInfo implements Record', 'type MedicationGuide implements Record', 'type Provider implements Record']
    .forEach((t) => assert.ok(sdl.includes(t), t));
  assert.match(sdl, /drugList\(\s*filter: DrugFilter/);
  assert.ok(!sdl.includes('hlsGovernanceList'), 'governance is not queryable as content');
  assert.ok(sdl.includes('_governance: HlsGovernance'));
  assert.ok(sdl.includes('safetyInfo: SafetyInfo'), 'a reference is typed as the record it points at');
  assert.ok(sdl.includes('locations: [ProviderLocation]'), 'a component becomes one named type');
});

test('follows references: an ISI through its drug to the drug\'s guide', async () => {
  const { data, errors } = await run(`{
    safetyInfoByPath(_path: "/safety-info/respiliq-isi") {
      title boxedWarning { plaintext }
      drug { name dosageForm therapeuticAreas { id title } medicationGuide { title } }
    }
  }`);
  assert.equal(errors, undefined);
  const isi = data.safetyInfoByPath;
  assert.equal(isi.boxedWarning.plaintext, 'Do not use Respiliq alone to treat asthma. Use only with an inhaled corticosteroid.');
  assert.equal(isi.drug.name, 'Respiliq');
  assert.equal(isi.drug.dosageForm, 'INHALER');
  assert.deepEqual(isi.drug.therapeuticAreas, [{ id: 'therapeutic-area:respiratory', title: 'Respiratory' }]);
  assert.equal(isi.drug.medicationGuide.title, 'Medication Guide: Respiliq');
});

test('lists of references, and filters on enums, references and tags', async () => {
  const { data, errors } = await run(`{
    providerList(filter: { specialties: "specialty:cardiology" }) { total items { name prescribes { name safetyInfo { version } } } }
    drugList(filter: { dosageForm: TABLET }) { items { name } }
    safetyInfoList(filter: { drug: "/drugs/corvanta" }) { items { _path } }
  }`);
  assert.equal(errors, undefined);
  assert.deepEqual(data.providerList, { total: 1, items: [{ name: 'Amara Okafor', prescribes: [{ name: 'Corvanta', safetyInfo: { version: '3.1' } }] }] });
  assert.deepEqual(data.drugList.items, [{ name: 'Corvanta' }]);
  assert.deepEqual(data.safetyInfoList.items, [{ _path: '/safety-info/corvanta-isi' }]);
});

test('referenced by: everything that uses a drug, for impact analysis', async () => {
  const { data, errors } = await run(`{
    drugByPath(_path: "/drugs/corvanta") { _referencedBy { field record { _path _schema } } }
  }`);
  assert.equal(errors, undefined);
  const refs = data.drugByPath._referencedBy.map((r) => `${r.record._schema} ${r.record._path} .${r.field}`).sort();
  assert.deepEqual(refs, [
    'landing-page /landing-pages/corvanta-heart-month .drug',
    'medication-guide /medication-guides/corvanta .drug',
    'provider /providers/amara-okafor .prescribes',
    'safety-info /safety-info/corvanta-isi .drug',
  ]);
});

test('governance: refused without a token, returned with one', async () => {
  const query = '{ drugByPath(_path: "/drugs/respiliq") { name _governance { mlrStatus jobCode reviewers } } }';
  const anon = await run(query);
  assert.equal(anon.data.drugByPath.name, 'Respiliq', 'content is still returned');
  assert.equal(anon.data.drugByPath._governance, null);
  assert.equal(anon.errors[0].extensions.code, 'UNAUTHENTICATED');
  const signedIn = await run(query, { token: 'Bearer test' });
  assert.equal(signedIn.errors, undefined);
  assert.deepEqual(signedIn.data.drugByPath._governance, { mlrStatus: 'IN_MLR_REVIEW', jobCode: 'RSQ-20877', reviewers: ['Medical: A. Novak'] });
});

test('full-text search narrows a list', async () => {
  const { data } = await run('{ providerList(search: "asthma") { items { name } } }');
  assert.deepEqual(data.providerList.items, [{ name: 'Lucas Brennan' }]);
});

test('helpers: plain text from HTML, asset name from a rendition URL', () => {
  assert.equal(plaintext('<p>A &amp; B</p><ul><li>one</li><li>two</li></ul>'), 'A & B\none\ntwo');
  assert.deepEqual(
    assetOf('https://x.adobeaemcloud.com/content/dam/a/photo%201.jpg/jcr:content/renditions/cq5dam.web.1280.1280.jpeg'),
    { url: 'https://x.adobeaemcloud.com/content/dam/a/photo%201.jpg/jcr:content/renditions/cq5dam.web.1280.1280.jpeg', name: 'photo 1.jpg', mimeType: 'image/jpeg' },
  );
});

test("a list with several models is a union, typed by each entry's const (David's engine)", async () => {
  const { data, errors } = await run(`{
    drugByPath(_path: "/drugs/corvanta") {
      sections {
        __typename
        ... on DrugBenefit { heading text { plaintext } }
        ... on DrugStat { value label }
        ... on DrugQuote { quote attribution }
      }
    }
  }`);
  assert.equal(errors, undefined);
  assert.deepEqual(data.drugByPath.sections.map((s) => s.__typename), ['DrugStat', 'DrugBenefit', 'DrugQuote']);
  assert.equal(data.drugByPath.sections[0].value, '38%');
  assert.equal(data.drugByPath.sections[1].text.plaintext, 'With or without food, at any time of day.');
});
