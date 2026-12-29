import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadCourse } from '../api/_lib/course.js';

// 静态输出采用白名单，测试、服务端源码和本地配置不作为网页发布。
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
for (const file of ['index.html', 'app.jsx', 'metrics.js', 'data', 'icons', 'docs/images', 'teacher']) {
  cpSync(file, 'dist/' + file, { recursive: true });
}
writeFileSync('dist/teacher/course.json', JSON.stringify(loadCourse()));
