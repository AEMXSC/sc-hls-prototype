#!/usr/bin/env node
/**
 * Checks every schema with the SC SDK (the same validateSchema both schema editors run on save)
 * and every record against its schema, so nothing the prototype writes is rejected by DA.
 */
import { validateData as sdkData, validateSchema as sdkSchema } from '@adobe/da-sc-sdk';
import * as david from '../vendor/sc-engine/index.js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkRecords } from '../lib/annotations.mjs';
import {
  CONTENT, loadGovernance, loadRecords, loadSchemas,
} from './lib/content.mjs';

const schemas = await loadSchemas();
// The SC SDK checks every model; a model with oneOf (a list with several models), which the SDK
// doesn't support yet, is checked by David Nuescheler's engine, as SC Studio edits it.
const usesOneOf = (schema) => JSON.stringify(schema).includes('"oneOf"');
const validateSchema = ({ schema }) => (usesOneOf(schema) ? david.validateSchema : sdkSchema)({ schema });
const validateData = ({ schema, data }) => (usesOneOf(schema) ? david.validateData : sdkData)({ schema, data });
let problems = 0;
// { valid, schemaIssues, errors? }: errors is keyed by JSON pointer
const report = (label, { valid, schemaIssues = [], errors = {} }) => {
  if (valid) {
    console.log(`ok   ${label}`);
    return;
  }
  problems += 1;
  const lines = [...schemaIssues.map((i) => JSON.stringify(i)), ...Object.entries(errors).map(([p, e]) => `${p}: ${e.message}`)];
  console.log(`FAIL ${label}\n  ${lines.join('\n  ')}`);
};

for (const [name, schema] of Object.entries(schemas)) report(`schema ${name}`, validateSchema({ schema }));
const govSchemas = (name) => schemas[name];
for (const rec of [...await loadRecords(), ...await loadGovernance()]) {
  const schema = govSchemas(rec.doc.metadata.schemaName);
  if (!schema) report(`record ${rec.path}`, { valid: false, schemaIssues: [`unknown schema ${rec.doc.metadata.schemaName}`] });
  else report(`record ${rec.path}`, validateData({ schema, data: rec.doc.data }));
}
// what no single record can check: references, uniqueness, tags (the annotations)
const taxonomy = JSON.parse(await readFile(join(CONTENT, 'taxonomy.json'), 'utf8')).data;
const across = checkRecords(await loadRecords(), schemas, taxonomy);
across.forEach((p) => console.log(`FAIL ${p.path}${p.pointer}: ${p.message}`));
if (!across.length) console.log('ok   references, unique values and tags');
if (problems || across.length) process.exitCode = 1;
