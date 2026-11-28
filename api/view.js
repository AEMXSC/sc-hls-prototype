/*
 * GET /view/<record path>?tier=live|preview[&embed=isi|link] (rewritten to /api/view?path=…):
 * a record's page, rendered on the server from David's Structured Content API. SC Studio
 * frames it as a channel; the site itself could serve it.
 */
import { renderRecord } from '../lib/pages.mjs';
import { createSource } from '../lib/source.mjs';
import bundled from '../lib/schemas.json' with { type: 'json' };

const SITE = (process.env.SITES || 'aemxsc/hls-structured').split(',')[0].trim();

export default async function handler(req, res) {
  const url = new URL(req.url, 'https://localhost');
  const path = `/${(url.searchParams.get('path') ?? '').replace(/^\/+/, '')}`.replace(/\/+$/, '');
  const tier = url.searchParams.get('tier') === 'preview' ? 'preview' : 'live';
  const embed = ['isi', 'link'].includes(url.searchParams.get('embed')) ? url.searchParams.get('embed') : null;
  if (!/^\/[a-z0-9][a-z0-9/-]*$/.test(path) || path.includes('//')) {
    res.status(400).send('Not a record path.');
    return;
  }
  const [org, site] = SITE.split('/');
  try {
    const { status, html } = await renderRecord({
      path, tier, embed, schemas: bundled, source: createSource({ org, site, tier, schemas: bundled }),
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // preview pages change as authors work: never cached; live pages briefly
    res.setHeader('Cache-Control', tier === 'preview' ? 'no-store' : 'public, max-age=30');
    res.status(status).send(html);
  } catch (error) {
    res.status(502).send(`The Structured Content API didn't answer: ${String(error.message).slice(0, 200)}`);
  }
}
