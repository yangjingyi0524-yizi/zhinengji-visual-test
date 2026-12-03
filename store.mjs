import {validFlow,rejectionOtherTag,visualFactorGroups,visualFactorsUnsureLabel,
  rejectionAnswer} from './public/flow-rules.mjs';
import {isDeepStrictEqual} from 'node:util';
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
// 第10题的原因现在是一份统一答案（标签 + 手写说明）；后台展示与导出时拼接成可读文本，
// 兼容旧版按图片逐条填写的答卷。
// 第4/8题的新答案按稳定英文 ID 保存；后台展示时翻译为中文，并明确区分
// 「具体描述未填」与「整体感觉喜欢，说不清具体哪里」。旧版分类原样可读。
function flowFactorText(value,legacy) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return Array.isArray(legacy) && legacy.length ? '旧版分类：'+legacy.join('、') : '';
  }
  if (value.skipped) return '已跳过：该部分三轮均选择都不太符合';
  if (value.unsure) return visualFactorsUnsureLabel;
  return (value.selectedCategories ?? []).map(id => {
    const group = visualFactorGroups.find(item => item.id===id);
    if (!group) return String(id);
    const tags = Array.isArray(value.descriptions?.[id]) ? value.descriptions[id].map(tag =>
      group.descriptions.find(item => item.id===tag)?.label ?? String(tag)) : [];
    return group.label+'：'+(tags.length ? tags.join('、') : '具体描述未填');
  }).join('；');
}
function flowReasonText(flow,scene = 'hmi') {
  if (!isObject(flow)) return '';
  const answer = rejectionAnswer(flow,scene);
  if (answer.none) return '没有无法接受的风格';
  const parts = answer.tags.filter(tag => tag !== rejectionOtherTag);
  if (answer.note.trim()) parts.push('其他原因：' + answer.note.trim());
  // 旧版按图片逐条填写的原因只属于当时的第10题（HMI），不并入第11题。
  if (scene === 'hmi' && isObject(flow.rejectionReasons)) {
    for (const [id,text] of Object.entries(flow.rejectionReasons)) {
      if (typeof text === 'string' && text.trim()) parts.push(id + '：' + text.trim());
    }
  }
  return parts.join('、');
}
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
export function normalizeSubmitterName(value, required = false) {
  const name = typeof value === 'string' ? value.trim() : '';
  requireValid(!required || name.length > 0, '请填写提交者姓名');
  requireValid(name.length <= 50 && !/[\u0000-\u001f\u007f]/.test(name), '提交者姓名无效');
  return name;
}

export function openStore(file, {cloudClient = null,release = null} = {}) {
  if (file !== ':memory:') mkdirSync(dirname(file), {recursive: true});
  const db = new DatabaseSync(file);
  db.exec(schema);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  if (!all('PRAGMA table_info(responses)').some(column => column.name === 'submitter_name')) {
    db.exec('ALTER TABLE responses ADD COLUMN submitter_name TEXT');
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS responses_name_unique " +
    "ON responses(version_id, submitter_name) WHERE submitter_name IS NOT NULL AND submitter_name <> ''");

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

  const useCloud = Boolean(cloudClient);
  const answersOf = row => typeof row.answers_json === 'string' ? parse(row.answers_json) : row.answers_json;
  const cloudRows = async (table, build) => {
    const query = build(cloudClient.database.from(table));
    const result = await query;
    if (result.error) {
      if (result.error.code === '23505') throw new HttpError(409, '该记录已存在，请勿重复提交');
      if (result.error.code === '42501') throw new HttpError(403, '云端权限不足');
      if (result.error.code === '42P01') throw new HttpError(500, '云端数据表尚未创建');
      throw new HttpError(502, '云端服务暂不可用：' + (result.error.message ?? '请求失败'));
    }
    return result.data ?? [];
  };

  async function cloudSubmit(id, body, test, requireName) {
    const current = version(id);
    const response = normalizeResponse(current.config, body);
    requireValid(safeId(body.submissionKey) && body.submissionKey.length >= 16, '提交编号无效');
    const name = normalizeSubmitterName(body.submitterName, requireName);
    const payload = response.answers;
    const byKey = await cloudRows('survey_responses', query => query.select('*').eq('version_id', id).eq('submission_key', body.submissionKey));
    if (byKey.length) {
      const existing = byKey[0];
      if (existing.mode !== response.mode || Boolean(existing.is_test) !== Boolean(test) ||
          (existing.submitter_name ?? '') !== name || !isDeepStrictEqual(answersOf(existing),payload)) {
        throw new HttpError(409, '提交编号已关联另一份答卷');
      }
      return {id:existing.id, duplicate:true};
    }
    if (name) {
      const byName = await cloudRows('survey_responses', query => query.select('id').eq('version_id', id).eq('submitter_name', name).limit(1));
      if (byName.length) throw new HttpError(409, '该姓名已提交过答卷，请勿重复提交');
    }
    const row = {
      id: randomUUID(), version_id:id, mode:response.mode, submission_key:body.submissionKey,
      submitter_name:name || null, is_test:Boolean(test), submitted_at:now(), answers_json:payload
    };
    const inserted = await cloudRows('survey_responses', query => query.insert(row).select());
    if (!inserted.length) throw new HttpError(502, '云端写入未返回结果');
    return {id:inserted[0].id, duplicate:false};
  }

  async function cloudResponses(id, mode = '', includeTest = false) {
    version(id);
    requireValid(!mode || Object.hasOwn(modes, mode), '答题模式无效');
    const rows = await cloudRows('survey_responses', query => {
      let next = query.select('*').eq('version_id', id).order('submitted_at', {ascending:true}).order('id', {ascending:true});
      if (mode) next = next.eq('mode', mode);
      if (!includeTest) next = next.eq('is_test', false);
      return next;
    });
    return rows.map(row => ({
      id:row.id, versionId:row.version_id, mode:row.mode, test:Boolean(row.is_test),
      submittedAt:row.submitted_at, submitterName:row.submitter_name ?? '', ...answersOf(row)
    }));
  }

  async function cloudDataSnapshot(includeTest = true) {
    const projects = all('SELECT id, name, updated_at AS updatedAt FROM projects ORDER BY updated_at DESC, id');
    const versions = all('SELECT id, project_id AS projectId, version_no AS number, created_at AS createdAt ' +
      'FROM survey_versions ORDER BY created_at, version_no');
    const rows = await cloudRows('survey_responses', query => {
      const next = query.select('*').order('submitted_at', {ascending:true}).order('id', {ascending:true});
      return includeTest ? next : next.eq('is_test', false);
    });
    const versionMap = new Map(versions.map(item => [item.id, item]));
    const projectMap = new Map(projects.map(item => [item.id, item]));
    const responses = rows.filter(row => versionMap.has(row.version_id)).map(row => {
      const version = versionMap.get(row.version_id);
      const project = projectMap.get(version.projectId);
      const answers = answersOf(row);
      return {
        id:row.id, versionId:row.version_id, versionNo:version.number,
        projectId:version.projectId, projectName:project?.name ?? '',
        mode:row.mode, test:Boolean(row.is_test), submittedAt:row.submitted_at,
        submissionKey:row.submission_key, submitterName:row.submitter_name ?? '',
        ...answers, flowRejectionReason:flowReasonText(answers.flow,'hmi'),
        flowRejectionReasonH5:flowReasonText(answers.flow,'h5'),
        flowFactorsQ4:flowFactorText(answers.flow?.visualFactors?.q4,answers.flow?.controlFactors),
        flowFactorsQ8:flowFactorText(answers.flow?.visualFactors?.q8,answers.flow?.monitoringFactors),
        raw:JSON.stringify(answers)
      };
    });
    return {generatedAt:now(), includeTest:Boolean(includeTest), projects, versions, responses,
      total:responses.length, valid:responses.filter(row => !row.test).length,
      test:responses.filter(row => row.test).length};
  }

  async function cloudAddAsset(id, filePath, mime, bytes) {
    const dataUrl = 'data:' + mime + ';base64,' + Buffer.from(bytes).toString('base64');
    const inserted = await cloudRows('uploaded_assets', query => query.insert({
      id, project_id:null, file_path:filePath, mime_type:mime, data_url:dataUrl, created_at:now()
    }).select('id'));
    if (!inserted.length) throw new HttpError(502, '云端素材写入未返回结果');
    try { addAsset(id, filePath, mime); }
    catch (error) {
      await cloudRows('uploaded_assets', query => query.delete().eq('id', id).select('id'));
      throw error;
    }
    return {id, src:'/media/' + id};
  }

  async function cloudAssetPayload(id) {
    const rows = await cloudRows('uploaded_assets', query => query.select('mime_type, data_url').eq('id', id).limit(1));
    if (!rows.length) return null;
    const match = /^data:([^;]+);base64,(.+)$/.exec(rows[0].data_url ?? '');
    if (!match) return null;
    return {mime:match[1], buffer:Buffer.from(match[2],'base64')};
  }

  const submitAsync = (...args) => useCloud ? cloudSubmit(...args) : submit(...args);
  const responsesAsync = (...args) => useCloud ? cloudResponses(...args) : responses(...args);
  const dataSnapshotAsync = (...args) => useCloud ? cloudDataSnapshot(...args) : dataSnapshot(...args);
  const addAssetAsync = (...args) => useCloud ? cloudAddAsset(...args) : addAsset(...args.slice(0,3));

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
  function publish(id,versionId = randomUUID()) {
    return transaction(() => {
      const projectData = project(id);
      const number = get('SELECT COALESCE(MAX(version_no),0) + 1 AS n FROM survey_versions WHERE project_id = ?', id).n;
      run('INSERT INTO survey_versions VALUES (?, ?, ?, ?, ?)', versionId, id, number, stringify(projectData.draft), now());
      for (const image of projectData.draft.groups.flatMap(group => group.images)) {
        run('INSERT INTO version_assets VALUES (?, ?)', versionId, image.id);
      }
      return version(versionId);
    });
  }
  function submit(id, body, test, requireName = false) {
    const current = version(id);
    const response = normalizeResponse(current.config, body);
    requireValid(safeId(body.submissionKey) && body.submissionKey.length >= 16, '提交编号无效');
    const name = normalizeSubmitterName(body.submitterName, requireName);
    const payload = stringify(response.answers);
    return transaction(() => {
      const existing = get('SELECT * FROM responses WHERE version_id = ? AND submission_key = ?', id, body.submissionKey);
      if (existing) {
        if (existing.mode !== response.mode || existing.is_test !== Number(test) ||
            (existing.submitter_name ?? '') !== name || existing.answers_json !== payload) {
          throw new HttpError(409, '提交编号已关联另一份答卷');
        }
        return {id:existing.id, duplicate:true};
      }
      if (name && get('SELECT 1 FROM responses WHERE version_id = ? AND submitter_name = ?', id, name)) {
        throw new HttpError(409, '该姓名已提交过答卷，请勿重复提交');
      }
      const responseId = randomUUID();
      try {
        run('INSERT INTO responses (id, version_id, mode, submission_key, submitter_name, is_test, submitted_at, answers_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          responseId, id, response.mode, body.submissionKey, name || null, Number(test), now(), payload);
      } catch (error) {
        if (/UNIQUE constraint failed/.test(error.message) && /submitter_name/.test(error.message)) {
          throw new HttpError(409, '该姓名已提交过答卷，请勿重复提交');
        }
        throw error;
      }
      return {id:responseId, duplicate:false};
    });
  }
  function responses(id, mode = '', includeTest = false) {
    version(id);
    requireValid(!mode || Object.hasOwn(modes, mode), '答题模式无效');
    return all('SELECT * FROM responses WHERE version_id = ? AND (? = \'\' OR mode = ?) AND (? = 1 OR is_test = 0) ORDER BY submitted_at, id',
      id, mode, mode, Number(includeTest)).map(row => ({
        id:row.id, versionId:row.version_id, mode:row.mode, test:Boolean(row.is_test),
        submittedAt:row.submitted_at, submitterName:row.submitter_name ?? '', ...parse(row.answers_json)
      }));
  }

  // 后台数据总表：跨项目、跨版本返回全部答卷，列名随 answers_json 内容自然扩展。
  function dataSnapshot(includeTest = true) {
    const projects = all('SELECT id, name, updated_at AS updatedAt FROM projects ORDER BY updated_at DESC, id');
    const versions = all('SELECT id, project_id AS projectId, version_no AS number, created_at AS createdAt ' +
      'FROM survey_versions ORDER BY created_at, version_no');
    const rows = all(`SELECT r.*, v.version_no AS version_no, v.project_id AS project_id, p.name AS project_name
      FROM responses r JOIN survey_versions v ON v.id = r.version_id JOIN projects p ON p.id = v.project_id
      WHERE ? = 1 OR r.is_test = 0 ORDER BY r.submitted_at, r.id`,Number(includeTest));
    const responses = rows.map(row => {
      const answers = parse(row.answers_json);
      return {
        id:row.id, versionId:row.version_id, versionNo:row.version_no,
        projectId:row.project_id, projectName:row.project_name,
        mode:row.mode, test:Boolean(row.is_test), submittedAt:row.submitted_at,
        submissionKey:row.submission_key, submitterName:row.submitter_name ?? '',
        ...answers, flowRejectionReason:flowReasonText(answers.flow,'hmi'),
        flowRejectionReasonH5:flowReasonText(answers.flow,'h5'),
        flowFactorsQ4:flowFactorText(answers.flow?.visualFactors?.q4,answers.flow?.controlFactors),
        flowFactorsQ8:flowFactorText(answers.flow?.visualFactors?.q8,answers.flow?.monitoringFactors),
        raw:row.answers_json
      };
    });
    return {generatedAt:now(), includeTest:Boolean(includeTest), projects, versions, responses,
      total:responses.length, valid:responses.filter(row => !row.test).length,
      test:responses.filter(row => row.test).length};
  }

  transaction(() => {
    if (get('SELECT 1 FROM projects LIMIT 1')) return;
    for (const image of starter.groups.flatMap(group => group.images)) {
      addAsset(image.id, image.src.slice(1), 'image/webp');
    }
    run('INSERT INTO projects VALUES (?, ?, ?, ?)', 'initial', starter.title, stringify(starter), now());
  });
  if (!get('SELECT 1 FROM survey_versions LIMIT 1')) publish(get('SELECT id FROM projects ORDER BY updated_at LIMIT 1').id);
  // 固定正式版本ID随代码部署恢复；不覆盖已存在的版本，也不删除历史/演练答卷。
  if (release && !get('SELECT 1 FROM survey_versions WHERE id = ?',release.id)) {
    const target=get("SELECT id FROM projects ORDER BY CASE WHEN id = 'initial' THEN 0 ELSE 1 END, updated_at LIMIT 1");
    publish(target.id,release.id);
  }

  return {
    db, asset, addAsset, project, version, copyProject, saveDraft, publish, submit, responses, dataSnapshot,
    officialVersionId:release?.id ?? null,
    submitAsync, responsesAsync, dataSnapshotAsync, addAssetAsync,
    assetPayload: id => useCloud ? cloudAssetPayload(id) : null,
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
  if (a.styleGroups !== undefined) requireValid(Array.isArray(a.styleGroups) && a.styleGroups.length === 3 && a.styleGroups.every(id => ['A','B',...(a.flow?.version===3?['none']:[])].includes(id)), '视觉风格选择无效');
  if (a.flow !== undefined) requireValid(Array.isArray(a.styleGroups) && a.styleGroups.length===3 && validFlow(a.flow,a.styleGroups), '请完成问卷，检查比较选择、关键要素、滑块和两题场景的原因');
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
    ...(a.flow ? {flow:structuredClone(a.flow)} : {}),
    ...(a.styleGroups ? {styleGroups:[...a.styleGroups]} : {}),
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
  const fields = ['id','versionId','mode','test','submittedAt','submitterName','role','groupIds','noGroupPreference',
    'shownImageIds','shownPools','imageIds','skippedImages','reasons','marks','notes','graphic','palette','styleGroups','flow',
    'flowRejectionReason','flowRejectionReasonH5','flowFactorsQ4','flowFactorsQ8'];
  const cell = value => {
    const text = value == null ? '' : typeof value === 'string' ? value : stringify(value);
    const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"','""') + '"';
  };
  return '\uFEFF' + [fields.join(','), ...rows.map(row => fields.map(key =>
    cell(key === 'flowRejectionReason' ? flowReasonText(row.flow,'hmi') :
      key === 'flowRejectionReasonH5' ? flowReasonText(row.flow,'h5') :
      key === 'flowFactorsQ4' ? flowFactorText(row.flow?.visualFactors?.q4,row.flow?.controlFactors) :
      key === 'flowFactorsQ8' ? flowFactorText(row.flow?.visualFactors?.q8,row.flow?.monitoringFactors) :
      row[key])).join(','))].join('\r\n') + '\r\n';
}
