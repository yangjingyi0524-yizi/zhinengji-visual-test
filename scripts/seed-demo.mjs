import { mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { openStore } from '../store.mjs';
import { getPools } from '../public/survey-rules.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const file = resolve(process.argv[2] ?? resolve(root,'demo/survey-demo.sqlite'));
if (existsSync(file)) throw new Error('为避免覆盖已有数据，请指定新的演示数据库文件。');
mkdirSync(dirname(file), {recursive:true});
const store = openStore(file);
try {
  const {id} = store.versions('initial')[0];
  const {config} = store.version(id);
  const examples = [
    ['remote', ['A'], 'flat', 'blue', '产品'],
    ['remote', ['A','C'], 'depth', 'green', '设计'],
    ['remote', ['B'], 'flat', 'blue', '市场'],
    ['interview', ['C'], 'depth', 'dark', '现场使用者'],
    ['interview', ['A','D'], 'depth', 'blue', '现场使用者'],
    ['interview', [], 'none', 'none', '其他']
  ];
  examples.forEach(([mode,groups,graphic,palette,role],index) => {
    const pools = getPools(config,mode,groups);
    const images = [...new Set(pools.map(pool => pool.ids[0]).filter(Boolean))];
    const reasons = Object.fromEntries(images.map(id => [id,[config.tags[index % config.tags.length]]]));
    const first = images[0];
    const marks = mode === 'interview' && first ? {[first]:[{x:.53, y:.42}]} : {};
    const notes = mode === 'interview' && first ? {[first]:'虚构记录，用于演示统计。'} : {};
    store.submit(id,{mode, submissionKey:randomUUID(), answers:{
      groups, noGroup:groups.length === 0, images, reasons, marks, notes, graphic, palette, role, skipImages:false
    }},false);
  });
  console.log('六份虚构答卷已保存在 ' + file);
} finally { store.db.close(); }
