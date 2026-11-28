/*
 * Schemas as saved in DA right now (/.da/forms/schemas/*.html), read with the caller's own
 * token, so a field added in a schema editor shows up in GraphQL on the next request.
 */
const DA_ADMIN = 'https://admin.da.live';
const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
};

/** The JSON in a schema document's code block, as both schema editors write it. */
export function schemaFromHtml(html) {
  const code = /<code[^>]*>([\s\S]*?)<\/code>/i.exec(html)?.[1];
  if (!code) return null;
  try {
    return JSON.parse(code.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]));
  } catch {
    return null;
  }
}

export async function loadSchemasFromDA({ org, site, token, fetchImpl = fetch }) {
  const headers = { Authorization: token };
  const list = await fetchImpl(`${DA_ADMIN}/list/${org}/${site}/.da/forms/schemas`, { headers });
  if (!list.ok) throw new Error(`Listing the schemas failed (HTTP ${list.status}).`);
  const docs = (await list.json()).filter((item) => item.ext === 'html');
  const entries = await Promise.all(docs.map(async (item) => {
    const resp = await fetchImpl(`${DA_ADMIN}/source${item.path}`, { headers });
    return [item.name, resp.ok ? schemaFromHtml(await resp.text()) : null];
  }));
  return Object.fromEntries(entries.filter(([, schema]) => schema && typeof schema === 'object'));
}
