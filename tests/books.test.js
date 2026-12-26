// 与网页用同一套脚本和加载顺序。运行 node --test，无需启动服务器。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function loadSite() {
  const files = new Map();
  const site = createContext({
    localStorage: {
      getItem: key => files.get(key) ?? null,
      setItem: (key, value) => files.set(key, value),
      removeItem: key => files.delete(key)
    }
  });
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  for (const [, path] of read('index.html').matchAll(/<script src="(data\/[^"]+\.js)"/g)) {
    runInContext(read(path), site, { filename: path });
  }
  site.books = runInContext('GRADES', site);
  return site;
}

test('首页按册次排两行，保留上册 ID 和默认选择', () => {
  const site = loadSite();
  assert.deepEqual(Array.from(site.books, g => g.id), ['g3', 'g4', 'g5', 'g6', 'g3b', 'g4b', 'g5b', 'g6b']);
  assert.deepEqual(Array.from(site.books, g => g.label), [
    '三年级上册', '四年级上册', '五年级上册', '六年级上册',
    '三年级下册', '四年级下册', '五年级下册', '六年级下册'
  ]);
  assert.equal(site.loadCurrentGrade(), 'g3');
});

test('旧版进度只迁入六上，切换和重置不影响其他册', () => {
  const site = loadSite();
  site.localStorage.setItem('englishGameProgress', JSON.stringify({ unlockedLevel: 3 }));
  assert.equal(site.loadProgress('g6b').unlockedLevel, 1);
  assert.equal(site.loadProgress('g6').unlockedLevel, 3);
  for (const [i, book] of site.books.entries()) {
    const progress = site.loadProgress(book.id);
    progress.levels[1].bestScore = i + 1;
    site.saveProgress(book.id, progress);
    site.saveCurrentGrade(book.id);
    assert.equal(site.loadCurrentGrade(), book.id);
  }
  site.resetProgress('g6b');
  for (const [i, book] of site.books.entries()) {
    assert.equal(site.loadProgress(book.id).levels[1].bestScore, book.id === 'g6b' ? 0 : i + 1);
  }
});

function checkBlanks({ en, words }) {
  assert.ok(words?.length, en);
  let rest = en;
  for (const word of words) {
    // 填空页从前往后查找第一个匹配，不能误挖另一个单词的一部分。
    const i = rest.toLowerCase().indexOf(word.toLowerCase());
    assert.ok(i >= 0 && word.trim(), en);
    assert.equal(rest.slice(i, i + word.length), word, en);
    assert.doesNotMatch(rest.slice(0, i), /[a-z]$/i, en);
    rest = rest.slice(i + word.length);
    assert.doesNotMatch(rest, /^[a-z]/i, en);
  }
}

for (const [id, sizes, perLevel] of [
  ['g3b', [24, 24, 20, 17, 17, 13], 21],
  ['g4b', [23, 22, 14, 21, 13, 18], 25],
  ['g5b', [16, 27, 32, 30, 15, 21], 31],
  ['g6b', [28, 23, 23, 25], 31]
]) {
  test(id + ' 的单元、题量、配对、挖空和判分', () => {
    const site = loadSite();
    site.setActiveGrade(id);
    const grade = site.getActiveGrade();
    assert.equal(grade.id, id);
    assert.equal(site.checkWord('china', 'China').correct, id === 'g3b');
    assert.deepEqual(Array.from(grade.levels, lv => lv.words.length), sizes);
    const sections = Array.from(site.getActiveSections());
    assert.deepEqual(sections, id === 'g3b'
      ? ['spelling', 'matching', 'fillblank', 'expression']
      : ['spelling', 'matching', 'fillblank', 'expression', 'complete']);
    for (const [i, level] of grade.levels.entries()) {
      assert.equal(level.id, i + 1);
      assert.ok(level.name && level.chineseName);
      const pools = {
        spelling: level.words, matching: level.words,
        fillblank: site.getFillBlankData()[level.id],
        expression: site.getExpressionFillData()[level.id],
        complete: site.getCompleteSentenceData()[level.id]
      };
      let total = 0;
      for (const key of sections) {
        const pool = pools[key];
        const where = grade.label + ' ' + level.name + ' ' + key;
        assert.ok(pool?.length, where);
        total += site.pickCount(key, pool.length);
        if (key === 'matching') continue;
        for (const field of ['en', 'cn']) {
          assert.equal(new Set(pool.map(q => q[field])).size, pool.length, where);
        }
        for (const item of pool) {
          assert.ok(item.en.trim() && item.cn.trim(), where);
          if (key === 'spelling') assert.ok(site.checkWord(item.en, item.en).correct);
          if (key === 'fillblank' || key === 'expression') checkBlanks(item);
          if (key === 'complete') {
            assert.match(item.en, /^[A-Z].*[.?!]$/, where);
            assert.ok(site.checkCompleteSentence(item.en.replaceAll("'", "’"), item.en).correct);
          }
        }
      }
      assert.equal(total, perLevel, level.name);
    }
  });
}
