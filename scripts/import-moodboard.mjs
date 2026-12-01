import { copyFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore } from '../store.mjs';

if (!process.argv[2]) throw new Error('用法：npm run import:moodboard -- "../智能机视觉调研_WorkBuddy交接"');
const folder = resolve(process.argv[2]);
const raw = readFileSync(resolve(folder,'survey-data.js'),'utf8');
const source = JSON.parse(raw.trim().replace(/^window\.SURVEY_DEFAULTS\s*=\s*/, '').replace(/;$/, ''));
const types = {webp:'image/webp', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png'};
const pending = source.groups.flatMap(group => group.images.map(image => {
  const match = /^assets\/([A-Za-z0-9_-]+)\.(webp|png|jpg|jpeg)$/.exec(image.src);
  if (!match || image.id !== match[1]) throw new Error('图片路径无效：' + image.id);
  const file = resolve(folder,image.src);
  const digest = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0,12);
  const id = 'MB-' + image.id + '-' + digest;
  return {sourceId:image.id, id, file, filename:id + '.' + match[2], mime:types[match[2]]};
}));
const dir = fileURLToPath(new URL('../data/',import.meta.url));
mkdirSync(resolve(dir,'uploads'),{recursive:true});
const store = openStore(resolve(dir,'survey.sqlite'));
try {
  const ids = new Map(pending.map(item => [item.sourceId,item.id]));
  for (const item of pending) {
    const output = resolve(dir,'uploads',item.filename);
    if (!existsSync(output)) copyFileSync(item.file,output);
    if (!store.asset(item.id)) store.addAsset(item.id,'uploads/' + item.filename,item.mime);
  }
  const groups = source.groups.map(group => ({
    ...group, images:group.images.map(image => ({id:ids.get(image.id)})),
    ...Object.fromEntries(['cover','task','object'].map(key => [key,group[key].map(id => ids.get(id))]))
  }));
  const title = source.title + '（本地 Moodboard）';
  const project = store.copyProject(null,title);
  store.saveDraft(project.id,{...source,title,groups});
  console.log('已导入 ' + pending.length + ' 张本地图。启动后选择「' + title + '」并生成试填版。');
} finally { store.db.close(); }
