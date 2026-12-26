export const sections = {
  spelling: '单词拼写', matching: '英中配对', fillblank: '看中文填词',
  expression: '表达填空', complete: '完整句子'
};

export const actions = {
  switch: '切换教材', start: '开始闯关', finish: '完成练习', pass: '成功通关',
  back: '中途返回', replay: '再玩一次', next: '进入下一关', home: '结算后返回', reset: '重置进度'
};

export function shift(day, n) {
  return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}

export function dates(from, to) {
  const list = [];
  for (let d = from; d <= to && list.length < 90; d = shift(d, 1)) list.push(d);
  return list;
}

export function totalFor(days, from, to) {
  const counts = {};
  for (const day of dates(from, to)) {
    for (const [key, value] of Object.entries(days[day] || {})) {
      counts[key] = (counts[key] || 0) + value;
    }
  }
  return counts;
}

function empty() {
  return { ok: 0, miss: 0, attempts: 0, study: 0, ...Object.fromEntries(Object.keys(actions).map(a => [a, 0])) };
}

function add(row, ok, miss) {
  row.ok += ok;
  row.miss += miss;
  row.attempts += ok + miss;
}

export function overview(counts) {
  const all = empty();
  for (const [key, n] of Object.entries(counts)) {
    const parts = key.split('.');
    const last = parts.at(-1);
    if (Object.hasOwn(actions, last) || last === 'study') all[last] += n;
    // 整题只计一次。多空的单词对错另在词汇明细中展开。
    if (parts.length === 5 && (last === 'ok' || last === 'miss')) add(all, last === 'ok' ? n : 0, last === 'miss' ? n : 0);
  }
  for (const key of ['views', 'visitors', 'learners', 'seconds']) all[key] = counts[key] || 0;
  return all;
}

export function courseSummary(course, counts, gradeId = '', levelId = '') {
  const units = [];
  const available = new Set();
  const types = Object.fromEntries(Object.keys(sections).map(key => [key, empty()]));
  const words = [], sentences = [];
  for (const grade of course) {
    if (gradeId && grade.id !== gradeId) continue;
    for (const level of grade.levels) {
      if (levelId && String(level.id) !== levelId) continue;
      const path = grade.id + '.' + level.id + '.';
      const unit = { ...empty(), grade: grade.id, label: grade.label, level: level.id, name: level.name };
      units.push(unit);
      for (const name of ['start', 'finish', 'pass', 'study']) unit[name] = counts[path + name] || 0;
      const terms = new Map(level.questions.spelling.map(q => [q.en.toLowerCase(), q.cn]));
      for (const [section, questions] of Object.entries(level.questions)) {
        if (questions.length) available.add(section);
        questions.forEach((question, i) => {
          const key = path + section + '.' + i;
          const ok = counts[key + '.ok'] || 0, miss = counts[key + '.miss'] || 0;
          if (!(ok + miss)) return;
          add(unit, ok, miss);
          add(types[section], ok, miss);
          const row = { unit, section, en: question.en, cn: question.cn, ok, miss };
          if (section === 'spelling' || section === 'matching') {
            words.push(row);
          } else {
            sentences.push(row);
            // 只统计题中实际挖空作答的单词，不把句子里出现的每个词都算成背过。
            question.words?.forEach((en, j) => {
              const ok = counts[key + '.' + j + '.ok'] || 0, miss = counts[key + '.' + j + '.miss'] || 0;
              if (ok + miss) words.push({ ...row, en, cn: terms.get(en.toLowerCase()) || '', ok, miss });
            });
          }
        });
      }
    }
  }
  return { units, types, words, sentences, available };
}

export function groupItems(items, section, query, order) {
  const groups = new Map();
  for (const row of items) {
    if (section && row.section !== section) continue;
    const key = row.en.trim().toLowerCase();
    const item = groups.get(key) || {
      en: row.en, translations: new Set(), sources: new Set(), types: new Set(), ok: 0, miss: 0, attempts: 0
    };
    if (row.cn) item.translations.add(row.cn);
    item.sources.add(row.unit.label + ' · 第' + row.unit.level + '关');
    item.types.add(sections[row.section]);
    add(item, row.ok, row.miss);
    groups.set(key, item);
  }
  const search = query.toLowerCase().trim();
  return [...groups.values()]
    .map(({translations, sources, types, ...row}) => ({
      ...row, cn: [...translations].join(' / '), sources: [...sources].join('、'), types: [...types].join('、')
    }))
    .filter(row => !search || (row.en + ' ' + row.cn).toLowerCase().includes(search))
    .sort((a, b) => {
      if (order === 'accuracy') {
        const diff = a.ok / a.attempts - b.ok / b.attempts;
        if (diff) return diff;
      }
      if (order === 'miss' && b.miss !== a.miss) return b.miss - a.miss;
      return b.attempts - a.attempts || b.miss - a.miss || a.en.localeCompare(b.en);
    });
}

// 兼容 Excel 中文显示，文本列防止由公式起始字符触发计算。
export function toCSV(rows) {
  const escape = value => {
    const text = String(value);
    return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
  };
  return '\ufeff' + rows.map(row => row.map(escape).join(',')).join('\r\n');
}
