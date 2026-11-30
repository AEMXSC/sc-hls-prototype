/*
 * Lists of several models come in two notations, and the prototype reads both (as SC Studio does):
 *   oneOf          items: { oneOf: [{ $ref }…] }, each model's discriminator { const: 'stat' }
 *                  (David Nuescheler's engine, SC Model Editor)
 *   x-polymorphic  items: { type: 'object', 'x-polymorphic': { discriminator, variants: [{ $ref }…] } },
 *                  each discriminator { enum: ['stat'] }, which the SC SDK accepts as it is
 * fromPolymorphic turns the second into the first for reading (the engine, the compose layout,
 * the pickers, here pages and GraphQL); the model as stored is never rewritten here.
 */

const defOf = (schema, ref) => schema?.$defs?.[String(ref ?? '').split('/').pop()];

/** The schema with every x-polymorphic list read as oneOf (a copy; the input is unchanged). */
export function fromPolymorphic(schema) {
  if (!schema || !JSON.stringify(schema).includes('"x-polymorphic"')) return schema;
  const out = structuredClone(schema);
  const lists = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.items?.['x-polymorphic']) lists.push(node.items);
    Object.values(node.properties ?? {}).forEach(walk);
    if (node.items) walk(node.items);
  };
  walk(out);
  Object.values(out.$defs ?? {}).forEach(walk);
  lists.forEach((items) => {
    const { discriminator = 'type', variants = [] } = items['x-polymorphic'];
    // each model's one-value enum on the discriminator is its const
    variants.forEach(({ $ref }) => {
      const prop = defOf(out, $ref)?.properties?.[discriminator];
      if (prop && prop.const === undefined && Array.isArray(prop.enum) && prop.enum.length === 1) {
        [prop.const] = prop.enum;
        delete prop.enum;
      }
    });
    items.oneOf = variants.map(({ $ref }) => ({ $ref }));
    delete items['x-polymorphic'];
    delete items.type;
  });
  return out;
}
