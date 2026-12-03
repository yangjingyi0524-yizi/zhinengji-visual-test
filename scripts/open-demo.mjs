import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildServer } from '../server.mjs';
import {officialRelease} from '../public/release.mjs';

const local = fileURLToPath(new URL('../data/survey-demo-local.sqlite',import.meta.url));
const fixture = fileURLToPath(new URL('../demo/survey-demo.sqlite',import.meta.url));
mkdirSync(new URL('../data/',import.meta.url),{recursive:true});
if (!existsSync(local)) copyFileSync(fixture,local);
const port = Number(process.env.PORT ?? 3000);
buildServer({databasePath:local,release:officialRelease}).server.listen(port,'127.0.0.1',() => {
  console.log('虚构答卷演示 http://localhost:' + port + ' → 答卷与统计');
});
