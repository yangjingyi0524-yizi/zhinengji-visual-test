// 把「题库」目录的图片按题号复制到 public/assets，覆盖同名槽位文件。
// 用法：node scripts/sync-question-bank.mjs [题库目录]
//       QUESTION_BANK=... node scripts/sync-question-bank.mjs
// 槽位文件名保持稳定；新增/换图只需改下面的映射，再同步 flow-rules.mjs。
import {copyFileSync,existsSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)),'..');
const bank = process.argv[2] || process.env.QUESTION_BANK || 'E:\\智能机\\题库';
const assets = join(projectRoot,'public','assets');

const mapping = [
  // 第1–3题：组A / 组B 参考图
  ['第一题-组A-1.png','style-groups/q1-a1.png'],
  ['第一题-组A-2.png','style-groups/q1-a2.png'],
  ['第一题-组A-3.png','style-groups/q1-a3.png'],
  ['第一题-组B-1.png','style-groups/q1-b1.png'],
  ['第一题-组B-2.jpg','style-groups/q1-b2.jpg'],
  ['第一题-组B-3.png','style-groups/q1-b3.png'],
  ['第二题-组A-1.png','style-groups/q2-a1.png'],
  ['第二题-组A-2.png','style-groups/q2-a2.png'],
  ['第二题-组B-1.png','style-groups/q2-b1.png'],
  ['第二题-组B-2.png','style-groups/q2-b2.png'],
  ['第三题-组A-1.png','style-groups/q3-a1.png'],
  ['第三题-组A-2.png','style-groups/q3-a2.png'],
  ['第三题-组A-3.png','style-groups/q3-a3.png'],
  ['第三题-组B-1.svg','style-groups/q3-b1.svg'],
  ['第三题-组B-2.svg','style-groups/q3-b2.svg'],
  ['第三题-组B-3.svg','style-groups/q3-b3.svg'],
  // 第5–7题：看板 A/B 方案
  ['第5题-1.png','questions/q5-a.png'],
  ['第5题-2.png','questions/q5-b.png'],
  ['第6题-1.png','questions/q6-a.png'],
  ['第6题-2.png','questions/q6-b.png'],
  ['第7题-1.png','questions/q7-a.png'],
  ['第7题-2.png','questions/q7-b.png'],
  // 第9题：七轴两极。题库未单独提供密度图，用密集看板 / 留白流程图表达两端。
  ['第10题/企业微信截图_17961920015990.png','questions/q9-density-l.png'],
  ['hmiproject-sigcruiser-emergency-1400x.jpg','questions/q9-density-r.jpg'],
  ['第9题/主题色深浅-浅.png','questions/q9-theme-l.png'],
  ['第9题/主题色深浅-深.png','questions/q9-theme-r.png'],
  ['第9题/色彩丰富度-左.png','questions/q9-colorcount-l.png'],
  ['第9题/色彩丰富度-右.png','questions/q9-colorcount-r.png'],
  ['第9题/色彩饱和度-柔和淡雅.jpg','questions/q9-saturation-l.jpg'],
  ['第9题/色彩饱和度-鲜明浓郁.png','questions/q9-saturation-r.png'],
  ['第9题/边角形态-方正硬朗.png','questions/q9-corners-l.png'],
  ['第9题/边角形态-圆润柔和.png','questions/q9-corners-r.png'],
  ['第9题/空间层次-平面简洁.png','questions/q9-depth-l.png'],
  ['第9题/空间层次-立体层叠.png','questions/q9-depth-r.png'],
  ['第9题/装饰强度：装饰较少.png','questions/q9-decoration-l.png'],
  ['第9题/装饰强度：装饰丰富.png','questions/q9-decoration-r.png'],
  // 第10题：从题库 19 张中挑 10 张风格差异最大、分辨率较高的参考图
  ['第10题/1.webp','questions/q10-r01.webp'],
  ['第10题/original-ccd87a9c57b0098556693418b7dc75c7.webp','questions/q10-r02.webp'],
  ['第10题/309ec7b833c3541261c4e0ea542fc8cc.webp','questions/q10-r03.webp'],
  ['第10题/2.png','questions/q10-r04.png'],
  ['第10题/90675920487e618758dddcd5ba3b3d11.webp','questions/q10-r05.webp'],
  ['第10题/edeed51301ed1982010762aabdf0ce30.webp','questions/q10-r06.webp'],
  ['第10题/945b91fe85b8307daf8a8589e5e906d5.webp','questions/q10-r07.webp'],
  ['第10题/original-d25b620eec9bc3de5ba524780260578d.webp','questions/q10-r08.webp'],
  ['第10题/企业微信截图_17961914502130.png','questions/q10-r09.png'],
  ['第10题/企业微信截图_17961962763983.png','questions/q10-r10.png']
];

const missing = [];
let copied = 0;
for (const [source,target] of mapping) {
  const from = join(bank,...source.split('/'));
  const to = join(assets,...target.split('/'));
  if (!existsSync(from)) { missing.push(source); continue; }
  mkdirSync(dirname(to),{recursive:true});
  copyFileSync(from,to);
  copied++;
}
console.log(`题库：${bank}`);
console.log(`已复制 ${copied}/${mapping.length} 张素材到 public/assets`);
if (missing.length) {
  console.error('题库缺少以下文件：\n  ' + missing.join('\n  '));
  process.exitCode = 1;
}
