import { configured, sameOrigin, secureHeaders, setLogin, signedIn, validKey } from './_lib/access.js';
import { getReport } from './_lib/store.js';

export default async function stats(req, res) {
  secureHeaders(res);
  if (!configured()) return res.status(503).end();
  if (req.method === 'GET') {
    if (!signedIn(req)) return res.status(401).end();
    try {
      return res.status(200).json(await getReport());
    } catch {
      console.warn('Statistics temporarily unavailable');
      return res.status(503).end();
    }
  }
  if (req.method !== 'POST') return res.status(405).end();
  if (!sameOrigin(req)) return res.status(403).end();
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return res.status(415).end();
  if (Number(req.headers['content-length']) > 1024) return res.status(413).end();
  let body;
  try {
    body = req.body;
  } catch {
    return res.status(400).end();
  }
  if (body?.action === 'logout') {
    setLogin(res, false);
    return res.status(204).end();
  }
  if (!validKey(body?.key)) return res.status(401).end();
  setLogin(res, true);
  return res.status(204).end();
}
