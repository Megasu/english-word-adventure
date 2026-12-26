# 小学英语词句大闯关

把单词拼写、英中配对和句子练习变成一关关挑战，帮助孩子巩固课堂所学。

<p align="center">
  <a href="https://english-adventure.uinav.com/">
    <img src="docs/images/qr-code.png" width="360" alt="小学英语词句大闯关访问二维码，扫码打开 https://english-adventure.uinav.com/">
  </a>
  <br>
  <strong>手机扫码，开始闯关</strong>
  <br>
  <a href="https://english-adventure.uinav.com/">点击直接访问网页版</a>
</p>

## 可以练什么

首页第一行是三上、四上、五上、六上，第二行是三下、四下、五下、六下。同一年级的上下册在同一列。

| 年级 | 上册关卡 | 下册关卡 | 下册词条 | 下册句子练习 | 下册每关题量 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 三年级 | 6 | 6 | 115 | 169 | 21 |
| 四年级 | 6 | 6 | 111 | 211 | 25 |
| 五年级 | 6 | 6 | 141 | 243 | 31 |
| 六年级 | 6 | 4 | 99 | 187 | 31 |

下册按人教 PEP 各册的教学单元编排。词条包含单词、短语和专名，取自附录 2 的单元词汇表。句子练习结合附录 4 的常用表达和各单元对话编写，按题型统计。复习部分不单独设关。

三年级练习拼写、英中配对、看中文填词和表达填空，大小写不扣分。四至六年级增加完整句子，需注意大小写和标点。每关最多获得三颗星，获得至少一颗星即可解锁下一关，也可以重玩已解锁的关卡。

## 怎么使用

1. 扫描上方二维码，或点击网址打开网页，无需安装、无需注册。
2. 选择年级和册次，从已解锁的关卡开始练习。
3. 按提示完成各环节，查看成绩和星星，再继续挑战。

每册的星星、最高分和解锁进度分别保存在当前浏览器中，重新打开时会选中上次练习的册次。重置只影响当前册。更换设备、浏览器或访问域名不会自动同步进度，清除网站数据也会清除存档。

## 分享二维码

可下载 [二维码海报原图](docs/images/qr-code.png)，用于分享或打印，二维码指向网站。

## 本地运行

本项目是静态网页，无需构建。可在本目录启动静态服务器。

```bash
python3 -m http.server 8080
```

浏览器打开 http://localhost:8080 。页面通过外部 CDN 加载 React 和 Babel，需要联网使用。

修改题库后，可在本目录运行 `node --test` 检查册次顺序、存档隔离、下册题量、词条唯一性与挖空位置。

## 项目文件

| 文件 | 用途 |
| --- | --- |
| `index.html` | 页面入口、样式与脚本加载 |
| `app.jsx` | 当前页面组件与闯关流程 |
| `data/grade3a.js` 至 `data/grade5a.js` | 三至五年级上册词汇 |
| `data/grade3a_sentences.js` 至 `data/grade5a_sentences.js` | 三至五年级上册句子练习 |
| `data/grade6a.js` | 六年级上册题库 |
| `data/grade3b.js` 至 `data/grade6b.js` | 三至六年级下册词汇及句子练习，每册一个文件 |
| `data/index.js` | 年级配置、存档与判题辅助 |
| `tests/books.test.js` | 题库与存档检查 |
| `icons/` | 网站图标 |
| `docs/images/qr-code.png` | 可分享的二维码海报 |
| `vercel.json` | Vercel 部署配置 |

## 部署与更新

- 日常访问：https://english-adventure.uinav.com/
- Vercel 备用地址：https://english-word-adventure-delta.vercel.app/
