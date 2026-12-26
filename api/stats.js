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
  if (Number(req.headers['content-length']) > 1024) return res.status(413).end();
  const form = /^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '');
  // 仅允许本机保存的入口表单以空来源登录。退出等操作必须来自同一网站。
  const localShortcut = form && req.headers.origin === 'null';
  if (!sameOrigin(req) && !localShortcut) return res.status(403).end();
  let body;
  try {
    body = form && typeof req.body === 'string' ? Object.fromEntries(new URLSearchParams(req.body)) : req.body;
  } catch {
    return res.status(400).end();
  }
  if (!localShortcut && body?.action === 'logout') {
    setLogin(res, false);
    return res.status(204).end();
  }
  if (!validKey(body?.key)) return res.status(401).end();
  setLogin(res, true);
  if (form) {
    res.setHeader('Location', '/stats/');
    return res.status(303).end();
  }
  return res.status(204).end();
}
