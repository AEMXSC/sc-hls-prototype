/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */

import { appendPointer } from './pointer.js';
import { variantIndex } from './union.js';

function objectValue(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) { return value; }
  return {};
}

function buildNode({
  definition, pointer, value, byPointer,
}) {
  if (definition.kind === 'union') {
    const index = variantIndex(definition, value);
    const choices = definition.variants.map((variant) => variant.label);
    if (index < 0) {
      const node = {
        key: definition.key,
        kind: 'union',
        pointer,
        label: definition.label,
        required: definition.required,
        readonly: definition.readonly,
        value,
        variants: choices,
        variantIndex: -1,
      };
      byPointer[pointer] = node;
      return node;
    }
    const node = buildNode({
      definition: definition.variants[index], pointer, value, byPointer,
    });
    node.variants = choices;
    node.variantIndex = index;
    node.unionLabel = definition.label;
    node.readonly = node.readonly || definition.readonly;
    return node;
  }
  const base = {
    key: definition.key,
    kind: definition.kind,
    pointer,
    label: definition.label,
    required: !!definition.required,
    readonly: !!definition.readonly,
    defaultValue: definition.defaultValue,
    validation: definition.validation ?? {},
    value,
  };

  if (definition.unsupported) { base.unsupported = definition.unsupported; }
  if (definition.unsupportedComposition) {
    base.unsupportedComposition = definition.unsupportedComposition;
  }
  if (Array.isArray(definition.enumValues)) { base.enumValues = definition.enumValues; }
  if (definition.semanticType) { base.semanticType = definition.semanticType; }
  if (definition.format) { base.format = definition.format; }
  if (definition.description !== undefined) { base.description = definition.description; }

  let node;

  if (definition.kind === 'object') {
    const objValue = objectValue(value);
    const children = (definition.children ?? []).map((childDef) => {
      const childPointer = appendPointer({ pointer, segment: childDef.key });
      return buildNode({
        definition: childDef,
        pointer: childPointer,
        value: objValue[childDef.key],
        byPointer,
      });
    });
    node = { ...base, children, additionalProperties: definition.additionalProperties };
  } else if (definition.kind === 'array') {
    const arrValue = Array.isArray(value) ? value : [];
    const items = arrValue.map((itemValue, index) => {
      const itemPointer = appendPointer({ pointer, segment: index });
      return buildNode({
        definition: definition.item,
        pointer: itemPointer,
        value: itemValue,
        byPointer,
      });
    });

    node = {
      ...base,
      minItems: definition.minItems,
      maxItems: definition.maxItems,
      itemLabel: definition.item?.label ?? '',
      itemVariants: definition.item?.kind === 'union'
        ? definition.item.variants.map((variant) => variant.label) : undefined,
      items,
    };
  } else {
    node = base;
  }

  byPointer[pointer] = node;
  return node;
}

// Contract: `document` is owned by buildModel after this call. Callers must pass
// a fresh object (mutate.js / parseDocument both deep-clone before passing in),
// otherwise their reference would alias with the model's stored document.
//
// `byPointer` is a plain object — `byPointer[pointer]` is the O(1) lookup.
// Plain object (not Map) so the state snapshot is JSON-serializable end-to-end:
// `JSON.stringify(state)` works without custom replacers, and the same shape
// reaches consumers in any runtime.
export function buildModel({ definition, document }) {
  if (!definition) { return null; }

  const normalizedDoc = document ?? {};
  const rootValue = normalizedDoc?.data ?? {};
  const byPointer = {};

  const root = buildNode({
    definition,
    pointer: '/data',
    value: rootValue,
    byPointer,
  });

  return { root, byPointer, document: normalizedDoc };
}

export function nodeAt({ model, pointer }) {
  return model?.byPointer?.[pointer] ?? null;
}
