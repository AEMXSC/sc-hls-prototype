/*
 * The prototype's schema annotations (docs/annotations.md), read from plain JSON Schema.
 * Pure: no network, no DOM. Used by the validator, the GraphQL service and the tests.
 */

export const GOVERNANCE_ROOT = '/.governance';

/** The governance record that belongs beside a content record. */
export const governancePath = (path) => `${GOVERNANCE_ROOT}${path}`;

/** A `$ref: '#/$defs/x'` resolved against the root schema, else the node itself. */
export function deref(root, node) {
  const ref = node?.$ref;
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return node;
  const target = ref.slice(2).split('/').reduce((n, key) => n?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], root);
  return target ? { ...target, ...Object.fromEntries(Object.entries(node).filter(([k]) => k !== '$ref')) } : node;
}

/** What a node is, beyond its JSON type: asset, reference, tags, or plain. */
export function semanticOf(node) {
  const kind = node?.['x-semantic-type'];
  if (kind === 'asset') return { kind: 'asset', types: node['x-asset']?.types ?? [] };
  if (kind === 'reference') return { kind: 'reference', schemas: node['x-reference']?.schemas ?? [] };
  if (kind === 'tags') {
    const tax = node['x-taxonomy'] ?? {};
    return { kind: 'tags', taxonomy: tax.path ?? '/taxonomy', category: tax.category ?? null };
  }
  return { kind: 'plain' };
}

/**
 * Every annotated field of a schema, with its place in the data. Array items are `*`:
 *   [{ path: ['prescribes', '*'], kind: 'reference', schemas: ['drug'], translatable, unique }]
 */
export function annotatedFields(schema) {
  const out = [];
  const seen = new Set();
  const walk = (raw, path) => {
    const node = deref(schema, raw);
    if (!node || typeof node !== 'object') return;
    const sem = semanticOf(node);
    const translatable = node['x-translatable'] === true;
    const unique = node['x-unique'] === true;
    if (sem.kind !== 'plain' || translatable || unique) out.push({ path, ...sem, translatable, unique });
    if (sem.kind === 'tags') return; // its items are the tag ids
    // a list entry that is one of several components (oneOf, David's engine): each one's fields
    if (Array.isArray(node.oneOf)) {
      node.oneOf.forEach((variant) => walk(variant, path));
      return;
    }
    if (node.type === 'object') {
      // a component used in several places is walked once per place, never recursively
      const key = raw?.$ref ? `${raw.$ref}@${path.join('/')}` : null;
      if (key && seen.has(key)) return;
      if (key) seen.add(key);
      Object.entries(node.properties ?? {}).forEach(([name, child]) => walk(child, [...path, name]));
    } else if (node.type === 'array') walk(node.items, [...path, '*']);
  };
  walk(schema, []);
  return out;
}

/** Every value at a field path in a record's data, with the concrete path it was found at. */
export function valuesAt(data, path) {
  let found = [{ at: [], value: data }];
  path.forEach((step) => {
    found = found.flatMap(({ at, value }) => {
      if (step === '*') return Array.isArray(value) ? value.map((v, i) => ({ at: [...at, i], value: v })) : [];
      return value && typeof value === 'object' && step in value ? [{ at: [...at, step], value: value[step] }] : [];
    });
  });
  return found;
}

const present = (v) => v !== undefined && v !== null && v !== '';

/**
 * Who points at whom: target path → [{ path, schemaName, field }]. With it, "which pages use
 * this ISI?" is a lookup: the impact of a label change before it is published.
 */
export function referencedBy(records, schemas) {
  const graph = new Map();
  records.forEach((rec) => {
    const schemaName = rec.doc.metadata?.schemaName;
    const schema = schemas[schemaName];
    if (!schema) return;
    annotatedFields(schema).filter((f) => f.kind === 'reference').forEach((field) => {
      valuesAt(rec.doc.data, field.path).filter(({ value }) => present(value)).forEach(({ value }) => {
        if (!graph.has(value)) graph.set(value, []);
        graph.get(value).push({ path: rec.path, schemaName, field: field.path.filter((s) => s !== '*').join('.') });
      });
    });
  });
  return graph;
}

/** Schemas that other schemas name as their governance schema: not content, never queried as such. */
export const governanceSchemas = (schemas) => new Set(Object.values(schemas).map((s) => s['x-governance']).filter(Boolean));
const pointer = (at) => `/${at.join('/')}`;

/**
 * Checks across records that no single record can check by itself:
 *   - a reference points at an existing record of an allowed schema
 *   - a unique value isn't used by another record of the same schema
 *   - a tag exists in the taxonomy, in the field's category
 * records: [{ path, doc: { metadata: { schemaName }, data } }]; taxonomy: [{ tag, category, title }]
 * → [{ path, pointer, code, message }]
 */
export function checkRecords(records, schemas, taxonomy = []) {
  const problems = [];
  const byPath = new Map(records.map((r) => [r.path, r]));
  const tags = new Map(taxonomy.map((t) => [t.tag, t]));
  const used = new Map(); // `${schema} ${field} ${value}` → first record path

  records.forEach((rec) => {
    const schemaName = rec.doc.metadata?.schemaName;
    const schema = schemas[schemaName];
    if (!schema) return;
    annotatedFields(schema).forEach((field) => {
      valuesAt(rec.doc.data, field.path).filter(({ value }) => present(value)).forEach(({ at, value }) => {
        const report = (code, message) => problems.push({ path: rec.path, pointer: pointer(at), code, message });
        if (field.kind === 'reference') {
          const target = byPath.get(value);
          if (!target) report('reference-missing', `${value} doesn't exist.`);
          else if (field.schemas.length && !field.schemas.includes(target.doc.metadata?.schemaName)) {
            report('reference-schema', `${value} is a ${target.doc.metadata?.schemaName}; this field takes ${field.schemas.join(' or ')}.`);
          }
        }
        if (field.kind === 'tags') {
          (Array.isArray(value) ? value : []).forEach((tag, i) => {
            const known = tags.get(tag);
            const at2 = pointer([...at, i]);
            if (!known) problems.push({ path: rec.path, pointer: at2, code: 'tag-unknown', message: `${tag} isn't in the taxonomy.` });
            else if (field.category && known.category !== field.category) {
              problems.push({ path: rec.path, pointer: at2, code: 'tag-category', message: `${tag} isn't a ${field.category} tag.` });
            }
          });
        }
        if (field.unique) {
          const key = `${schemaName} ${field.path.join('/')} ${value}`;
          const first = used.get(key);
          if (first) report('not-unique', `${value} is already used by ${first}.`);
          else used.set(key, rec.path);
        }
      });
    });
  });
  return problems;
}
