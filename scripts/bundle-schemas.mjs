#!/usr/bin/env node
// The schemas anonymous GraphQL callers get: content/schemas bundled into lib/schemas.json at
// deploy, like publishing a Content Fragment model. Signed-in callers read DA's current copy.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONTENT, loadSchemas } from './lib/content.mjs';

const schemas = await loadSchemas();
await writeFile(join(CONTENT, '../lib/schemas.json'), `${JSON.stringify(schemas, null, 2)}\n`);
console.log(`lib/schemas.json: ${Object.keys(schemas).join(', ')}`);
