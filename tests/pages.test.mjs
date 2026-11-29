import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderRecord } from '../lib/pages.mjs';
import { richText } from '../lib/html.mjs';
import { memorySource } from './helpers/memory-source.mjs';

async function page(path, extra = {}) {
  const { schemas, source } = await memorySource();
  return renderRecord({
    path, tier: 'preview', schemas, source, ...extra,
  });
}
const jsonLd = (html) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);

test('a drug page carries its ISI by reference, in the tray, as its own record', async () => {
  const { status, html } = await page('/drugs/respiliq');
  assert.equal(status, 200);
  assert.match(html, /<main class="page drug" data-sc-record="\/drugs\/respiliq"/);
  assert.match(html, /data-sc-field="safetyInfo" data-sc-kind="reference" data-sc-embed="isi" data-sc-value="\/safety-info\/respiliq-isi"/);
  assert.match(html, /<article class="isi" data-sc-record="\/safety-info\/respiliq-isi"/);
  assert.match(html, /Do not use Respiliq alone to treat asthma/);
  assert.match(html, /<span class="tag">Respiratory<\/span>/, 'tags show their titles');
  assert.match(html, /<meta name="robots" content="noindex">/, 'preview pages are not indexed');
});

test('schema.org JSON-LD: Drug and Physician', async () => {
  assert.deepEqual(jsonLd((await page('/drugs/corvanta')).html), {
    '@context': 'https://schema.org',
    '@type': 'Drug',
    name: 'Corvanta',
    nonProprietaryName: 'relvastatin calcium',
    drugClass: { '@type': 'DrugClass', name: 'HMG-CoA reductase inhibitor (statin)' },
    dosageForm: 'Tablet',
    prescriptionStatus: 'https://schema.org/PrescriptionOnly',
  });
  const doctor = jsonLd((await page('/providers/amara-okafor')).html);
  assert.equal(doctor['@type'], 'Physician');
  assert.deepEqual(doctor.medicalSpecialty, ['Cardiology', 'Preventive cardiology']);
});

test('an ISI page lists every record that uses it', async () => {
  const { html } = await page('/safety-info/corvanta-isi');
  assert.match(html, /Used by 2 records/, 'the drug page and the landing page');
  assert.match(html, /href="\/view\/drugs\/corvanta\?tier=preview"/);
});

test('embeds: the ISI block and a record link, for live drafts', async () => {
  const isi = await page('/safety-info/corvanta-isi', { embed: 'isi' });
  assert.match(isi.html, /^<details class="isi-tray" open>/);
  assert.doesNotMatch(isi.html, /<html/);
  const linkBlock = await page('/medication-guides/respiliq', { embed: 'link' });
  assert.equal(linkBlock.html, '<a href="/view/medication-guides/respiliq?tier=preview" data-sc-record-link="/medication-guides/respiliq">Medication Guide: Respiliq</a>');
});

test('unknown paths are a 404 page', async () => {
  const { status, html } = await page('/drugs/nope');
  assert.equal(status, 404);
  assert.match(html, /No published record at \/drugs\/nope/);
});

test('rich text keeps the SDK subset only', () => {
  assert.equal(
    richText('<p onclick="x()">Hi <strong>there</strong><script>alert(1)</script><img src=x onerror=y> <a href="javascript:z()" title="t">l</a> <a href="https://a.example/">ok</a></p>'),
    '<p>Hi <strong>there</strong> <a title="t">l</a> <a href="https://a.example/">ok</a></p>',
  );
  assert.equal(richText('1 < 2'), '1 &lt; 2');
});

test('the drug page draws its sections, one model per entry', async () => {
  const { html } = await page('/drugs/corvanta');
  assert.match(html, /<section class="sections" data-sc-field="sections" data-sc-kind="sections" data-sc-variants="\[&quot;Benefit&quot;,&quot;Stat&quot;,&quot;Quote&quot;\]">/);
  assert.match(html, /<div class="section stat"><strong>38%<\/strong>/);
  assert.match(html, /<div class="section benefit"><h3>One tablet, once a day<\/h3>/);
  assert.match(html, /<blockquote class="section quote">/);
});

test('an ISI in context: drawn on the drug page that uses it, as its own record', async () => {
  const { status, html } = await page('/safety-info/respiliq-isi', { context: 'page' });
  assert.equal(status, 200);
  assert.match(html, /<div class="context-bar">Previewing <strong>Respiliq Important Safety Information<\/strong> where it's used: on <strong>Respiliq<\/strong>/);
  assert.match(html, /<main class="page drug" data-sc-record="\/drugs\/respiliq"/);
  assert.match(html, /<article class="isi" data-sc-record="\/safety-info\/respiliq-isi"/, 'live drafts of the ISI patch it in place');
});

test('a page model in context is just its page', async () => {
  const { html } = await page('/drugs/corvanta', { context: 'page' });
  assert.doesNotMatch(html, /context-bar/);
});

test('a landing page starts as a blank canvas: no sections, its ISI required and in place', async () => {
  const { status, html } = await page('/landing-pages/corvanta-heart-month');
  assert.equal(status, 200);
  assert.match(html, /<main class="page landing" data-sc-record="\/landing-pages\/corvanta-heart-month"/);
  assert.match(html, /<section class="sections" data-sc-field="sections" data-sc-kind="sections" data-sc-variants="\[&quot;Benefit&quot;,&quot;Stat&quot;,&quot;Quote&quot;\]"><\/section>/);
  assert.match(html, /<article class="isi" data-sc-record="\/safety-info\/corvanta-isi"/);
  assert.match(html, /data-sc-record-link="\/drugs\/corvanta">Corvanta<\/a>/);
});
