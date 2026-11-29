# Content Fragment features for Structured Content: a working prototype

Live at https://sc-hls-prototype.vercel.app (GraphiQL) and `/view/<record path>` (record pages).
Vercel deploys `main` on every push; pull requests get a preview deployment.

What Structured Content needs to replace Content Fragments for regulated, headless content,
built on what already exists rather than beside it:

- **David's** Structured Content API (index, full-text search, source reads) is the data layer.
- **Kozma's** Schema Editor is the base of **SC Model Editor**, extended in his own structure.
- **David's** editor brings what it does better: lists with several models (his engine's `oneOf`),
  his Image type and his HTML rich text, in SC Model Editor, SC Studio, GraphQL and the pages.
- **SC Studio** gets the authoring side.
- No product code changed: da.live apps plus one small service, the way David built his.

The features are `x-` keywords in the schema files both schema editors already share. The SC SDK
ignores them, so nothing breaks anywhere. The proposal is [docs/annotations.md](docs/annotations.md).

| Content Fragment feature | Prototype |
|---|---|
| Content Reference | asset field: AEM Assets card in Studio, `Asset { url name mimeType }` in GraphQL |
| Fragment Reference, allowed models | record picker in Studio; GraphQL returns the linked record, typed |
| Tags | tag picker from a taxonomy sheet; `[Tag { id title category }]` in GraphQL |
| Translatable, Unique | badge and duplicate warning in Studio; noted in the GraphQL schema |
| Asset metadata schema | **governance** records beside each record, never delivered: Governance tab in Studio, `_governance` in GraphQL for signed-in callers only |
| Composite with several models | David's `oneOf`: the drug page's sections are a Benefit, a Stat or a Quote each; GraphQL union `DrugBenefit | DrugStat | DrugQuote` |
| GraphQL + GraphiQL | typed queries generated from the models, filters, full-text search, `_referencedBy` |

Demo content is fictional life-sciences content on `aemxsc/hls-structured`: drugs, Important
Safety Information, medication guides and providers, modelled on schema.org.

## The demo, in four steps

1. **Model** in SC Model Editor (Content Fragment model editor layout):
   `https://da.live/app/aemxsc/sc-studio/tools/apps/model-editor/model-editor?ref=local#/aemxsc/hls-structured/drug`.
   Show the data types (Fragment Reference, Content Reference, Tags), a Fragment Reference's
   allowed models, Unique on the NDC, and the model's Governance model.
2. **Author** in SC Studio:
   `https://da.live/app/aemxsc/sc-studio/studio?ref=local#/aemxsc/hls-structured/drugs/corvanta`.
   Pick the ISI from a list of ISIs only, tick therapeutic areas, type a duplicate NDC (warning),
   edit rich text in place, then open the **Governance** tab: MLR status, job code, reviewers.
3. **Query** in GraphiQL: https://sc-hls-prototype.vercel.app (public). Four tabs:
   - an ISI through its drug to the medication guide, in one query;
   - cardiologists and their drugs' boxed warnings (tag filter plus a list of references);
   - impact analysis: everything that uses Corvanta;
   - governance, refused without a token.
4. **Prove governance is never delivered**:
   `curl -I https://sc-api.aem.services/live/aemxsc/hls-structured/.governance/drugs/corvanta.json`
   returns 404, and it isn't in the public index.

Steps 1 and 2 run from your machine until the sc-studio branch is pushed. Run `aem up` in
`sc-studio` (branch `feat/schema-annotations`), open the links, and allow Chrome's
"local network" prompt the first time. Step 3 is live for anyone.

## In this repo

| Path | What |
|---|---|
| `docs/annotations.md` | the proposal: keywords, governance storage, what each tool does |
| `content/` | the five models, 8 records, 8 governance records and the taxonomy sheet |
| `lib/annotations.mjs` | reads the annotations: references, tags, unique checks, referenced-by (pure) |
| `lib/graphql.mjs` | models → executable GraphQL schema, Content Fragment GraphQL shape (pure) |
| `lib/source.mjs` | the GraphQL data, from David's API; passes the caller's token for governance only |
| `api/graphql.js`, `public/index.html` | the Vercel function and GraphiQL |
| `lib/pages.mjs`, `api/view.js`, `public/view.js` | record pages: SC Studio's channel, live drafts |
| `vendor/sc-engine/` | David's engine, for models with `oneOf` |
| `scripts/` | `validate` (SC SDK, David's engine for `oneOf`, cross-record checks), `seed`, `dev` (localhost:3002) |

```bash
npm install
npm test            # annotations and GraphQL against the local content
npm run validate    # every model and record through the SC SDK, plus references, unique, tags
npm run seed -- --dry-run
```

SC Studio's and SC Model Editor's changes live in `AEMXSC/sc-studio`, branch
`feat/schema-annotations`. That branch has SC Model Editor's README (what changed in Kozma's
code), 317 unit tests, and Studio's annotation decorator in `annotations.js`.

## Known limits

- The preview index for `hls-structured` isn't built: David's API needs a `/sitemap.json` on preview
  first. Live works; GraphQL reads live.
- No product images in the demo records: the AEM Assets environment has no healthcare images.
  Pick one live in step 2.
- Anonymous GraphQL uses the models bundled at deploy, like a published Content Fragment model.
  Signed-in calls read DA's current copy.
- Records saved in Studio show in GraphQL after **Publish**: it reads the live index.
- Not built: AJO and Target delivery, variations, Tab placeholders, JSON Object.
