/*
 * JSON Schemas (with the prototype's annotations) → an executable GraphQL schema, in the shape
 * of AEM's Content Fragment GraphQL: a type per schema, `<name>ByPath` and `<name>List` queries,
 * references resolved into the linked record, `_referencedBy` for the reverse.
 *
 * Pure: resolvers reach data only through `context.source` (lib/source.mjs in production, an
 * in-memory source in the tests):
 *   all() → [{ path, schemaName, data }]      byPath(path) → record | null
 *   search(schemaName, text) → Set<path>      taxonomy() → Map<tag, { tag, title, category }>
 *   referrers(path) → [{ path, schemaName, field }]
 *   governance(path) → data | null, throws for callers who aren't signed in
 */
import {
  GraphQLBoolean, GraphQLEnumType, GraphQLFloat, GraphQLID, GraphQLInputObjectType, GraphQLInt,
  GraphQLInterfaceType, GraphQLList, GraphQLNonNull, GraphQLObjectType, GraphQLScalarType,
  GraphQLSchema, GraphQLString, GraphQLUnionType,
} from 'graphql';
import { deref, governanceSchemas, semanticOf } from './annotations.mjs';

const words = (s) => String(s).split(/[^a-zA-Z0-9]+/).filter(Boolean);
export const pascal = (s) => words(s).map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Unnamed';
const camel = (s) => {
  const p = pascal(s);
  const name = p[0].toLowerCase() + p.slice(1);
  return /^[_a-zA-Z]/.test(name) ? name : `_${name}`;
};
const enumName = (v) => {
  const n = String(v).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return !n || /^[0-9]/.test(n) ? `_${n}` : n;
};
const ENTITIES = {
  '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
};
export const plaintext = (html) => String(html ?? '')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|li|h[1-6]|blockquote)>/gi, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m])
  .replace(/\n{2,}/g, '\n')
  .trim();

const DateScalar = new GraphQLScalarType({
  name: 'Date', description: 'A date, time or date-time as stored: ISO 8601 text.', serialize: String,
});
const RichText = new GraphQLObjectType({
  name: 'RichText',
  description: 'Formatted text, as Content Fragment multi-line text: the stored HTML or plain text.',
  fields: {
    html: { type: GraphQLString, resolve: (v) => v.html },
    plaintext: { type: GraphQLString, resolve: (v) => plaintext(v.html) },
  },
});
const Asset = new GraphQLObjectType({
  name: 'Asset',
  description: 'An asset reference (Content Reference): its delivery URL and what can be read from it.',
  fields: {
    url: { type: new GraphQLNonNull(GraphQLString) },
    name: { type: GraphQLString },
    mimeType: { type: GraphQLString },
  },
});
const MIME = {
  avif: 'image/avif', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', pdf: 'application/pdf', mp4: 'video/mp4',
};
export function assetOf(url) {
  try {
    const { pathname } = new URL(url);
    // the asset's own name, not its rendition (…/x.jpg/jcr:content/renditions/…)
    const file = (/^(.*?\/[^/]+\.[a-z0-9]+)\/(?:jcr:content|_jcr_content)\//i.exec(pathname)?.[1] ?? pathname).split('/').pop();
    const name = decodeURIComponent(file ?? '');
    return { url, name, mimeType: MIME[name.split('.').pop()?.toLowerCase()] ?? null };
  } catch {
    return { url, name: null, mimeType: null };
  }
}
const Tag = new GraphQLObjectType({
  name: 'Tag',
  description: 'A tag from the site taxonomy (/taxonomy), as AEM tags: namespace:id with a title.',
  fields: {
    id: { type: new GraphQLNonNull(GraphQLID) },
    title: { type: GraphQLString },
    category: { type: GraphQLString },
  },
});

const notes = (node) => [
  node.description,
  node['x-translatable'] === true ? 'Translatable.' : '',
  node['x-unique'] === true ? 'Unique across records of this schema.' : '',
].filter(Boolean).join(' ') || undefined;

export function buildGraphQLSchema(schemas) {
  const governance = governanceSchemas(schemas);
  const contentNames = Object.keys(schemas).filter((n) => !governance.has(n)).sort();
  const used = new Set(['Query', 'Record', 'Referrer', 'RichText', 'Asset', 'Tag', 'Date']);
  const claim = (name) => {
    let n = name;
    for (let i = 2; used.has(n); i += 1) n = `${name}${i}`;
    used.add(n);
    return n;
  };
  const recordTypes = new Map(); // schema name → type
  const defTypes = new Map(); // `${schema}#${ref}` → type
  const enums = new Map();

  const Referrer = new GraphQLObjectType({
    name: 'Referrer',
    description: 'A record that references this one, and the field it does so in.',
    fields: () => ({
      field: { type: new GraphQLNonNull(GraphQLString) },
      record: { type: RecordInterface, resolve: (r, _, ctx) => ctx.source.byPath(r.path) },
    }),
  });
  const commonFields = () => ({
    _path: { type: new GraphQLNonNull(GraphQLID), description: 'The record\'s path in the site.', resolve: (rec) => rec.path },
    _schema: { type: new GraphQLNonNull(GraphQLString), description: 'The JSON Schema the record follows.', resolve: (rec) => rec.schemaName },
    _referencedBy: {
      type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(Referrer))),
      description: 'Published records that reference this one, e.g. every drug and page using an ISI.',
      resolve: async (rec, _, ctx) => (await ctx.source.referrers(rec.path)) ?? [],
    },
  });
  const RecordInterface = new GraphQLInterfaceType({
    name: 'Record',
    description: 'Any published record.',
    fields: commonFields,
    resolveType: (rec) => recordTypes.get(rec.schemaName)?.name,
  });

  function enumType(values, hint) {
    const key = JSON.stringify(values);
    if (!enums.has(key)) {
      const names = new Set();
      enums.set(key, new GraphQLEnumType({
        name: claim(hint),
        values: Object.fromEntries(values.map((v) => {
          let n = enumName(v);
          while (names.has(n)) n = `${n}_`;
          names.add(n);
          return [n, { value: v, description: String(v) }];
        })),
      }));
    }
    return enums.get(key);
  }

  function referenceType(sem, hint) {
    const targets = sem.schemas.filter((s) => recordTypes.has(s));
    if (targets.length === 1) return recordTypes.get(targets[0]);
    if (targets.length > 1) {
      return new GraphQLUnionType({ name: claim(`${hint}Target`), types: () => targets.map((t) => recordTypes.get(t)) });
    }
    return RecordInterface;
  }

  /** The GraphQL type of one schema node. `root` resolves its $refs; `hint` names new types. */
  /** The const that tells a component apart in a list with several models (David's engine). */
  const discriminator = (root, raw) => Object.entries(deref(root, raw)?.properties ?? {})
    .map(([key, prop]) => [key, deref(root, prop)?.const])
    .find(([, value]) => typeof value === 'string');

  function outputType(root, rootName, raw, hint) {
    const node = deref(root, raw);
    if (Array.isArray(node?.oneOf)) {
      // one of several components: a GraphQL union, told apart by each component's const
      const variants = node.oneOf.map((v) => ({
        type: outputType(root, rootName, v, `${hint}${pascal(v.$ref?.split('/').pop() ?? 'Option')}`),
        key: discriminator(root, v),
      })).filter((v) => v.type instanceof GraphQLObjectType);
      return new GraphQLUnionType({
        name: claim(hint),
        description: node.title,
        types: () => variants.map((v) => v.type),
        resolveType: (value) => variants.find((v) => v.key && value?.[v.key[0]] === v.key[1])?.type.name,
      });
    }
    const sem = semanticOf(node);
    if (sem.kind === 'asset') return Asset;
    if (sem.kind === 'reference') return referenceType(sem, hint);
    if (sem.kind === 'tags') return new GraphQLList(Tag);
    if (node.type === 'array') {
      const itemHint = raw?.items?.$ref ? hint : `${hint}Item`;
      return new GraphQLList(outputType(root, rootName, node.items, itemHint));
    }
    if (node.type === 'object') {
      const ref = raw?.$ref;
      const key = ref ? `${rootName}#${ref}` : null;
      if (key && defTypes.has(key)) return defTypes.get(key);
      const type = new GraphQLObjectType({
        name: claim(ref ? `${pascal(rootName)}${pascal(ref.split('/').pop())}` : hint),
        description: node.title,
        fields: () => objectFields(root, rootName, node, hint, (o) => o),
      });
      if (key) defTypes.set(key, type);
      return type;
    }
    if (node.type === 'string' && Array.isArray(node.enum)) return enumType(node.enum, hint);
    if (node.type === 'string' && node['x-semantic-type'] === 'rich-text') return RichText;
    if (node.type === 'string' && ['date', 'time', 'date-time'].includes(node.format)) return DateScalar;
    if (node.type === 'number') return GraphQLFloat;
    if (node.type === 'integer') return GraphQLInt;
    if (node.type === 'boolean') return GraphQLBoolean;
    return GraphQLString;
  }

  /** A stored value as its GraphQL type expects it: references become records, tags rows. */
  async function convert(root, raw, value, ctx) {
    const node = deref(root, raw);
    if (value === undefined || value === null || value === '') return null;
    const sem = semanticOf(node);
    if (sem.kind === 'asset') return assetOf(value);
    if (sem.kind === 'reference') {
      const rec = await ctx.source.byPath(value);
      // a reference to a record of a schema this field doesn't allow is left out, not mis-typed
      return rec && (!sem.schemas.length || sem.schemas.includes(rec.schemaName)) ? rec : null;
    }
    if (sem.kind === 'tags') {
      const tax = await ctx.source.taxonomy();
      return (Array.isArray(value) ? value : []).map((id) => ({ id, title: tax.get(id)?.title ?? null, category: tax.get(id)?.category ?? null }));
    }
    if (node.type === 'array') return Promise.all((Array.isArray(value) ? value : []).map((v) => convert(root, node.items, v, ctx)));
    if (node.type === 'string' && node['x-semantic-type'] === 'rich-text') return { html: value };
    return value;
  }

  function objectFields(root, rootName, node, hint, dataOf) {
    return Object.fromEntries(Object.entries(node.properties ?? {}).map(([key, child]) => [camel(key), {
      type: outputType(root, rootName, child, `${hint}${pascal(key)}`),
      description: notes(deref(root, child)),
      resolve: (parent, _, ctx) => convert(root, child, dataOf(parent)?.[key], ctx),
    }]));
  }

  // record types first (references between them are lazy), then their filters and queries
  contentNames.forEach((name) => {
    const schema = schemas[name];
    const govName = schema['x-governance'];
    const govSchema = govName && schemas[govName];
    recordTypes.set(name, new GraphQLObjectType({
      name: claim(pascal(name)),
      description: schema.description ?? schema.title,
      interfaces: [RecordInterface],
      fields: () => ({
        ...commonFields(),
        ...objectFields(schema, name, schema, pascal(name), (rec) => rec.data),
        ...(govSchema ? {
          _governance: {
            type: governanceType(govName),
            description: `Governance metadata (${govSchema.title}), kept beside the record and never delivered. Signed-in callers only.`,
            resolve: (rec, _, ctx) => ctx.source.governance(rec.path),
          },
        } : {}),
      }),
    }));
  });
  const govTypes = new Map();
  function governanceType(name) {
    if (!govTypes.has(name)) {
      const schema = schemas[name];
      govTypes.set(name, new GraphQLObjectType({
        name: claim(pascal(name)),
        description: schema.description,
        fields: () => objectFields(schema, name, schema, pascal(name), (o) => o),
      }));
    }
    return govTypes.get(name);
  }

  /** Equality filters on the top-level fields that have one value to compare. */
  function filterInput(name) {
    const schema = schemas[name];
    const keys = {};
    const fields = {};
    Object.entries(schema.properties ?? {}).forEach(([key, raw]) => {
      const node = deref(schema, raw);
      const sem = semanticOf(node);
      let type = null;
      if (sem.kind === 'reference' || sem.kind === 'tags') type = GraphQLString;
      else if (node.type === 'string' && Array.isArray(node.enum)) type = enumType(node.enum, `${pascal(name)}${pascal(key)}`);
      else if (node.type === 'string' && sem.kind === 'plain' && node['x-semantic-type'] !== 'rich-text') type = GraphQLString;
      else if (node.type === 'number') type = GraphQLFloat;
      else if (node.type === 'integer') type = GraphQLInt;
      else if (node.type === 'boolean') type = GraphQLBoolean;
      else if (node.type === 'array' && deref(schema, node.items)?.type === 'string') type = GraphQLString; // contains
      if (!type) return;
      keys[camel(key)] = key;
      fields[camel(key)] = { type, description: node.type === 'array' ? 'Contains this value.' : 'Equals this value.' };
    });
    return { keys, type: new GraphQLInputObjectType({ name: claim(`${pascal(name)}Filter`), fields }) };
  }

  const query = {};
  contentNames.forEach((name) => {
    const type = recordTypes.get(name);
    const filter = filterInput(name);
    const results = new GraphQLObjectType({
      name: claim(`${type.name}Results`),
      fields: {
        total: { type: new GraphQLNonNull(GraphQLInt) },
        items: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(type))) },
      },
    });
    query[`${camel(name)}ByPath`] = {
      type,
      args: { _path: { type: new GraphQLNonNull(GraphQLString) } },
      resolve: async (_, { _path }, ctx) => {
        const rec = await ctx.source.byPath(_path);
        return rec?.schemaName === name ? rec : null;
      },
    };
    query[`${camel(name)}List`] = {
      type: new GraphQLNonNull(results),
      args: {
        filter: { type: filter.type },
        search: { type: GraphQLString, description: 'Full text, through the Structured Content API\'s query index.' },
        limit: { type: GraphQLInt, defaultValue: 100 },
        offset: { type: GraphQLInt, defaultValue: 0 },
      },
      resolve: async (_, args, ctx) => {
        let recs = (await ctx.source.all()).filter((r) => r.schemaName === name);
        if (args.search) {
          const hits = await ctx.source.search(name, args.search);
          recs = recs.filter((r) => hits.has(r.path));
        }
        Object.entries(args.filter ?? {}).forEach(([field, want]) => {
          const key = filter.keys[field];
          recs = recs.filter((r) => (Array.isArray(r.data?.[key]) ? r.data[key].includes(want) : r.data?.[key] === want));
        });
        recs.sort((a, b) => a.path.localeCompare(b.path));
        return { total: recs.length, items: recs.slice(args.offset, args.offset + args.limit) };
      },
    };
  });
  query.record = {
    type: RecordInterface,
    description: 'Any record by its path, whatever its schema.',
    args: { _path: { type: new GraphQLNonNull(GraphQLString) } },
    resolve: (_, { _path }, ctx) => ctx.source.byPath(_path),
  };

  return new GraphQLSchema({
    query: new GraphQLObjectType({ name: 'Query', fields: query }),
    types: [...recordTypes.values()],
  });
}
