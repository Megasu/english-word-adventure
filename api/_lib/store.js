import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { Queue } from '@vercel/queue';
import { gzipSync, gunzipSync } from 'node:zlib';
import { emptyState, report } from './model.js';
import { flushGroup, persist } from './rollup.js';

// 消费者和待合并包绑定在同一部署，新旧版本切换时仍各自完成已排队的写入。
export const queue = new Queue({ region: 'iad1', routing: 'pin' });
const PATH = 'english-adventure/v1/daily.json.gz';
const INBOX = 'english-counts-v1';
const ROLLUP = 'english-rollup-v1';
const HOUR = 3600;
let scheduledHour;

async function read() {
  const result = await get(PATH, { access: 'private', useCache: false });
  if (!result) return { state: emptyState(), etag: null };
  const bytes = await new Response(result.stream).arrayBuffer();
  return { state: JSON.parse(gunzipSync(bytes).toString()), etag: result.blob.etag };
}

async function write(state, etag) {
  try {
    await put(PATH, gzipSync(JSON.stringify(state)), {
      access: 'private', contentType: 'application/gzip', addRandomSuffix: false,
      ...(etag ? { ifMatch: etag } : { allowOverwrite: false })
    });
    return true;
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError || (!etag && /already exists/i.test(error.message))) {
      return false;
    }
    throw error;
  }
}

export async function enqueue(batch) {
  await queue.send(INBOX, batch, { idempotencyKey: batch.id, retentionSeconds: 24 * HOUR });
  // 只在有访问的小时触发一次，避免每个动作都写一次文件。管理员打开时也会立即合并。
  const now = Math.floor(Date.now() / 1000);
  const hour = Math.floor(now / HOUR);
  if (scheduledHour === hour) return;
  await queue.send(ROLLUP, { hour }, {
    idempotencyKey: 'rollup-' + hour,
    delaySeconds: (hour + 1) * HOUR - now + 5,
    retentionSeconds: 24 * HOUR
  });
  scheduledHour = hour;
}

export async function flush(ms) {
  const until = Date.now() + ms;
  const receive = handler => queue.receive(INBOX, 'daily-v1', handler, { visibilityTimeoutSeconds: 45 });
  do {
    const count = await flushGroup(receive, pending => persist(pending, read, write));
    if (count < 32) return true;
  } while (Date.now() < until);
  return false;
}

export async function getReport() {
  let caughtUp = false;
  try {
    caughtUp = await flush(8000);
  } catch {
    // 显式提示可能未更新，保留已落盘的历史数据。
    console.warn('Analytics flush pending');
  }
  const { state } = await read();
  return { ...report(state), caughtUp };
}
