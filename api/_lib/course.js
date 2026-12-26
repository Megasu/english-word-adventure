// 仅读取同一部署中随站点发布的教材。浏览器提交的内容绝不参与脚本加载。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';

export function loadCourse() {
  const dir = join(process.cwd(), 'data');
  const context = createContext({});
  const books = readdirSync(dir).filter(name => /^grade[3-6][ab](_sentences)?\.js$/.test(name));
  for (const name of [...books.sort(), 'index.js']) {
    runInContext(readFileSync(join(dir, name), 'utf8'), context, { filename: name });
  }
  const grades = runInContext('GRADES', context);
  return grades.map(g => ({
    id: g.id, label: g.label,
    levels: g.levels.map(level => {
      const id = level.id;
      const sources = {
        spelling: level.words,
        matching: level.words,
        fillblank: g.fillBlank?.[id],
        expression: g.expressionFill?.[id],
        complete: g.completeSentence?.[id]
      };
      const questions = {};
      for (const section of g.sections) questions[section] = sources[section] || [];
      return { id, name: level.chineseName, questions };
    })
  }));
}

// 每种计数器的合法名称和单批上限均由本版课程确定，禁止客户端写任意字段。
export function counterLimits(course) {
  const limits = new Map([['views', 1], ['visitors', 1], ['learners', 1], ['seconds', 180]]);
  for (const grade of course) {
    for (const action of ['switch', 'reset']) limits.set(grade.id + '.' + action, 30);
    for (const level of grade.levels) {
      const key = grade.id + '.' + level.id + '.';
      for (const action of ['start', 'back', 'finish', 'pass', 'next', 'replay', 'home']) {
        limits.set(key + action, 30);
      }
      limits.set(key + 'study', 180);
      for (const [section, questions] of Object.entries(level.questions)) {
        questions.forEach((question, i) => {
          const item = key + section + '.' + i;
          for (const result of ['ok', 'miss']) {
            limits.set(item + '.' + result, 50);
            question.words?.forEach((_, j) => limits.set(item + '.' + j + '.' + result, 50));
          }
        });
      }
    }
  }
  return limits;
}
