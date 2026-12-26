import { mergeBatches } from './model.js';

// Vercel Queues 在回调成功返回后确认消息。先汇总落盘，才允许各条回调返回。
// 空队列只需一次读取，繁忙时最多合并 32 个包，大幅减少 Blob 写入。
export async function flushGroup(receive, commit, limit = 32) {
  const written = Promise.withResolvers();
  const pending = [];
  const jobs = [];
  let error;
  function poll() {
    const ready = Promise.withResolvers();
    const job = receive(async batch => {
      pending.push(batch);
      ready.resolve(true);
      await written.promise;
    }).then(() => ready.resolve(false), e => {
      error ??= e;
      ready.resolve(false);
    });
    jobs.push(job);
    return ready.promise;
  }
  if (await poll()) {
    await Promise.all(Array.from({ length: limit - 1 }, poll));
    try {
      await commit(pending);
      written.resolve();
    } catch (e) {
      written.reject(e);
      error = e;
    }
  }
  await Promise.all(jobs);
  if (error) throw error;
  return pending.length;
}

// 统计页刷新和后台批处理可能同时写入，比较版本失败后重读再合并。
export async function persist(batches, read, write, now = Date.now()) {
  for (let n = 0; n < 6; n++) {
    const { state, etag } = await read();
    if (!mergeBatches(state, batches, now)) return;
    if (await write(state, etag)) return;
  }
  throw new Error('Concurrent statistics update');
}
