import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schemaFromHtml } from '../lib/da-schemas.mjs';

// the HLS drug model's sections as saved on 2026-11-29, in a DA schema document
const saved = {
  type: 'object',
  properties: {
    sections: {
      type: 'array',
      items: { type: 'object', title: 'Section', 'x-polymorphic': { discriminator: 'type', variants: [{ $ref: '#/$defs/stat' }] } },
    },
  },
  $defs: { stat: { type: 'object', title: 'Stat', properties: { type: { type: 'string', enum: ['stat'] } } } },
};
const html = `<body><main><pre><code>${JSON.stringify(saved).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')}</code></pre></main></body>`;

test('a model saved with x-polymorphic reads as oneOf, for pages and GraphQL', () => {
  const schema = schemaFromHtml(html);
  assert.deepEqual(schema.properties.sections.items, { title: 'Section', oneOf: [{ $ref: '#/$defs/stat' }] });
  assert.equal(schema.$defs.stat.properties.type.const, 'stat');
});
