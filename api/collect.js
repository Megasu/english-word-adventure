import { sameOrigin, secureHeaders, signedIn, configured } from './_lib/access.js';
import { counterLimits, loadCourse } from './_lib/course.js';
import { parseBatch } from './_lib/model.js';
import { enqueue } from './_lib/store.js';

const limits = counterLimits(loadCourse());
const publicSites = new Set(['english-adventure.uinav.com', 'english-word-adventure-delta.vercel.app']);

export default async function collect(req, res) {
  secureHeaders(res);
  if (req.method !== 'POST') return res.status(405).end();
  if (!sameOrigin(req)) return res.status(403).end();
  if (process.env.VERCEL === '1' && !publicSites.has(req.headers.host)) return res.status(204).end();
  if (/headlesschrome|bot\b|crawler|spider|preview/i.test(req.headers['user-agent'] || '')) return res.status(204).end();
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return res.status(415).end();
  if (Number(req.headers['content-length']) > 8192) return res.status(413).end();
  if (signedIn(req) || req.headers.dnt === '1' || req.headers['sec-gpc'] === '1') return res.status(204).end();
  let batch;
  try {
    batch = parseBatch(req.body, limits);
  } catch { /* 非法 JSON */ }
  if (!batch) return res.status(400).end();
  if (!configured() || !process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).end();
  try {
    await enqueue(batch);
    return res.status(204).end();
  } catch {
    console.warn('Analytics enqueue failed');
    return res.status(503).end();
  }
}
