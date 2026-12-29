import { actions, sections, dates, shift, totalFor, overview, courseSummary, groupItems, toCSV } from './report.js';

const $ = id => document.getElementById(id);
const number = n => n.toLocaleString('zh-CN');
const percent = (ok, all) => all ? Math.round(ok * 1000 / all) / 10 + '%' : '—';
const escape = t => String(t).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
function duration(value) {
  const n = Math.round(value);
  const h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = n % 60;
  if (h) return number(h) + '小时' + (m ? m + '分' : '');
  return (m ? m + '分' : '') + (s || !m ? s + '秒' : '');
}
const rate = row => '<span class="rate' + (row.ok * 10 < row.attempts * 6 ? ' weak' : '') + '">' +
  percent(row.ok, row.attempts) + '</span>';
const empty = text => '<p class="empty">' + text + '</p>';
const table = (cols, rows) => '<table><thead><tr>' + cols.map(t => '<th scope="col">' + t + '</th>').join('') +
  '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map((cell, i) => '<td data-label="' +
    escape(cols[i]) + '">' + cell + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
const cell = (text, muted, cls = '') => '<div class="cellText ' + cls + '">' + escape(text) + (muted ? '<small>' + escape(muted) + '</small>' : '') + '</div>';
let report, course, from, to, counts, detail, items, dayRows, page = 1;
let range = 'today', kind = 'words';
const pageSize = 12;
const dateLabel = day => day.slice(5).replace('-', '/');
const dayColumns = ['日期', '访客', '打开', '答题访客', '使用时长', '练习时长', '作答', '正确率', '通关'];
const itemColumns = ['词句', '练习次数', '答错', '正确率', '教材和题型'];

function renderOverview() {
  counts = totalFor(report.days, from, to);
  const m = overview(counts);
  const single = from === to;
  const period = single ? from : from + ' 至 ' + to;
  $('period').textContent = period + ' · 北京时间' + (!report.since ? ' · 尚未收到访问记录' :
    from < report.since ? ' · ' + report.since + ' 起有记录' : '');
  const metrics = [
    ['people', single ? '访客数' : '累计访问人次', number(m.visitors), '打开 ' + number(m.views) + ' 次'],
    ['book', single ? '答题访客' : '累计答题人次', number(m.learners), '练习时长 ' + duration(m.study)],
    ['clock', '前台使用时长', duration(m.seconds), '人均使用 ' + (m.visitors ? duration(m.seconds / m.visitors) : '—')],
    ['check', '作答次数', number(m.attempts), '正确率 ' + percent(m.ok, m.attempts)]
  ];
  $('kpis').innerHTML = metrics.map(([icon, name, value, sub]) =>
    '<div class="kpi"><div class="row"><span class="badge"><svg aria-hidden="true"><use href="#' + icon + '"/></svg></span>' +
    name + '</div><strong>' + value.replace(/小时|分|秒/g, '<small>$&</small>') + '</strong><p class="quiet">' + sub + '</p></div>'
  ).join('');
  $('actions').innerHTML = Object.entries(actions).map(([key, label]) =>
    '<div class="action"><span>' + label + '</span><b>' + number(m[key]) + '</b></div>'
  ).join('');
  renderTrend();
  renderCourse();
}

function setRange(value, start, end) {
  range = value;
  const today = report.today;
  to = end || (value === 'yesterday' ? shift(today, -1) : today);
  from = start || (value === '7' || value === '30' ? shift(to, 1 - Number(value)) : to);
  $('from').value = from;
  $('to').value = to;
  $('customRange').hidden = value !== 'custom';
  for (const btn of $('range').children) btn.setAttribute('aria-pressed', btn.dataset.range === value);
  page = 1;
  renderOverview();
}

function renderTrend() {
  const metric = $('metric').value;
  const label = $('metric').selectedOptions[0].text;
  const isTime = ['seconds', 'study'].includes(metric);
  const display = isTime ? duration : number;
  const first = from === to ? [report.oldest, shift(to, -6)].sort().at(-1) : from;
  const series = dates(first, to).map(day => ({
    day, covered: report.since && day >= report.since, ...overview(report.days[day] || {})
  }));
  const max = Math.max(1, ...series.map(d => d[metric]));
  const dense = series.length > 9;
  const chart = $('chart');
  chart.className = dense ? 'dense' : '';
  $('chartNote').textContent = dateLabel(first) + ' – ' + dateLabel(to) + ' · 点击日期查看当天统计';
  const step = Math.max(1, Math.ceil((series.length - 1) / 6));
  chart.innerHTML = series.map((d, i) => {
    const title = d.day + ' ' + label + ' ' + (d.covered ? display(d[metric]) : '暂无记录');
    const show = !dense || i === series.length - 1 || (i % step === 0 && i < series.length - step);
    const val = d.covered ? display(d[metric]) : '—';
    return '<button class="bar' + (d.day === to ? ' chosen' : '') + '" data-day="' + d.day + '" aria-label="' + title +
      '" title="' + title + '"><i style="height:max(3px, calc((100% - 26px) * ' + d[metric] / max + '))">' +
      (!dense && val.length <= 5 ? '<b>' + val + '</b>' : '') + '</i><span>' + (show ? dateLabel(d.day) : '') + '</span></button>';
  }).join('');
  $('chartLabel').textContent = dateLabel(to) + ' · ' + label + ' ' +
    (series.at(-1).covered ? display(series.at(-1)[metric]) : '暂无记录');
  dayRows = series.reverse().map(d => !d.covered ? [d.day, ...Array(8).fill('—')] :
    [d.day, d.visitors, d.views, d.learners, duration(d.seconds), duration(d.study),
    d.attempts, percent(d.ok, d.attempts), d.pass]);
  $('daily').innerHTML = table(dayColumns, dayRows);
}

function loadLevels() {
  const book = course.find(g => g.id === $('grade').value);
  $('level').replaceChildren(new Option('全部关卡', ''));
  for (const l of book?.levels || []) $('level').add(new Option('第' + l.id + '关 · ' + l.name, l.id));
  $('level').disabled = !book;
}

function renderCourse() {
  const grade = $('grade').value;
  detail = courseSummary(course, counts, grade, $('level').value);
  const units = detail.units.filter(u => u.start || u.study || u.attempts || u.finish);
  const buckets = new Map();
  for (const u of units) {
    const key = grade ? u.level : u.grade;
    const b = buckets.get(key) || {
      label: grade ? '第' + u.level + '关 · ' + u.name : u.label,
      start: 0, finish: 0, pass: 0, attempts: 0, ok: 0, study: 0
    };
    for (const prop of ['start', 'finish', 'pass', 'attempts', 'ok', 'study']) b[prop] += u[prop];
    buckets.set(key, b);
  }
  $('studyTime').textContent = '练习时长 ' + duration(units.reduce((sum, u) => sum + u.study, 0));
  $('units').innerHTML = !buckets.size ? empty('所选日期和教材还没有闯关记录') :
    table([grade ? '关卡' : '教材', '开始', '完成', '通关', '时长', '作答', '正确率'],
      [...buckets].sort((a, b) => grade ? a[0] - b[0] : b[1].attempts - a[1].attempts).map(([key, b]) => [
        '<button class="plain link" data-filter="' + key + '">' + escape(b.label) + '</button>',
        number(b.start), number(b.finish), number(b.pass), duration(b.study), number(b.attempts), rate(b)
      ]));
  $('types').innerHTML = Object.entries(detail.types).filter(([s]) => detail.available.has(s))
    .map(([s, b]) => '<div class="type">' + sections[s] + '<strong>' + number(b.attempts) +
    ' 次</strong><i><em style="width:' + (b.attempts ? b.ok / b.attempts * 100 : 0) +
    '%"></em></i><span class="quiet">正确率 ' + percent(b.ok, b.attempts) + '</span></div>').join('');
  page = 1;
  renderItems();
}

function setupSection() {
  $('section').replaceChildren(new Option('全部题型', ''));
  const options = kind === 'words' ? ['spelling', 'matching', 'fillblank', 'expression'] : ['fillblank', 'expression', 'complete'];
  for (const key of options) $('section').add(new Option(sections[key], key));
}

function renderItems() {
  items = groupItems(detail[kind], $('section').value, $('search').value, $('sort').value);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  page = Math.min(page, pages);
  const shown = items.slice((page - 1) * pageSize, page * pageSize);
  $('items').innerHTML = shown.length ? table(itemColumns, shown.map(item => [
    cell(item.en, item.cn, 'word'), number(item.attempts), '<span class="' + (item.miss ? 'miss' : '') + '">' + number(item.miss) + '</span>',
    rate(item), cell(item.sources, item.types)
  ])) : empty('暂无符合条件的练习记录');
  $('items').scrollTop = 0;
  $('exportItems').disabled = !items.length;
  $('itemNote').textContent = '共 ' + number(items.length) + (kind === 'words' ?
    ' 个词或短语 · 拼写、配对和实际填写的空分别计次' : ' 个句子 · 填空、表达和整句默写按整题计次');
  $('pagination').hidden = pages === 1;
  $('page').textContent = page + ' / ' + pages;
  $('prev').disabled = page <= 1;
  $('next').disabled = page >= pages;
}

function download(rows, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }));
  a.download = filename + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

function notice(text = '') {
  $('status').hidden = !text;
  $('status').textContent = text;
}

function showLogin() {
  report = detail = items = counts = dayRows = null;
  for (const id of ['kpis', 'actions', 'chart', 'chartLabel', 'daily', 'units', 'studyTime', 'types', 'items', 'itemNote']) {
    $(id).replaceChildren();
  }
  $('dashboard').hidden = $('navActions').hidden = true;
  $('signin').hidden = false;
  $('key').value = '';
  notice();
}

let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  $('refreshButton').disabled = true;
  try {
    const response = await fetch('/api/stats', { cache: 'no-store' });
    if (response.status === 401) return showLogin();
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!course) {
      const source = await fetch('/teacher/course.json', { cache: 'no-cache' });
      if (!source.ok) throw new Error();
      course = await source.json();
      for (const g of course) $('grade').add(new Option(g.label, g.id));
      setupSection();
    }
    report = data;
    for (const input of [$('from'), $('to')]) {
      input.min = data.oldest;
      input.max = data.today;
    }
    if (range === 'custom' && from >= data.oldest) setRange(range, from, to);
    else setRange(range === 'custom' ? 'today' : range);
    $('updated').textContent = '更新于 ' + new Date().toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
    $('signin').hidden = true;
    $('dashboard').hidden = $('navActions').hidden = false;
    notice(report.caughtUp ? '' : '仍有统计等待合并，当前显示已保存的数据。请稍后刷新。');
  } catch {
    notice('暂时无法更新统计，请稍后刷新重试。');
    $('navActions').hidden = false;
  } finally {
    $('refreshButton').disabled = false;
    refreshing = false;
  }
}

function post(body) {
  return fetch('/api/stats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
$('login').onsubmit = async e => {
  e.preventDefault();
  $('loginError').textContent = '';
  const submit = $('login').querySelector('button');
  submit.disabled = true;
  try {
    const response = await post({ key: $('key').value.trim() });
    $('key').value = '';
    if (response.status === 401) {
      $('loginError').textContent = '密码不正确，请重新输入。';
      $('key').focus();
    } else if (!response.ok) throw new Error();
    else await refresh();
  } catch {
    $('loginError').textContent = '暂时无法登录，请稍后重试。';
  } finally {
    submit.disabled = false;
  }
};
$('logout').onclick = async () => {
  try {
    if (!(await post({ action: 'logout' })).ok) throw new Error();
    location.replace('/teacher');
  } catch {
    notice('未能退出，请检查网络后重试。');
  }
};
$('refreshButton').onclick = refresh;
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
$('range').onclick = e => {
  const value = e.target.closest('button')?.dataset.range;
  if (!value) return;
  if (value === 'custom') {
    $('customRange').hidden = false;
    $('from').focus();
  } else setRange(value);
};
$('customRange').onsubmit = e => {
  e.preventDefault();
  const a = $('from').value, b = $('to').value;
  setRange('custom', a < b ? a : b, a < b ? b : a);
};
$('metric').onchange = renderTrend;
$('chart').onclick = e => {
  const d = e.target.closest('button')?.dataset.day;
  if (d) setRange(d === report.today ? 'today' : d === shift(report.today, -1) ? 'yesterday' : 'custom', d, d);
};
for (const event of ['pointerover', 'focusin']) $('chart').addEventListener(event, e => {
  const bar = e.target.closest('button');
  if (bar) $('chartLabel').textContent = bar.title;
});
$('toggleDays').onclick = () => {
  $('dayPanel').hidden = !$('dayPanel').hidden;
  $('toggleDays').setAttribute('aria-expanded', !$('dayPanel').hidden);
  $('toggleDays').textContent = $('dayPanel').hidden ? '每日明细' : '收起明细';
};
$('grade').onchange = () => { loadLevels(); renderCourse(); };
$('level').onchange = renderCourse;
$('units').onclick = e => {
  const filter = e.target.closest('button')?.dataset.filter;
  if (!filter) return;
  if ($('grade').value) $('level').value = filter;
  else { $('grade').value = filter; loadLevels(); }
  renderCourse();
};
$('kind').onclick = e => {
  const key = e.target.closest('button')?.dataset.kind;
  if (!key || kind === key) return;
  kind = key;
  for (const btn of $('kind').children) btn.setAttribute('aria-pressed', btn.dataset.kind === kind);
  page = 1;
  $('search').value = '';
  setupSection();
  renderItems();
};
$('sort').onchange = $('section').onchange = $('search').oninput = () => { page = 1; renderItems(); };
$('prev').onclick = () => { page--; renderItems(); };
$('next').onclick = () => { page++; renderItems(); };
$('exportDays').onclick = () => download([dayColumns, ...dayRows], '每日统计-' + dayRows.at(-1)[0] + '-' + to);
$('exportItems').onclick = () => download([
  ['英文', '中文', '练习次数', '答错', '正确率', '教材', '题型'],
  ...items.map(i => [i.en, i.cn, i.attempts, i.miss, percent(i.ok, i.attempts), i.sources, i.types])
], (kind === 'words' ? '词汇' : '句子') + '-' + from + '-' + to);

refresh();
