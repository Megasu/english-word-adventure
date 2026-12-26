const DAY = 86400000;

export function chinaDay(time = Date.now()) {
  return new Date(time + 8 * 3600000).toISOString().slice(0, 10);
}

// 只接收站内预定义计数。包编号仅用来防止断网重发或队列重投造成重复计数。
export function parseBatch(body, limits, now = Date.now()) {
  if (!body || typeof body !== 'object' || Object.keys(body).sort().join() !== 'counts,day,id') return null;
  const { id, day, counts } = body;
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) return null;
  if (day !== chinaDay(now) && day !== chinaDay(now - 600000)) return null;
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return null;
  const entries = Object.entries(counts);
  if (!entries.length || entries.length > 128) return null;
  let study = 0;
  let attempts = 0;
  for (const [key, value] of entries) {
    const max = limits.get(key);
    if (!max || !Number.isSafeInteger(value) || value <= 0 || value > max) return null;
    if (key.endsWith('.study')) study += value;
    if (key.endsWith('.ok') || key.endsWith('.miss')) attempts += value;
  }
  if (study > 180 || attempts > 240) return null;
  return { day, id, counts: Object.fromEntries(entries) };
}

export const emptyState = () => ({ days: {}, receipts: {} });

// 短期去重编号与最终汇总分开。没有访客 ID、访问轨迹、个人成绩或原始作答记录。
export function mergeBatches(state, batches, now = Date.now()) {
  const oldest = chinaDay(now - 89 * DAY);
  const cutoff = chinaDay(now - 2 * DAY);
  for (const day in state.days) if (day < oldest) delete state.days[day];
  for (const day in state.receipts) if (day < cutoff) delete state.receipts[day];
  let changed = false;
  for (const { day, id, counts } of batches) {
    if (day < cutoff || day > chinaDay(now)) continue;
    const seen = state.receipts[day] ??= {};
    if (seen[id]) continue;
    seen[id] = 1;
    if (!state.since || day < state.since) state.since = day;
    const total = state.days[day] ??= {};
    for (const [key, value] of Object.entries(counts)) {
      total[key] = (total[key] || 0) + value;
    }
    changed = true;
  }
  return changed;
}

export function report(state, now = Date.now()) {
  const oldest = chinaDay(now - 89 * DAY);
  const days = Object.fromEntries(Object.entries(state.days).filter(([d]) => d >= oldest));
  return { today: chinaDay(now), oldest, since: state.since || Object.keys(days).sort()[0] || null, days };
}
