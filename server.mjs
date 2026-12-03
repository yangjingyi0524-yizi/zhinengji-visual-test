import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, stat, writeFile, unlink } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { formatCsv, HttpError, openStore, summarize } from './store.mjs';
import { cloud as cloudSdk } from './cloud.mjs';
import { modes } from './public/survey-rules.mjs';
import {dateRangeError,inSubmissionRange} from './public/date-range.mjs';
import {officialRelease} from './public/release.mjs';
import cloudConfig from './cloud-config.json' with {type:'json'};

const root = dirname(fileURLToPath(import.meta.url));
const localhost = ['localhost','127.0.0.1','[::1]'];
// 后台与前台是两个互不重叠的页面入口：/admin* 只服务后台，/s/* 只服务前台。
const pageFiles = new Map([
  ['/admin','admin.html'], ['/admin.html','admin.html'], ['/admin/data','admin.html'],
  ['/survey.html','survey.html']
]);
const allowedTypes = new Map([
  ['/styles.css','text/css; charset=utf-8'],
  ['/flow-rules.mjs','text/javascript; charset=utf-8'], ['/survey-flow.mjs','text/javascript; charset=utf-8'],
  ['/admin.js','text/javascript; charset=utf-8'], ['/survey.js','text/javascript; charset=utf-8'],
  ['/shared.mjs','text/javascript; charset=utf-8'], ['/survey.mjs','text/javascript; charset=utf-8'],
  ['/admin.mjs','text/javascript; charset=utf-8'], ['/data-table.mjs','text/javascript; charset=utf-8'],
  ['/analysis.mjs','text/javascript; charset=utf-8'],
  ['/date-range.mjs','text/javascript; charset=utf-8'],
  ['/release.mjs','text/javascript; charset=utf-8'], ['/personal-answer.mjs','text/javascript; charset=utf-8'],
  ['/survey-rules.mjs','text/javascript; charset=utf-8'],
  ['/zoom.mjs','text/javascript; charset=utf-8'], ['/zoom-items.mjs','text/javascript; charset=utf-8']
]);
const bundledImageTypes = new Map([
  ['png','image/png'], ['svg','image/svg+xml'], ['webp','image/webp'], ['jpg','image/jpeg']
]);
const testOnlyMessage = '管理操作请在运行服务的电脑上使用 localhost 打开';

function respond(res, status, data, type = 'application/json; charset=utf-8', headers = {}) {
  res.writeHead(status, {'Content-Type':type, ...headers});
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}

async function body(req, max) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes <= max) chunks.push(chunk);
  }
  if (bytes > max) throw new HttpError(413,'上传内容太大');
  return Buffer.concat(chunks);
}
async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) throw new HttpError(415,'需要 JSON 请求');
  const data = await body(req, 768 * 1024);
  try {
    const value = JSON.parse(data.toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid');
    return value;
  } catch {
    throw new HttpError(400,'请求数据格式不正确');
  }
}

function detectImage(data) {
  if (data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return ['png','image/png'];
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return ['jpg','image/jpeg'];
  if (data.toString('ascii',0,4) === 'RIFF' && data.toString('ascii',8,12) === 'WEBP') return ['webp','image/webp'];
  throw new HttpError(415,'仅支持 PNG、JPEG 和 WebP 图片');
}

function defaultSurveyPath(store) {
  if (store.officialVersionId) return '/s/'+store.officialVersionId+'/remote';
  const [project] = store.projects();
  if (!project) return null;
  const [version] = store.versions(project.id);
  return version ? '/s/' + version.id + '/remote' : null;
}

async function fileResponse(res, file, type, cache = false) {
  const details = await stat(file).catch(() => null);
  if (!details?.isFile()) throw new HttpError(404,'文件不存在');
  res.writeHead(200, {'Content-Type':type,'Content-Length':details.size,
    'Cache-Control':cache ? 'public, max-age=3600' : 'no-store'});
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

// 题库图片文件名固定但内容会被整体覆盖：用 size+mtime 生成 ETag，浏览器每次重验，
// 命中 304 时直接复用已解码图片，既不会闪，也不会因为强缓存用到旧图。
async function bundledImageResponse(res, file, type, req) {
  const details = await stat(file).catch(() => null);
  if (!details?.isFile()) throw new HttpError(404,'文件不存在');
  const etag = 'W/"' + details.size.toString(16) + '-' + Math.floor(details.mtimeMs).toString(16) + '"';
  const headers = {'Content-Type':type,'Cache-Control':'no-cache','ETag':etag};
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304,headers);
    return res.end();
  }
  res.writeHead(200,{...headers,'Content-Length':details.size});
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

export function buildServer({databasePath = resolve(root,'data/survey.sqlite'), dataPath = dirname(databasePath), lan = false, cloud = false, cloudClient = null, release = null, publicOrigin = process.env.PUBLIC_ORIGIN ?? cloudConfig.endpoint} = {}) {
  const store = openStore(databasePath,{cloudClient,release});
  const allowedHosts = new Set(localhost);
  if (lan) {
    for (const entry of Object.values(networkInterfaces()).flat()) {
      if (entry?.family === 'IPv4') allowedHosts.add(entry.address);
    }
  }
  const server = createServer(async (req,res) => {
    res.setHeader('X-Survey-Release','2026-12-03-none-font-preview-v1');
    res.setHeader('X-Survey-Runtime',cloud ? 'cloud' : 'local');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    try {
      const host = req.headers.host ?? '';
      if (!/^(?:[a-z0-9.-]+|\[::1\])(?::[0-9]{1,5})?$/i.test(host)) throw new HttpError(400,'访问地址无效');
      const forwardedProto = req.headers['x-forwarded-proto'];
      const proto = cloud ? (typeof forwardedProto === 'string' ? forwardedProto : 'https') : 'http';
      const origin = new URL(proto + '://' + host);
      if (!cloud && !allowedHosts.has(origin.hostname)) throw new HttpError(400,'请使用 localhost 或当前电脑的内网地址');
      const url = new URL(req.url, origin);
      if (url.origin !== origin.origin) throw new HttpError(400,'访问地址无效');
      const path = url.pathname;
      const method = req.method;
      // 云模式已取消后台登录口令，后台与数据接口直接开放；本机模式仍限定回环地址。
      const admin = cloud ||
        (localhost.includes(origin.hostname) &&
        ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress));
      const assertAdmin = () => { if (!admin) throw new HttpError(403,testOnlyMessage); };
      // The proxy may forward an internal Host/protocol. Match the configured public
      // origin instead of trusting client-supplied forwarded headers or dropping CSRF checks.
      const expectedOrigin = cloud ? new URL(publicOrigin).origin : origin.origin;
      if (method !== 'GET' && req.headers.origin && req.headers.origin !== expectedOrigin) {
        throw new HttpError(403,'请求来源与当前页面不一致');
      }
      if (method === 'GET' && (path === '/' || path === '/index.html')) {
        const target = cloud ? defaultSurveyPath(store) : null;
        res.writeHead(302,{Location:target ?? '/admin'});
        return res.end();
      }
      if (method === 'GET' && pageFiles.has(path)) {
        return await fileResponse(res,resolve(root,'public',pageFiles.get(path)),'text/html; charset=utf-8');
      }
      if (method === 'GET' && allowedTypes.has(path)) {
        return await fileResponse(res,resolve(root,'public',path.slice(1)),allowedTypes.get(path));
      }
      // 随问卷打包的题图（前三题组图、第5–10题素材）是公开静态资源，不依赖后台上传素材表。
      const bundledImage = /^\/assets\/(?:style-groups|questions|icons)\/[A-Za-z0-9_-]+\.(png|svg|webp|jpg)$/.exec(path);
      if (method === 'GET' && bundledImage) {
        // 题图会按题库更新覆盖同名文件，用 ETag 重验，保证换图后立即可见。
        return await bundledImageResponse(res,resolve(root,'public',path.slice(1)),
          bundledImageTypes.get(bundledImage[1]),req);
      }
      if (method === 'GET' && /^\/s\/[A-Za-z0-9_-]+\/(remote|interview)(?:\/test)?$/.test(path)) {
        return await fileResponse(res,resolve(root,'public','survey.html'),'text/html; charset=utf-8');
      }
      let match = /^\/(assets|media)\/([A-Za-z0-9_-]{1,80})(?:\.(webp))?$/.exec(path);
      if (method === 'GET' && match) {
        const [, catalog,id,ext] = match;
        const asset = store.asset(id);
        if (!asset || (!admin && !store.assetShared(id))) throw new HttpError(404,'图片不存在');
        if (catalog === 'assets' && ext && asset.file_path === 'assets/' + id + '.webp') {
          return await fileResponse(res,resolve(root,'public',asset.file_path),asset.mime_type,true);
        }
        if (catalog === 'media' && !ext && asset.file_path.startsWith('uploads/')) {
          const local = resolve(dataPath,'uploads',basename(asset.file_path));
          const details = await stat(local).catch(() => null);
          if (details?.isFile()) return await fileResponse(res,local,asset.mime_type);
          const payload = await store.assetPayload(id);
          if (payload) {
            res.writeHead(200,{'Content-Type':payload.mime,'Content-Length':payload.buffer.length,'Cache-Control':'no-store'});
            return res.end(payload.buffer);
          }
          throw new HttpError(404,'图片不存在');
        }
        throw new HttpError(404,'图片不存在');
      }
      if (path === '/api/session' && method === 'GET') return respond(res,200,{admin});
      if (path === '/api/admin/data' && method === 'GET') {
        assertAdmin();
        return respond(res,200,await store.dataSnapshotAsync(url.searchParams.get('includeTest') !== '0'));
      }
      match = /^\/api\/front\/surveys\/([A-Za-z0-9_-]+)(?:\/(responses))?$/.exec(path);
      if (match) {
        const [, id, action] = match;
        const mode = url.searchParams.get('mode') ?? '';
        const isTest = url.searchParams.get('test') === '1';
        if (!action && method === 'GET') {
          if (!Object.hasOwn(modes,mode)) throw new HttpError(400,'请选择答题模式');
          const version = store.version(id);
          return respond(res,200,{id, number:version.number, config:version.config, test:isTest});
        }
        if (action === 'responses' && method === 'POST') {
          const submitted = await store.submitAsync(id,await jsonBody(req),isTest,true);
          return respond(res,submitted.duplicate ? 200 : 201,submitted);
        }
      }
      if (path === '/api/projects') {
        assertAdmin();
        if (method === 'GET') return respond(res,200,store.projects());
        if (method === 'POST') {
          const {from,title} = await jsonBody(req);
          if (from != null && typeof from !== 'string') throw new HttpError(400,'项目编号无效');
          return respond(res,201,store.copyProject(from,title));
        }
      }
      if (path === '/api/assets' && method === 'POST') {
        assertAdmin();
        const image = await body(req,4*1024*1024);
        const [ext,mime] = detectImage(image);
        const id = randomUUID();
        const name = id + '.' + ext;
        await mkdir(resolve(dataPath,'uploads'),{recursive:true});
        const file = resolve(dataPath,'uploads',name);
        await writeFile(file,image,{flag:'wx'});
        try { return respond(res,201,await store.addAssetAsync(id,'uploads/' + name,mime,image)); }
        catch (error) { await unlink(file); throw error; }
      }
      match = /^\/api\/projects\/([A-Za-z0-9_-]+)\/(draft|versions)$/.exec(path);
      if (match) {
        assertAdmin();
        const [, id, action] = match;
        if (action === 'draft' && method === 'GET') return respond(res,200,store.project(id));
        if (action === 'draft' && method === 'PUT') return respond(res,200,store.saveDraft(id,await jsonBody(req)));
        if (action === 'versions' && method === 'GET') return respond(res,200,store.versions(id));
        if (action === 'versions' && method === 'POST') return respond(res,201,store.publish(id));
      }
      match = /^\/api\/surveys\/([A-Za-z0-9_-]+)(?:\/(responses|stats|export))?$/.exec(path);
      if (match) {
        const [, id, action] = match;
        const mode = url.searchParams.get('mode') ?? '';
        const isTest = url.searchParams.get('test') === '1';
        if (!action && method === 'GET') {
          if (!Object.hasOwn(modes,mode)) throw new HttpError(400,'请选择答题模式');
          if (isTest) assertAdmin();
          const version = store.version(id);
          return respond(res,200,{id, number:version.number, config:version.config});
        }
        if (action === 'responses' && method === 'POST') {
          if (isTest) assertAdmin();
          const submitted = await store.submitAsync(id,await jsonBody(req),isTest);
          return respond(res,submitted.duplicate ? 200 : 201,submitted);
        }
        if ((action === 'stats' || action === 'export') && method === 'GET') {
          assertAdmin();
          const version = store.version(id);
          const range = {from:url.searchParams.get('from') ?? '',to:url.searchParams.get('to') ?? ''};
          const rangeError = dateRangeError(range);
          if (rangeError) throw new HttpError(400,rangeError);
          const rows = (await store.responsesAsync(id,mode,url.searchParams.get('includeTest') === '1'))
            .filter(row => inSubmissionRange(row.submittedAt,range));
          if (action === 'stats') return respond(res,200,{...summarize(version.config,rows),rows});
          if (url.searchParams.get('format') === 'json') {
            return respond(res,200,{version, rows},undefined,{'Content-Disposition':'attachment; filename="survey-v' + version.number + '.json"'});
          }
          return respond(res,200,formatCsv(rows),'text/csv; charset=utf-8',
            {'Content-Disposition':'attachment; filename="survey-v' + version.number + '.csv"'});
        }
      }
      throw new HttpError(404,'未找到页面或接口');
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (!(error instanceof HttpError)) console.error(error);
      respond(res,error.status ?? 500,{error:error.status ? error.message : '本机服务发生错误，请查看终端'});
    }
  });
  server.once('close',() => store.db.close());
  return {server, store};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { loadEnvFile(resolve(root,'.env')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const lan = process.argv.includes('--lan');
  // Published apps can launch this file directly without npm scripts or flags.
  // Use production storage/auth by default; local authoring is an explicit choice.
  const cloud = !process.argv.includes('--local') && !lan;
  const args = process.argv.slice(2).filter(value => !['--lan','--cloud','--local'].includes(value));
  const databasePath = args[0] ? resolve(args[0]) : undefined;
  const port = Number(process.env.PORT ?? 3000);
  const {server} = buildServer({databasePath,lan,cloud,cloudClient:cloud ? cloudSdk : null,release:officialRelease});
  server.listen(port,cloud || lan ? '0.0.0.0' : '127.0.0.1',() => {
    console.log('设计师入口 http://localhost:' + port);
    if (cloud) console.log('线上模式：外部 Host 已放行，后台无需口令，数据写入云端数据库');
    if (lan) for (const item of Object.values(networkInterfaces()).flat()) {
      if (!item.internal && item.family === 'IPv4') console.log('局域网 http://' + item.address + ':' + port);
    }
  });
}
