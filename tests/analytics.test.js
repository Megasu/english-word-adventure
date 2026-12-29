import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCourse, counterLimits } from '../api/_lib/course.js';
import { chinaDay, emptyState, parseBatch, mergeBatches, report } from '../api/_lib/model.js';
import { persist, flushGroup } from '../api/_lib/rollup.js';
import { sameOrigin, setLogin, signedIn, validKey } from '../api/_lib/access.js';
import { courseSummary, groupItems, overview, toCSV, totalFor } from '../teacher/report.js';

const course = loadCourse();
const limits = counterLimits(course);
const now = Date.parse('2026-12-25T16:01:00Z');
const day = chinaDay(now);
const batch = (n, counts = { views: 1 }) => ({ day, id: n.toString(16).padStart(24, '0'), counts });

test('统计覆盖所有教材单元，拒绝不存在的关卡、题目和自定义内容', () => {
  assert.equal(course.length, 8);
  assert.equal(course.reduce((n,g) => n + g.levels.length, 0), 46);
  for (const g of course) {
    for (const l of g.levels) {
      for (const [key, questions] of Object.entries(l.questions)) {
        const prefix = g.id + '.' + l.id + '.' + key + '.';
        assert.equal(limits.has(prefix + (questions.length - 1) + '.ok'), true);
        assert.equal(limits.has(prefix + questions.length + '.miss'), false);
      }
    }
  }
  const good = batch(1, { views: 1, visitors: 1, 'g6b.4.spelling.0.ok': 1 });
  assert.deepEqual(parseBatch(good, limits, now), good);
  for (const bad of [
    null, {}, { ...good, raw: 'do not store' }, { ...good, id: 'personal' }, { ...good, day: '2026-12-27' },
    batch(1, {}), batch(1, ['views']), batch(1, { 'g6b.5.start': 1 }), batch(1, { 'g3b.1.complete.0.miss': 1 }),
    batch(1, { 'g3.1.spelling.0.ok': 'test' }), batch(1, { views: 2 }), batch(1, { visitors: -1 }),
    batch(1, { 'g3.1.study': 91, 'g4.1.study': 90 }), batch(1, { seconds: 1.2 }),
    batch(1, JSON.parse('{"__proto__":1}')), batch(1, { constructor: 1 })
  ]) assert.equal(parseBatch(bad, limits, now), null);
});

test('北京时间分日、午夜补发、过期清理和去重信息隔离', () => {
  assert.equal(day, '2026-12-26');
  const yesterday = { ...batch(1), day: '2026-12-25' };
  assert.ok(parseBatch(yesterday, limits, now));
  assert.equal(parseBatch(yesterday, limits, now + 600000), null);
  const state = emptyState();
  mergeBatches(state, [yesterday, batch(2), batch(2), batch(3)], now);
  assert.equal(state.days[day].views, 2);
  assert.equal(report(state, now).days[yesterday.day].views, 1);
  assert.equal(JSON.stringify(report(state, now)).includes(batch(1).id), false);
  const future = now + 90 * 86400000;
  assert.deepEqual(report(state, future).days, {});
  mergeBatches(state, [{ ...batch(4), day: chinaDay(future) }], future);
  assert.deepEqual(Object.keys(state.receipts), [chinaDay(future)]);
  assert.deepEqual(Object.keys(state.days), [chinaDay(future)]);
});

test('同一批重投、并发写入及版本冲突都只计一次', async () => {
  let db = emptyState(), revision = 0;
  const read = async () => ({ state: structuredClone(db), etag: revision });
  const write = async (state, expected) => {
    if (revision !== expected) return false;
    db = state;
    revision++;
    return true;
  };
  await Promise.all([
    persist([batch(1),batch(2)], read, write, now),
    persist([batch(2),batch(3)], read, write, now),
    persist([batch(3),batch(4)], read, write, now)
  ]);
  assert.equal(db.days[day].views, 4);
  const before = revision;
  await persist([batch(4)], read, write, now);
  assert.equal(revision, before);
});

test('积压消息分批落盘，写失败时不确认消息，空队列无需写入', async () => {
  const messages = Array.from({length:40}, (_,i) => batch(i));
  let ack = 0, written = 0;
  const receive = async fn => {
    if (!messages.length) return;
    const item = messages.shift();
    await fn(item);
    ack++;
    assert.ok(ack <= written);
  };
  const store = async group => { written += group.length; };
  assert.equal(await flushGroup(receive, store), 32);
  assert.equal(await flushGroup(receive, store), 8);
  assert.equal(await flushGroup(receive, () => assert.fail()), 0);
  assert.equal(ack, 40);
  messages.push(batch(100));
  await assert.rejects(flushGroup(receive, async () => { throw new Error('write failure'); }), /write failure/);
  assert.equal(ack, 40);
});

test('多空题、配对重试和整句默写按各自口径汇总，可筛选和导出', () => {
  const days = {
    '2026-12-25': { visitors: 1, 'g3.1.spelling.0.ok': 1 },
    '2026-12-26': {
      visitors: 1, learners: 1, 'g3.1.matching.0.ok': 1, 'g3.1.matching.0.miss': 1, 'g3.1.study': 32,
      'g3.1.fillblank.2.miss': 1, 'g3.1.fillblank.2.0.ok': 1, 'g3.1.fillblank.2.1.miss': 1,
      'g4b.2.complete.0.ok': 1, 'g4b.2.start': 1
    }
  };
  const counts = totalFor(days, '2026-12-25', '2026-12-26');
  const m = overview(counts);
  assert.equal(m.visitors, 2);
  assert.equal(m.attempts, 5);
  assert.equal(m.ok, 3);
  assert.equal(m.study, 32);
  const items = courseSummary(course, counts);
  assert.equal(items.sentences.length, 2);
  assert.equal(items.words.length, 4);
  const grade = courseSummary(course, counts, 'g3', '1');
  assert.equal(grade.available.has('complete'), false);
  assert.equal(grade.units[0].attempts, 4);
  const key = course[0].levels[0].questions.spelling[0].en;
  const grouped = groupItems(grade.words, '', key, 'attempts').find(t => t.en === key);
  assert.equal(grouped.attempts, 3);
  assert.equal(grouped.miss, 1);
  assert.equal(groupItems(grade.words, 'matching', '', 'attempts')[0].attempts, 2);
  assert.equal(groupItems(grade.words, '', '', 'accuracy')[0].ok, 0);
  assert.equal(toCSV([['=formula','a"b','中,文']]), '\ufeff"\'=formula","a""b","中,文"');
});

test('四位教师密码保留前导零，签名密钥无法登录，修改密码或密钥后旧会话失效', () => {
  const old = process.env.STATS_ADMIN_KEY;
  const oldPin = process.env.TEACHER_PIN;
  try {
    delete process.env.STATS_ADMIN_KEY;
    delete process.env.TEACHER_PIN;
    assert.equal(validKey(''), false);
    process.env.STATS_ADMIN_KEY = 'a'.repeat(43);
    assert.equal(validKey('a'.repeat(43)), false);
    process.env.TEACHER_PIN = '0137';
    assert.equal(validKey('0137'), true);
    assert.equal(validKey(137), false);
    assert.equal(validKey('0138'), false);
    assert.equal(validKey('a'.repeat(43)), false);
    assert.equal(sameOrigin({ headers: {host:'test.local',origin:'https://other.local'} }), false);
    assert.equal(sameOrigin({ headers: {host:'test.local',origin:'https://test.local'} }), true);
    let cookie;
    const res = {setHeader: (name, val) => {cookie = val;}};
    setLogin(res, true, now);
    assert.match(cookie, /Secure; HttpOnly; SameSite=Lax/);
    const req = {headers:{cookie:cookie.split(';')[0]}};
    assert.ok(signedIn(req, now+1000));
    assert.equal(signedIn(req, now+7*86400000), false);
    process.env.TEACHER_PIN = '0258';
    assert.equal(signedIn(req, now+1000), false);
    process.env.TEACHER_PIN = '0137';
    process.env.STATS_ADMIN_KEY = 'b'.repeat(43);
    assert.equal(signedIn(req, now+1000), false);
    setLogin(res, false, now);
    assert.match(cookie, /Max-Age=0/);
    assert.equal(signedIn({headers:{cookie}}, now), false);
  } finally {
    if (old === undefined) delete process.env.STATS_ADMIN_KEY;
    else process.env.STATS_ADMIN_KEY = old;
    if (oldPin === undefined) delete process.env.TEACHER_PIN;
    else process.env.TEACHER_PIN = oldPin;
  }
});
