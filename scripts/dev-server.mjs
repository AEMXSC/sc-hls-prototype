#!/usr/bin/env node
/**
 * Local server for the prototype on http://localhost:3002, the way Vercel serves it:
 *   /view/<path>   record pages (api/view.js)       /api/graphql   GraphQL (api/graphql.js)
 *   /*             public/ (GraphiQL, view.js, view.css)
 * SC Studio running locally (aem up, ?ref=local) can frame these pages as a channel.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import view from '../api/view.js';
import graphqlHandler from '../api/graphql.js';

const PORT = Number(process.env.PORT || 3002);
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
};

/** Node's response with the few Vercel helpers the handlers use. */
function vercelRes(res) {
  return Object.assign(res, {
    status(code) { res.statusCode = code; return res; },
    send(body) { res.end(body); return res; },
    json(body) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); return res; },
  });
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

createServer(async (req, rawRes) => {
  const res = vercelRes(rawRes);
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname.startsWith('/view/')) {
      url.searchParams.set('path', url.pathname.slice('/view'.length));
      req.url = `/api/view?${url.searchParams}`;
      await view(req, res);
      return;
    }
    if (url.pathname === '/api/graphql') {
      req.body = req.method === 'POST' ? await readBody(req) : undefined;
      await graphqlHandler(req, res);
      return;
    }
    const file = normalize(join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUBLIC)) {
      res.status(400).send('Bad path');
      return;
    }
    const body = await readFile(file);
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(body);
  } catch (error) {
    if (error.code === 'ENOENT') res.status(404).send('Not found');
    else res.status(500).send(String(error.message));
  }
}).listen(PORT, () => console.log(`sc-hls-prototype on http://localhost:${PORT}  (try /view/drugs/corvanta?tier=preview)`));
