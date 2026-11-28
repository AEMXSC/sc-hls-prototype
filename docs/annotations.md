# Proposal: Content Fragment features as Structured Content schema annotations

Structured Content schemas can't say "this string is an asset", "this string points to a Drug
record", "this field must be unique" or "this metadata isn't content". Content Fragment models
can. This prototype adds those as `x-` keywords in the same schema files both schema editors
read (`/.da/forms/schemas/<name>.html`).

The SC SDK ignores `x-` keywords it doesn't know ([schema spec §3](https://github.com/adobe/da-sc-sdk/blob/main/docs/schema-spec.md)),
so an annotated schema still validates, still opens in both editors, and its records are
stored and delivered exactly as before. Only the tools that know a keyword use it.

| Content Fragment model | Annotation | On | Value stored |
|---|---|---|---|
| Content Reference | `"x-semantic-type": "asset"`, optional `"x-asset": { "types": ["image"] }` | `string` | the asset's delivery URL |
| Fragment Reference (allowed models) | `"x-semantic-type": "reference"`, `"x-reference": { "schemas": ["drug"] }` | `string` | the record's path, e.g. `/drugs/corvanta` |
| Fragment Reference, multiple | the same, on the `items` of an `array` | `array` | a list of paths |
| Tags | `"x-semantic-type": "tags"`, `"x-taxonomy": { "path": "/taxonomy", "category": "therapeutic-area" }` | `array` of `string` | tag ids from the taxonomy sheet |
| Translatable | `"x-translatable": true` | `string` | unchanged |
| Unique | `"x-unique": true` | `string`, `number`, `integer` | unchanged; no other record of the schema may hold the same value |
| Asset metadata schema (`jcr:content/metadata`) | `"x-governance": "<schema name>"` | the schema root | a separate record, see below |

## Governance metadata

A content schema names a governance schema at its root:

```json
{ "type": "object", "title": "Drug", "x-governance": "hls-governance", "properties": { … } }
```

The governance schema is an ordinary schema (owner, MLR status, job code, expiry…). A record's
governance values are an ordinary record of that schema, stored beside it under `/.governance`:

| Content record | Governance record |
|---|---|
| `/drugs/corvanta` | `/.governance/drugs/corvanta` |

- **Never delivered.** Governance records are saved to source only, never previewed or published,
  so they are in no public JSON, page or index. The content record's JSON is unchanged.
- **Separate from content,** as Kozma's thread asks: the content schema stays the delivery
  contract; governance has its own schema and its own lifecycle (an MLR approval can change
  without republishing the content).
- **Readable by tools that are signed in:** the GraphQL prototype returns `governance` only when
  the request carries the caller's own IMS token, which it passes to DA, never stores.

## What each tool does with them

| Tool | Uses |
|---|---|
| Schema editor (Kozma's, extended) | Asset, Record reference and Tags in the palette; Translatable, Unique and Governance settings |
| SC Studio | asset picker, record picker limited to the allowed schemas, tag picker, uniqueness check, Governance tab |
| GraphQL prototype | typed fields per schema; references resolved into the linked record; tags with titles; `governance` for signed-in callers |
