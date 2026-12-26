import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { counterLimits, loadCourse } from '../api/_lib/course.js';
import { parseBatch } from '../api/_lib/model.js';

const script = readFileSync(new URL('../metrics.js', import.meta.url), 'utf8');
const limits = counterLimits(loadCourse());

function browser({ start = '2026-12-26T03:00:00Z', files = new Map(), dnt, storageFull, offline } = {}) {
  const batches = [];
  const events = {};
  let now = Date.parse(start);
  const listen = (type, fn) => { events[type] = fn; };
  const settings = { addEventListener: listen };
  const window = { addEventListener: listen };
  const document = { addEventListener: listen, hidden: false, getElementById: () => settings };
  const capture = body => {
    const batch = JSON.parse(body);
    assert.ok(parseBatch(batch, limits, now), body);
    batches.push(batch);
  };
  runInNewContext(script, {
    window, document, crypto, Uint8Array, location: {protocol:'https:'},
    Date: class extends Date { static now() { return now; } },
    getActiveGrade: () => ({ id: 'g3b' }),
    navigator: { doNotTrack: dnt, sendBeacon(url, blob) { capture(blob.text); return true; } },
    Blob: class { constructor(parts) { this.text = parts.join(''); } },
    localStorage: {
      getItem: key => files.get(key) ?? null,
      setItem(key, value) {
        if (storageFull) throw new Error('quota');
        files.set(key, value);
      }
    },
    fetch(url, opts) {
      capture(opts.body);
      return offline ? Promise.reject(new Error('offline')) : Promise.resolve({ok:true});
    },
    setTimeout: fn => listen('initial', fn),
    setInterval: fn => listen('interval', fn)
  });
  return {
    batches, files, settings, event: key => events[key](), advance: seconds => { now += seconds * 1000; },
    stats: window.practiceStats, setOnline() { offline = false; events.online(); },
    count: key => batches.reduce((n,b) => n + (b.counts[key] || 0), 0)
  };
}

test('刷新只增加打开次数，访客与答题访客每天在浏览器各计一次', () => {
  const files = new Map();
  for (let i = 0; i < 2; i++) {
    const b = browser({ files });
    b.stats('start', { level: 1 });
    b.stats('answer', { section: 'spelling', index: 2, correct: true, input: 'do-not-send' });
    b.stats('answer', { section: 'matching', index: 2, correct: false });
    b.stats('answer', { section: 'matching', index: 2, correct: true });
    b.stats('back');
    assert.equal(b.count('views'), 1);
    assert.equal(b.count('visitors'), i ? 0 : 1);
    assert.equal(b.count('learners'), i ? 0 : 1);
    assert.equal(b.count('g3b.1.matching.2.ok'), 1);
    assert.equal(b.count('g3b.1.matching.2.miss'), 1);
    assert.equal(JSON.stringify(b.batches).includes('do-not-send'), false);
  }
  assert.deepEqual([...files.values()], ['2026-12-26', '2026-12-26']);
});

test('无操作最多计时 60 秒，失焦期间暂停，首页时长不计入练习', () => {
  const b = browser();
  b.advance(4);
  b.event('pointerdown');
  b.stats('start', {level: 1});
  b.advance(120);
  b.event('interval');
  b.event('keydown');
  b.advance(7);
  b.event('blur');
  b.advance(600);
  b.event('focus');
  b.advance(2);
  b.event('pagehide');
  assert.equal(b.count('seconds'), 73);
  assert.equal(b.count('g3b.1.study'), 69);
});

test('同一轮关页事件不会重复发送最后一包', () => {
  const b = browser();
  b.stats('reset');
  b.event('pagehide');
  b.event('pagehide');
  assert.equal(b.batches.length, 1);
  assert.equal(b.count('g3b.reset'), 1);
});

test('持续练习穿过北京时间零点，两天分别结算活跃时间和答题访客', () => {
  const b = browser({start:'2026-12-25T15:59:54Z'});
  b.stats('start', {level: 1});
  b.stats('answer', {section: 'spelling', index: 0, correct: false});
  b.advance(10);
  b.event('keydown');
  b.stats('answer', {section: 'spelling', index: 1, correct: true});
  b.stats('finish', {passed:true});
  assert.deepEqual(b.batches.map(b=>[b.day, b.counts.visitors, b.counts.learners, b.counts.seconds, b.counts['g3b.1.study']]),
    [['2026-12-25',1,1,6,6], ['2026-12-26',1,1,4,4]]);
});

test('用户关闭统计时丢弃未发数据，请勿跟踪时不写统计标记', () => {
  const b = browser();
  b.stats('start', {level:1});
  b.settings.checked = false;
  b.event('change');
  b.advance(35);
  b.event('interval');
  b.stats('back');
  assert.equal(b.batches.length, 0);
  const next = browser({files:b.files});
  next.event('initial');
  assert.equal(next.batches.length,0);
  const dnt = browser({dnt:'1'});
  dnt.event('initial');
  dnt.event('pagehide');
  assert.equal(dnt.files.size,0);
  assert.equal(dnt.batches.length,0);
});

test('存储写满或网络短暂中断时仍能练习，重试复用相同批次号', async () => {
  const b = browser({storageFull:true,offline:true});
  b.event('keydown');
  b.advance(5);
  b.event('initial');
  await new Promise(resolve => setImmediate(resolve));
  b.setOnline();
  assert.equal(b.batches.length,2);
  assert.deepEqual(b.batches[0],b.batches[1]);
  assert.equal(b.batches[0].counts.visitors,1);
});
