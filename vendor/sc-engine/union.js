export function variantIndex(definition, value) {
  if (value === undefined || value === null) return -1;
  const matches = definition.variants
    .map((variant, index) => {
      if (variant.kind === 'object') {
        return value && typeof value === 'object' && !Array.isArray(value)
          && Object.entries(variant.discriminators || {})
            .every(([key, expected]) => value[key] === expected
              || (typeof expected === 'string'
                && ['number', 'boolean'].includes(typeof value[key])
                && String(value[key]) === expected)) ? index : -1;
      }
      if (variant.kind === 'array') return Array.isArray(value) ? index : -1;
      if (variant.kind === 'integer') return Number.isInteger(value) ? index : -1;
      if (variant.kind === 'string') return typeof value === 'string' ? index : -1;
      if (variant.kind === 'number') return typeof value === 'number' ? index : -1;
      if (variant.kind === 'boolean') return typeof value === 'boolean' ? index : -1;
      return -1;
    })
    .filter((index) => index >= 0);
  return matches.length === 1 ? matches[0] : -1;
}
