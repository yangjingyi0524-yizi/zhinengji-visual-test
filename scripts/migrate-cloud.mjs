import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { cloud } from '../cloud.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const db = new DatabaseSync(resolve(root, 'data/survey.sqlite'));

function insert(table, rows) {
  if (!rows.length) return Promise.resolve({error:null, count:0});
  return cloud.database.from(table).upsert(rows, {ignoreDuplicates:true}).select('id');
}

const responses = db.prepare('SELECT id, version_id, mode, submission_key, submitter_name, is_test, submitted_at, answers_json FROM responses').all()
  .map(row => ({
    id:row.id, version_id:row.version_id, mode:row.mode, submission_key:row.submission_key,
    submitter_name:row.submitter_name ?? null, is_test:Boolean(row.is_test), submitted_at:row.submitted_at,
    answers_json:JSON.parse(row.answers_json)
  }));
const result = await insert('survey_responses', responses);
console.log('答卷迁移:', responses.length, 'error:', result.error?.message ?? '无');

const assets = db.prepare("SELECT id, file_path, mime_type FROM assets WHERE file_path LIKE 'uploads/%'").all();
const media = [];
for (const row of assets) {
  const file = resolve(root, 'data', row.file_path);
  try {
    const bytes = readFileSync(file);
    media.push({
      id:row.id, project_id:null, file_path:row.file_path, mime_type:row.mime_type,
      data_url:'data:' + row.mime_type + ';base64,' + bytes.toString('base64'),
      created_at:new Date().toISOString()
    });
  } catch (error) {
    console.log('跳过缺失文件:', row.file_path, error.message);
  }
}
const mediaResult = await insert('uploaded_assets', media);
console.log('素材迁移:', media.length, 'error:', mediaResult.error?.message ?? '无');

const check = await cloud.database.from('survey_responses').select('id', {count:'exact'});
console.log('云端答卷总数:', check.count ?? check.data?.length ?? 0);
db.close();
