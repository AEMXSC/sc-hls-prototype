# sc-engine: David Nuescheler's structured content engine

A copy of the state engine from David's structured content editor (aemsites/sc-editor,
`editor/state-engine/`, as served at main--sc-editor--aemsites.aem.live, November 2026). It is
a fork of the SC SDK engine (@adobe/da-sc-sdk) with the same API, plus:

- `oneOf` with `const` discriminators: a field or list entry that is one of several models,
  chosen by the author (`selectVariant(pointer, index)`, `addItem(pointer, variantIndex)`).
  AEM Content Fragments call this a Composite with several models.

SC Studio and SC Model Editor use it only for models with `oneOf`; every other model keeps the
SC SDK. One change here, marked in `schema.js`: the SDK's `rich-text` semantic type is known.
