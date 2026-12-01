import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { getPools, graphicLabels, imageLimit, modes, roles } from './public/survey-rules.mjs';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const starter = JSON.parse(readFileSync(new URL('./fixtures/demo-config.json', import.meta.url), 'utf8'));
const now = () => new Date().toISOString();
const parse = JSON.parse;
const stringify = JSON.stringify;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validText = (value, max, required = true) =>
  typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0);
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const listOf = (value, allowed, max) => Array.isArray(value) && value.length <= max &&
  new Set(value).size === value.length && value.every(item => allowed.includes(item));

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function requireValid(condition, message) {
  if (!condition) throw new HttpError(400, message);
}

export function openStore(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), {recursive: true});
  const db = new DatabaseSync(file);
  db.exec(schema);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function asset(id) {
    return get('SELECT * FROM assets WHERE id = ?', id);
  }
  function addAsset(id, filePath, mime) {
    run('INSERT INTO assets VALUES (?, ?, ?, ?)', id, filePath, mime, now());
    return {id, src: filePath.startsWith('assets/') ? '/' + filePath : '/media/' + id};
  }
  function project(id) {
    const row = get('SELECT * FROM projects WHERE id = ?', id);
    if (!row) throw new HttpError(404, '项目不存在');
    return {id:row.id, name:row.name, draft:parse(row.draft_json), updatedAt:row.updated_at};
  }
  function version(id) {
    const row = get('SELECT * FROM survey_versions WHERE id = ?', id);
    if (!row) throw new HttpError(404, '试填版本不存在');
    return {id:row.id, projectId:row.project_id, number:row.version_no, createdAt:row.created_at, config:parse(row.config_json)};
  }
  function saveDraft(id, config) {
    project(id);
    const normalized = normalizeConfig(config, asset);
    run('UPDATE projects SET name = ?, draft_json = ?, updated_at = ? WHERE id = ?',
      normalized.title, stringify(normalized), now(), id);
    return project(id);
  }
  function copyProject(from, title) {
    requireValid(validText(title,100), '请输入 1–100 字的项目名');
    const config = from ? project(from).draft : starter;
    const id = randomUUID();
    run('INSERT INTO projects VALUES (?, ?, ?, ?)', id, title.trim(), stringify({...config,title:title.trim()}), now());
    return project(id);
  }
  function publish(id) {
    return transaction(() => {
      const projectData = project(id);
      const number = get('SELECT COALESCE(MAX(version_no),0) + 1 AS n FROM survey_versions WHERE project_id = ?', id).n;
      const versionId = randomUUID();
      run('INSERT INTO survey_versions VALUES (?, ?, ?, ?, ?)', versionId, id, number, stringify(projectData.draft), now());
      for (const image of projectData.draft.groups.flatMap(group => group.images)) {
        run('INSERT INTO version_assets VALUES (?, ?)', versionId, image.id);
      }
      return version(versionId);
    });
  }
  function submit(id, body, test) {
    const current = version(id);
    const response = normalizeResponse(current.config, body);
    requireValid(safeId(body.submissionKey) && body.submissionKey.length >= 16, '提交编号无效');
    const payload = stringify(response.answers);
    return transaction(() => {
      const existing = get('SELECT * FROM responses WHERE version_id = ? AND submission_key = ?', id, body.submissionKey);
      if (existing) {
        if (existing.mode !== response.mode || existing.is_test !== Number(test) || existing.answers_json !== payload) {
          throw new HttpError(409, '提交编号已关联另一份答卷');
        }
        return {id:existing.id, duplicate:true};
      }
      const responseId = randomUUID();
      run('INSERT INTO responses VALUES (?, ?, ?, ?, ?, ?, ?)', responseId, id, response.mode,
        body.submissionKey, Number(test), now(), payload);
      return {id:responseId, duplicate:false};
    });
  }
  function responses(id, mode = '', includeTest = false) {
    version(id);
    requireValid(!mode || Object.hasOwn(modes, mode), '答题模式无效');
    return all('SELECT * FROM responses WHERE version_id = ? AND (? = \'\' OR mode = ?) AND (? = 1 OR is_test = 0) ORDER BY submitted_at, id',
      id, mode, mode, Number(includeTest)).map(row => ({
        id:row.id, versionId:row.version_id, mode:row.mode, test:Boolean(row.is_test),
        submittedAt:row.submitted_at, ...parse(row.answers_json)
      }));
  }

  transaction(() => {
    if (get('SELECT 1 FROM projects LIMIT 1')) return;
    for (const image of starter.groups.flatMap(group => group.images)) {
      addAsset(image.id, image.src.slice(1), 'image/webp');
    }
    run('INSERT INTO projects VALUES (?, ?, ?, ?)', 'initial', starter.title, stringify(starter), now());
  });
  if (!get('SELECT 1 FROM survey_versions LIMIT 1')) publish(get('SELECT id FROM projects ORDER BY updated_at LIMIT 1').id);

  return {
    db, asset, addAsset, project, version, copyProject, saveDraft, publish, submit, responses,
    projects: () => all('SELECT id, name, updated_at AS updatedAt FROM projects ORDER BY updated_at DESC, id'),
    versions: id => (project(id), all('SELECT id, version_no AS number, created_at AS createdAt FROM survey_versions WHERE project_id = ? ORDER BY version_no DESC', id)),
    assetShared: id => Boolean(get('SELECT 1 FROM version_assets WHERE asset_id = ? LIMIT 1', id))
  };
}

function normalizeConfig(config, asset) {
  requireValid(isObject(config) && validText(config.title,100) && validText(config.scenario,1000,false), '请检查项目名称和说明');
  requireValid(Array.isArray(config.questions) && config.questions.length === 5 &&
    config.questions.every(item => isObject(item) && validText(item.title,180) && validText(item.hint,1000,false)), '请检查五步题目');
  requireValid(Array.isArray(config.tags) && config.tags.length <= 30 &&
    new Set(config.tags).size === config.tags.length && config.tags.every(tag => validText(tag,100)), '请检查理由词条');
  requireValid(Array.isArray(config.groups) && config.groups.length === 4, '需要四个参考合集');
  const groupIds = [];
  const allImages = new Set();
  const groups = config.groups.map(group => {
    requireValid(isObject(group) && safeId(group.id) && !groupIds.includes(group.id) &&
      validText(group.name,80) && validText(group.description,300,false), '参考合集信息无效');
    groupIds.push(group.id);
    requireValid(Array.isArray(group.images) && group.images.length > 0 && group.images.length <= 150, '每组需有 1–150 张图片');
    const images = group.images.map(image => {
      const record = isObject(image) && safeId(image.id) && asset(image.id);
      requireValid(record && !allImages.has(image.id), '图片不存在或重复');
      allImages.add(image.id);
      return {id:image.id, src:record.file_path.startsWith('assets/') ? '/' + record.file_path : '/media/' + image.id};
    });
    const ids = images.map(image => image.id);
    requireValid(listOf(group.cover, ids, 3) && listOf(group.task, ids, 5) && listOf(group.object, ids, 5) &&
      group.task.every(id => !group.object.includes(id)), '代表图或精选图配置无效');
    return {id:group.id, name:group.name, description:group.description, images,
      cover:group.cover, task:group.task, object:group.object};
  });
  const fallbackGroups = config.fallbackGroups ?? [groupIds[0], groupIds[2]];
  requireValid(listOf(fallbackGroups,groupIds,2) && fallbackGroups.length === 2,'备用组选项无效');
  requireValid(Array.isArray(config.palettes) && config.palettes.length === 3, '需要三套配色');
  const paletteIds = [];
  const palettes = config.palettes.map(palette => {
    requireValid(isObject(palette) && safeId(palette.id) && !['none','skip'].includes(palette.id) &&
      !paletteIds.includes(palette.id) && validText(palette.name,80), '配色名称或编号无效');
    paletteIds.push(palette.id);
    const colors = Object.fromEntries(['base','surface','accent','ink'].map(key => {
      requireValid(/^#[A-Fa-f0-9]{6}$/.test(palette[key]), '配色参数无效');
      return [key,palette[key]];
    }));
    return {id:palette.id, name:palette.name, ...colors};
  });
  return {
    title:config.title.trim(), scenario:config.scenario,
    questions:config.questions.map(({title,hint}) => ({title,hint})), tags:config.tags, groups, fallbackGroups, palettes,
    modes:{remote:{pool:3,limit:3}, interview:{pool:5,limit:5}}
  };
}

function normalizeResponse(config, value) {
  requireValid(isObject(value) && Object.hasOwn(modes,value.mode), '答题模式无效');
  const a = value.answers;
  requireValid(isObject(a) && listOf(a.groups,config.groups.map(group => group.id),2) &&
    typeof a.noGroup === 'boolean' && (a.groups.length > 0) !== a.noGroup, '合集选择无效');
  const pools = getPools(config,value.mode,a.groups);
  const shownImageIds = pools.flatMap(pool => pool.ids);
  requireValid(listOf(a.images,shownImageIds,imageLimit(config,value.mode,pools)), '选图不在当前候选范围内');
  requireValid(Object.hasOwn(graphicLabels,a.graphic) &&
    ['none','skip',...config.palettes.map(p => p.id)].includes(a.palette), '请完成图形和配色题');
  requireValid(a.role === '' || roles.includes(a.role), '角色无效');
  requireValid(typeof a.skipImages === 'boolean' && (!a.skipImages || a.images.length === 0), '跳过状态无效');
  for (const key of ['reasons','marks','notes']) {
    requireValid(isObject(a[key]) && Object.keys(a[key]).every(id => a.images.includes(id)), '选图详情无效');
  }
  requireValid(value.mode === 'interview' || (!Object.keys(a.marks).length && !Object.keys(a.notes).length), '远程版不收集点位及备注');
  const reasons = {}, marks = {}, notes = {};
  for (const id of [...a.images].sort()) {
    if (Object.hasOwn(a.reasons,id)) {
      requireValid(listOf(a.reasons[id],config.tags,2), '理由选项或数量无效');
      reasons[id] = a.reasons[id];
    }
    if (Object.hasOwn(a.marks,id)) {
      requireValid(Array.isArray(a.marks[id]) && a.marks[id].length <= 2 && a.marks[id].every(dot =>
        isObject(dot) && ['x','y'].every(key => Number.isFinite(dot[key]) && dot[key] >= 0 && dot[key] <= 1)), '点位无效');
      marks[id] = a.marks[id].map(({x,y}) => ({x,y}));
    }
    if (Object.hasOwn(a.notes,id)) {
      requireValid(validText(a.notes[id],1000,false), '面谈备注最多 1000 字');
      notes[id] = a.notes[id];
    }
  }
  return {mode:value.mode, answers:{
    groupIds:a.groups, noGroupPreference:a.noGroup, shownImageIds, shownPools:pools,
    imageIds:a.images, skippedImages:a.skipImages, reasons, marks, notes, graphic:a.graphic, palette:a.palette, role:a.role
  }};
}

export function summarize(config, rows) {
  const totals = (field,list) => list.map(([id,name]) => ({id,name,count:rows.filter(row => row[field] === id).length}));
  const graphicOptions = Object.entries(graphicLabels);
  const groups = config.groups.map(group => ({id:group.id,name:group.name,
    count:rows.filter(row => row.groupIds.includes(group.id)).length}));
  groups.push({id:'none',name:'暂时没有偏好',count:rows.filter(row => row.noGroupPreference).length});
  const images = config.groups.flatMap(group => group.images.map(image => {
    const shown = rows.filter(row => row.shownImageIds.includes(image.id));
    const chosen = shown.filter(row => row.imageIds.includes(image.id));
    return {...image, group:group.name, shown:shown.length, selected:chosen.length,
      withReasons:chosen.filter(row => row.reasons[image.id]?.length).length,
      reasons:config.tags.map(name => ({name,count:chosen.filter(row => row.reasons[image.id]?.includes(name)).length})).filter(row => row.count)};
  })).filter(image => image.shown).sort((a,b) => b.selected/b.shown - a.selected/a.shown || b.selected-a.selected || a.id.localeCompare(b.id));
  return {total:rows.length, groups, images, graphics:totals('graphic',graphicOptions),
    palettes:totals('palette',[...config.palettes.map(({id,name}) => [id,name]), ['none','无配色偏好'], ['skip','跳过']])};
}

export function formatCsv(rows) {
  const fields = ['id','versionId','mode','test','submittedAt','role','groupIds','noGroupPreference',
    'shownImageIds','shownPools','imageIds','skippedImages','reasons','marks','notes','graphic','palette'];
  const cell = value => {
    const text = typeof value === 'string' ? value : stringify(value);
    const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"','""') + '"';
  };
  return '\uFEFF' + [fields.join(','), ...rows.map(row => fields.map(key => cell(row[key])).join(','))].join('\r\n') + '\r\n';
}
