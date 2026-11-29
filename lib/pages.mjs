/*
 * Record pages: a channel for SC Studio's preview pane, and the pages a site would serve.
 * Rendered on the server (crawlers and AI agents read them as HTML, with schema.org JSON-LD),
 * from the same data source as the GraphQL layer: references resolved, tags with titles.
 *
 * Markup for live drafts (public/view.js): the record's element has data-sc-record, each field
 * data-sc-field (its key) and data-sc-kind (text, html, asset, tags, reference, boolean, list).
 * A referenced record is its own data-sc-record inside the field, so drafts never touch it.
 */
import { escapeHtml as esc, richText, scriptJson } from './html.mjs';

const link = (path, tier) => `/view${path}?tier=${tier}`;
const titleOf = (schema, key) => schema?.properties?.[key]?.title ?? key;
const field = (key, kind, inner, { tag = 'span', cls = '', attrs = '' } = {}) => `<${tag}${cls ? ` class="${cls}"` : ''} data-sc-field="${key}" data-sc-kind="${kind}"${attrs}>${inner}</${tag}>`;
const nameOf = (rec) => rec?.data?.name ?? rec?.data?.title ?? rec?.path ?? '';

function tagChips(ids, taxonomy) {
  return (Array.isArray(ids) ? ids : []).map((id) => `<span class="tag">${esc(taxonomy.get(id)?.title ?? id)}</span>`).join('');
}

function asset(key, url, alt) {
  const img = /^https:\/\//.test(url ?? '') ? `<img src="${esc(url)}" alt="${esc(alt)}">` : '';
  return field(key, 'asset', img || '<span class="placeholder">No image yet</span>', { tag: 'figure', cls: 'asset' });
}

/** A rich-text section with the model's title as its heading; hidden while empty. */
function richSection(schema, data, key, cls = '') {
  const html = richText(data[key]);
  return `<section class="block ${cls}"${html ? '' : ' hidden'} data-sc-section="${key}">
    <h2>${esc(titleOf(schema, key))}</h2>${field(key, 'html', html, { tag: 'div', cls: 'rich' })}</section>`;
}

/* ---- referenced records, also served alone for live drafts (?embed=isi|link) ---- */

export function isiTray(isi, schemas, tier) {
  if (!isi) return '<p class="hint">No Important Safety Information linked.</p>';
  const schema = schemas['safety-info'];
  const d = isi.data;
  return `<details class="isi-tray" open>
    <summary><strong>Important Safety Information</strong>
      <span class="meta">v${esc(d.version)}${d.effectiveDate ? ` · effective ${esc(d.effectiveDate)}` : ''}</span></summary>
    <article class="isi" data-sc-record="${esc(isi.path)}" data-sc-schema="safety-info">
      ${richSection(schema, d, 'boxedWarning', 'boxed')}
      ${['indication', 'contraindications', 'warnings', 'adverseReactions'].map((k) => richSection(schema, d, k)).join('')}
      <p class="isi-source">From <a href="${link(isi.path, tier)}">${esc(d.title)}</a>, a shared record: one change updates every page that uses it.</p>
    </article>
  </details>`;
}

export const recordLink = (rec, tier) => (rec
  ? `<a href="${link(rec.path, tier)}" data-sc-record-link="${esc(rec.path)}">${esc(nameOf(rec))}</a>`
  : '<span class="hint">Not linked</span>');

const reference = (key, embed, target, inner) => field(key, 'reference', inner, {
  tag: embed === 'isi' ? 'div' : 'span', attrs: ` data-sc-embed="${embed}" data-sc-value="${esc(target ?? '')}"`,
});

/**
 * Page sections: a list with several models (David's engine), drawn per entry's type.
 * public/view.js draws the same markup for live drafts.
 */
export function sections(list) {
  return (Array.isArray(list) ? list : []).map((s) => {
    if (s?.type === 'stat') {
      return `<div class="section stat"><strong>${esc(s.value)}</strong><span>${esc(s.label)}</span>${s.footnote ? `<small>${esc(s.footnote)}</small>` : ''}</div>`;
    }
    if (s?.type === 'benefit') return `<div class="section benefit"><h3>${esc(s.heading)}</h3><div class="rich">${richText(s.text)}</div></div>`;
    if (s?.type === 'quote') return `<blockquote class="section quote"><p>${esc(s.quote)}</p>${s.attribution ? `<cite>${esc(s.attribution)}</cite>` : ''}</blockquote>`;
    return '';
  }).join('');
}

/** A list's models, in oneOf order, for adding a section on the page (David's engine indexes). */
const variantTitles = (schema, key) => (schema?.properties?.[key]?.items?.oneOf ?? [])
  .map((v) => schema.$defs?.[String(v.$ref ?? '').split('/').pop()]?.title ?? 'Section');

/* ---- one page per model ---- */

async function drugPage(rec, ctx) {
  const { schemas, source, tier } = ctx;
  const schema = schemas.drug;
  const d = rec.data;
  const [isi, guide, taxonomy] = await Promise.all([
    d.safetyInfo ? source.byPath(d.safetyInfo) : null,
    d.medicationGuide ? source.byPath(d.medicationGuide) : null,
    source.taxonomy(),
  ]);
  const fact = (key) => `<div><dt>${esc(titleOf(schema, key))}</dt><dd>${field(key, 'text', esc(d[key]))}</dd></div>`;
  return {
    title: `${d.name} (${d.genericName})`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Drug',
      name: d.name,
      nonProprietaryName: d.genericName,
      ...(d.drugClass ? { drugClass: { '@type': 'DrugClass', name: d.drugClass } } : {}),
      ...(d.dosageForm ? { dosageForm: d.dosageForm } : {}),
      ...(d.prescriptionStatus ? { prescriptionStatus: d.prescriptionStatus === 'Over the counter' ? 'https://schema.org/OTC' : 'https://schema.org/PrescriptionOnly' } : {}),
      ...(/^https:/.test(d.image ?? '') ? { image: d.image } : {}),
    },
    body: `<main class="page drug" data-sc-record="${esc(rec.path)}" data-sc-schema="drug">
      <section class="hero">
        ${asset('image', d.image, d.imageAlt)}
        <div class="intro">
          ${field('drugClass', 'text', esc(d.drugClass), { tag: 'p', cls: 'eyebrow' })}
          <h1>${field('name', 'text', esc(d.name))}</h1>
          ${field('genericName', 'text', esc(d.genericName), { tag: 'p', cls: 'generic' })}
          ${field('therapeuticAreas', 'tags', tagChips(d.therapeuticAreas, taxonomy), { tag: 'div', cls: 'tags' })}
          ${field('summary', 'html', richText(d.summary), { tag: 'div', cls: 'rich summary' })}
          <dl class="facts">${['dosageForm', 'prescriptionStatus', 'ndc'].map(fact).join('')}</dl>
          <p class="links">${esc(titleOf(schema, 'medicationGuide'))}: ${reference('medicationGuide', 'link', d.medicationGuide, recordLink(guide, tier))}</p>
        </div>
      </section>
      ${field('sections', 'sections', sections(d.sections), { tag: 'section', cls: 'sections', attrs: ` data-sc-variants="${esc(JSON.stringify(variantTitles(schema, 'sections')))}"` })}
      ${reference('safetyInfo', 'isi', d.safetyInfo, isiTray(isi, schemas, tier))}
    </main>`,
  };
}

async function safetyInfoPage(rec, ctx) {
  const { schemas, source, tier } = ctx;
  const schema = schemas['safety-info'];
  const d = rec.data;
  const [drug, used] = await Promise.all([d.drug ? source.byPath(d.drug) : null, source.referrers(rec.path)]);
  const users = await Promise.all(used.map(async (r) => ({ ...r, rec: await source.byPath(r.path) })));
  return {
    title: d.title,
    body: `<main class="page doc" data-sc-record="${esc(rec.path)}" data-sc-schema="safety-info">
      <p class="eyebrow">Important Safety Information · version ${field('version', 'text', esc(d.version))} · effective ${field('effectiveDate', 'text', esc(d.effectiveDate))}</p>
      <h1>${field('title', 'text', esc(d.title))}</h1>
      <p class="for">For ${reference('drug', 'link', d.drug, recordLink(drug, tier))}</p>
      ${richSection(schema, d, 'boxedWarning', 'boxed')}
      ${['indication', 'contraindications', 'warnings', 'adverseReactions'].map((k) => richSection(schema, d, k)).join('')}
      <aside class="used-by">
        <h2>Used by ${users.length} ${users.length === 1 ? 'record' : 'records'}</h2>
        <ul>${users.map((u) => `<li>${recordLink(u.rec, tier)} <span class="hint">${esc(u.schemaName)} · ${esc(u.field)}</span></li>`).join('')}</ul>
        <p class="hint">Publishing a change here updates every one of them: no copies to chase.</p>
      </aside>
    </main>`,
  };
}

async function guidePage(rec, ctx) {
  const { schemas, source, tier } = ctx;
  const schema = schemas['medication-guide'];
  const d = rec.data;
  const drug = d.drug ? await source.byPath(d.drug) : null;
  const isi = drug?.data?.safetyInfo ? await source.byPath(drug.data.safetyInfo) : null;
  return {
    title: d.title,
    body: `<main class="page doc" data-sc-record="${esc(rec.path)}" data-sc-schema="medication-guide">
      <p class="eyebrow">Medication guide · effective ${field('effectiveDate', 'text', esc(d.effectiveDate))}</p>
      <h1>${field('title', 'text', esc(d.title))}</h1>
      <p class="for">For ${reference('drug', 'link', d.drug, recordLink(drug, tier))}</p>
      ${richSection(schema, d, 'mostImportant', 'boxed')}
      ${['whatIsIt', 'howToTake', 'sideEffects'].map((k) => richSection(schema, d, k)).join('')}
      ${isiTray(isi, schemas, tier)}
    </main>`,
  };
}

async function providerPage(rec, ctx) {
  const { schemas, source, tier } = ctx;
  const schema = schemas.provider;
  const d = rec.data;
  const [taxonomy, drugs] = await Promise.all([
    source.taxonomy(),
    Promise.all((d.prescribes ?? []).map((p) => source.byPath(p))),
  ]);
  const isis = await Promise.all(drugs.map((drug) => (drug?.data?.safetyInfo ? source.byPath(drug.data.safetyInfo) : null)));
  const locations = (d.locations ?? []).map((l) => `<li class="location"><strong>${esc(l.name)}</strong><br>${esc(l.streetAddress)}<br>${esc(l.city)}, ${esc(l.region)} ${esc(l.postalCode)}${l.telephone ? `<br><a href="tel:${esc(l.telephone)}">${esc(l.telephone)}</a>` : ''}</li>`).join('');
  return {
    title: `${d.name}, ${d.credentials}`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Physician',
      name: `${d.name}${d.credentials ? `, ${d.credentials}` : ''}`,
      medicalSpecialty: (d.specialties ?? []).map((id) => taxonomy.get(id)?.title ?? id),
      isAcceptingNewPatients: d.acceptingNewPatients === true,
      availableLanguage: d.languages ?? [],
      address: (d.locations ?? []).map((l) => ({
        '@type': 'PostalAddress', streetAddress: l.streetAddress, addressLocality: l.city, addressRegion: l.region, postalCode: l.postalCode, telephone: l.telephone,
      })),
    },
    body: `<main class="page provider" data-sc-record="${esc(rec.path)}" data-sc-schema="provider">
      <section class="hero">
        ${asset('photo', d.photo, d.name)}
        <div class="intro">
          <h1>${field('name', 'text', esc(d.name))}<span class="credentials">, ${field('credentials', 'text', esc(d.credentials))}</span></h1>
          ${field('specialties', 'tags', tagChips(d.specialties, taxonomy), { tag: 'div', cls: 'tags' })}
          <p>${field('acceptingNewPatients', 'boolean', d.acceptingNewPatients ? 'Accepting new patients' : 'Not accepting new patients', { cls: 'pill' })}
            · Speaks ${field('languages', 'list', esc((d.languages ?? []).join(', ')))}</p>
          ${field('bio', 'html', richText(d.bio), { tag: 'div', cls: 'rich' })}
        </div>
      </section>
      <section class="block"><h2>${esc(titleOf(schema, 'locations'))}</h2><ul class="locations">${locations}</ul></section>
      <section class="block"><h2>${esc(titleOf(schema, 'prescribes'))}</h2>
        <ul class="treatments">${drugs.map((drug, i) => `<li>${recordLink(drug, tier)}${isis[i]?.data?.boxedWarning ? `<div class="rich boxed small">${richText(isis[i].data.boxedWarning)}</div>` : ''}</li>`).join('')}</ul>
      </section>
    </main>`,
  };
}

/**
 * A landing page: built section by section on the page, in SC Studio. Its model fixes the parts
 * that can't move (title, the drug, the ISI, which is required); the sections between are free.
 */
async function landingPage(rec, ctx) {
  const { schemas, source, tier } = ctx;
  const schema = schemas['landing-page'];
  const d = rec.data;
  const [drug, isi] = await Promise.all([
    d.drug ? source.byPath(d.drug) : null,
    d.safetyInfo ? source.byPath(d.safetyInfo) : null,
  ]);
  return {
    title: d.title,
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: d.title },
    body: `<main class="page landing" data-sc-record="${esc(rec.path)}" data-sc-schema="landing-page">
      <section class="landing-hero">
        <p class="eyebrow">${reference('drug', 'link', d.drug, recordLink(drug, tier))}</p>
        <h1>${field('title', 'text', esc(d.title))}</h1>
        ${field('intro', 'text', esc(d.intro), { tag: 'p', cls: 'lede' })}
      </section>
      ${field('sections', 'sections', sections(d.sections), { tag: 'section', cls: 'sections', attrs: ` data-sc-variants="${esc(JSON.stringify(variantTitles(schema, 'sections')))}"` })}
      ${reference('safetyInfo', 'isi', d.safetyInfo, isiTray(isi, schemas, tier))}
    </main>`,
  };
}

const PAGES = {
  drug: drugPage, 'safety-info': safetyInfoPage, 'medication-guide': guidePage, provider: providerPage, 'landing-page': landingPage,
};
/**
 * Models that are pages on the site. Others (an ISI) are previewed on the pages that use them,
 * as Contentful gives preview URLs to page content types only and reaches the rest through them.
 */
export const PAGE_MODELS = Object.freeze(['drug', 'provider', 'medication-guide', 'landing-page']);

/** The bar above a record shown on a page that uses it: which page, and the others to switch to. */
function contextBar(rec, host, others, tier) {
  const name = esc(nameOf(rec));
  const switchTo = others.map((o) => `<a href="/view${esc(rec.path)}?tier=${esc(tier)}&amp;context=page&amp;via=${encodeURIComponent(o.path)}">${esc(nameOf(o.rec))}</a>`).join(' · ');
  return `<div class="context-bar">Previewing <strong>${name}</strong> where it's used: on <strong>${esc(nameOf(host))}</strong>${switchTo ? `. Also on: ${switchTo}` : ''}</div>`;
}

function shell({ title, body, jsonLd, tier, taxonomy }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  ${tier === 'preview' ? '<meta name="robots" content="noindex">' : ''}
  <link rel="stylesheet" href="/view.css">
  ${jsonLd ? `<script type="application/ld+json">${scriptJson(jsonLd)}</script>` : ''}
  <script type="application/json" id="sc-taxonomy">${scriptJson(Object.fromEntries([...(taxonomy ?? new Map())].map(([id, t]) => [id, t.title])))}</script>
  <script src="/view.js" defer></script>
</head>
<body data-tier="${esc(tier)}">
  <header class="site"><a href="/view/drugs/corvanta?tier=${esc(tier)}">Demo Pharma</a><span class="demo">Fictional products and people, for demonstration only</span></header>
  ${body}
</body>
</html>`;
}

/**
 * The page for one record: { status, html }. `embed` ('isi' or 'link') returns only that block
 * for the record, so live drafts can swap a reference without reloading the page.
 */
export async function renderRecord({
  path, tier = 'live', embed = null, context = null, via = null, schemas, source,
}) {
  const rec = await source.byPath(path);
  // a record that isn't a page, in context: the page that uses it, with the record in place
  if (context === 'page' && rec && !PAGE_MODELS.includes(rec.schemaName)) {
    const users = (await source.referrers(rec.path)).filter((r) => PAGE_MODELS.includes(r.schemaName));
    const pages = (await Promise.all(users.map(async (u) => ({ path: u.path, rec: await source.byPath(u.path) })))).filter((p) => p.rec);
    const host = pages.find((p) => p.path === via) ?? pages[0];
    if (host) {
      const page = await PAGES[host.rec.schemaName](host.rec, { schemas, source, tier });
      const bar = contextBar(rec, host.rec, pages.filter((p) => p !== host), tier);
      return { status: 200, html: shell({ ...page, body: `${bar}${page.body}`, tier, taxonomy: await source.taxonomy() }) };
    }
  }
  if (embed) {
    if (embed === 'isi') return { status: rec ? 200 : 404, html: isiTray(rec, schemas, tier) };
    return { status: rec ? 200 : 404, html: recordLink(rec, tier) };
  }
  if (!rec || !PAGES[rec.schemaName]) {
    return {
      status: 404,
      html: shell({ title: 'Not found', tier, body: `<main class="page doc"><h1>Not found</h1><p>No published record at ${esc(path)} on the ${esc(tier)} tier.</p></main>` }),
    };
  }
  const page = await PAGES[rec.schemaName](rec, { schemas, source, tier });
  return { status: 200, html: shell({ ...page, tier, taxonomy: await source.taxonomy() }) };
}
