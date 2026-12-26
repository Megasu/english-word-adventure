// 全站只发送按教材编号汇总的次数和秒数。不接收用户填写的内容。
(() => {
  'use strict';
  const prefix = 'englishGame:stats:';
  const endpoint = '/api/collect';
  const hour = 3600000;
  const dayOf = ms => new Date(ms + 8 * hour).toISOString().slice(0, 10);
  const blocked = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  const settings = document.getElementById('stats-setting');
  const memory = {};
  function read(key) {
    try { return localStorage.getItem(prefix + key) ?? memory[key]; } catch { return memory[key]; }
  }
  function save(key, value) {
    memory[key] = value;
    try { localStorage.setItem(prefix + key, value); } catch { /* 本页仍然可以使用 */ }
  }

  let enabled = false;
  let counting = false;
  let visible = !document.hidden;
  let last = Date.now();
  let actionAt = last;
  let day = dayOf(last);
  let lesson = '';
  let counts = {};
  let pending = [];
  const inflight = new Set();
  const fractions = {};
  const inc = (key, n = 1) => { counts[key] = (counts[key] || 0) + n; };

  // 在浏览器本地去重。只上报“增加 1”，没有设备号或跨日用户标识。
  function onceToday(key) {
    if (read(key) === day) return;
    save(key, day);
    inc(key);
  }

  function pack() {
    if (!Object.keys(counts).length) return;
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    const id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    pending.push({ id, day, counts });
    pending = pending.slice(-8);
    counts = {};
  }

  function flush(leaving = false) {
    if (!enabled) return;
    pack();
    for (const batch of pending) {
      if (inflight.has(batch.id)) continue;
      const body = JSON.stringify(batch);
      if (leaving && navigator.sendBeacon?.(endpoint, new Blob([body], { type: 'application/json' }))) continue;
      inflight.add(batch.id);
      fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        keepalive: true, referrerPolicy: 'no-referrer'
      }).then(response => {
        if (response.ok || [400, 403, 413, 415].includes(response.status)) {
          pending = pending.filter(item => item !== batch);
        }
      }).catch(() => { /* 下次发送时沿用原包编号 */ }).finally(() => inflight.delete(batch.id));
    }
  }

  function accumulate(key, ms) {
    const total = (fractions[key] || 0) + ms;
    const seconds = Math.floor(total / 1000);
    fractions[key] = total % 1000;
    if (seconds) inc(key, seconds);
  }

  function changeDay(next) {
    if (day === next) return;
    pack();
    day = next;
    for (const key in fractions) delete fractions[key];
  }

  // 只计前台时间。连续 60 秒未操作后暂停，跨北京时间零点分别计入两天。
  function tick(now = Date.now()) {
    if (!enabled) return;
    if (visible && counting) {
      const end = Math.min(now, actionAt + 60000);
      while (last < end) {
        changeDay(dayOf(last));
        onceToday('visitors');
        const midnight = Date.parse(day + 'T00:00:00+08:00') + 24 * hour;
        const to = Math.min(end, midnight);
        accumulate('seconds', to - last);
        if (lesson) accumulate(lesson + '.study', to - last);
        last = to;
      }
    }
    last = now;
    changeDay(dayOf(now));
  }

  function active() {
    if (!enabled || !visible) return;
    tick();
    actionAt = last;
    if (!counting) {
      counting = true;
      inc('views');
    }
    onceToday('visitors');
  }

  function setVisible(next, closing = false) {
    // 关闭同一页时 visibilitychange 和 pagehide 会连续触发。
    if (!visible && !next) return;
    tick();
    visible = next;
    if (visible) active();
    else flush(closing);
  }

  function syncSettings() {
    enabled = !blocked && read('disabled') !== '1' && /^https?:$/.test(location.protocol);
    if (settings) {
      settings.checked = enabled;
      settings.disabled = blocked || !/^https?:$/.test(location.protocol);
    }
    if (enabled) {
      last = Date.now();
      active();
    } else {
      counts = {};
      pending = [];
      for (const key in fractions) delete fractions[key];
    }
  }
  settings?.addEventListener('change', () => {
    save('disabled', settings.checked ? '0' : '1');
    syncSettings();
  });
  window.addEventListener('storage', e => { if (e.key === prefix + 'disabled') syncSettings(); });
  for (const event of ['pointerdown', 'keydown', 'input', 'touchstart', 'scroll']) {
    window.addEventListener(event, active, { passive: true, capture: true });
  }
  window.addEventListener('blur', () => setVisible(false));
  window.addEventListener('focus', () => setVisible(!document.hidden));
  document.addEventListener('visibilitychange', () => setVisible(!document.hidden, document.hidden));
  window.addEventListener('pagehide', () => setVisible(false, true));
  window.addEventListener('pageshow', () => setVisible(!document.hidden));
  window.addEventListener('online', () => flush());

  // 统计异常不得阻断答题、解锁或保存进度。
  window.practiceStats = (action, data = {}) => {
    try {
      tick();
      const grade = getActiveGrade();
      if (['start', 'next', 'replay'].includes(action)) {
        lesson = grade.id + '.' + data.level;
        if (enabled) {
          inc(lesson + '.start');
          if (action !== 'start') inc(lesson + '.' + action);
        }
      } else if (action === 'back' || action === 'finish') {
        if (enabled && lesson) {
          inc(lesson + '.' + action);
          if (data.passed) inc(lesson + '.pass');
        }
        lesson = '';
        flush();
      } else if (!enabled) {
        return;
      } else if (action === 'switch' || action === 'reset') {
        inc((data.grade || grade.id) + '.' + action);
      } else if (action === 'home') {
        inc(grade.id + '.' + data.level + '.home');
      } else if (action === 'answer' && lesson && data.index >= 0) {
        onceToday('learners');
        const item = lesson + '.' + data.section + '.' + data.index;
        inc(item + (data.correct ? '.ok' : '.miss'));
        data.blanks?.forEach((correct, j) => inc(item + '.' + j + (correct ? '.ok' : '.miss')));
      }
      if (Object.keys(counts).length >= 60 || Object.values(counts).some(n => n >= 25)) flush();
    } catch { /* 独立于游戏 */ }
  };

  syncSettings();
  setTimeout(() => { tick(); flush(); }, 1500);
  setInterval(() => { tick(); flush(); }, 30000);
})();
