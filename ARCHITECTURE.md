# 当前项目架构

## 1. 架构结论

本项目是一个面向小样本视觉调研的本地单体应用（V0.1），采用“原生浏览器前端 + Node.js 原生 HTTP 服务 + SQLite 文件数据库 + 本地图片目录”的轻量架构。

当前定位是 5–6 份答卷的本机或同局域网试点，不依赖 React、Vue、Express、Vite 或其他第三方 npm 包。

```text
┌──────────────────────────────────────────────────────────┐
│                         浏览器客户端                      │
│  设计师管理端  │  远程自填答题端  │  面谈协作端  │  结果页  │
└─────────────────────────┬────────────────────────────────┘
                          │ HTTP / JSON / 静态资源
                          ▼
┌──────────────────────────────────────────────────────────┐
│                   Node.js 原生 HTTP 服务                  │
│  页面与素材服务 │ 管理接口 │ 问卷接口 │ 答卷校验 │ 统计导出 │
└───────────────┬──────────────────────────┬───────────────┘
                │                          │
                ▼                          ▼
      ┌─────────────────┐          ┌──────────────────┐
      │ SQLite 数据库    │          │ 本地图片目录      │
      │ data/*.sqlite   │          │ public/assets/   │
      │ 项目/版本/答卷   │          │ data/uploads/    │
      └─────────────────┘          └──────────────────┘
```

## 2. 技术栈

| 层次 | 当前实现 | 说明 |
|---|---|---|
| 运行时 | Node.js `>=24`（当前环境为 `v22.22.2`） | 使用原生 ESM；服务依赖 `node:sqlite` |
| 服务端 | Node.js `node:http` | 无 Express 等 Web 框架 |
| 前端 | 原生 HTML / CSS / JavaScript | 后台 `/admin.js`、前台 `/survey.js` 两个独立入口，共用 ES Module 组件 |
| 数据库 | SQLite | 单文件持久化，启动时自动初始化 |
| 图片 | `public/assets/` 与 `data/uploads/` | 内置素材与导入/上传素材分开保存 |
| 测试 | Node.js `node:test` | 覆盖服务、持久化、版本隔离、提交幂等与导出 |
| 构建 | 无独立构建流程 | 源码由本地服务直接提供 |

项目没有 `dependencies`、`devDependencies` 或 npm lockfile，依赖主要来自 Node.js 内置能力。

## 3. 目录与模块职责

```text
zhinengji-visual-test/
├── README.md                  # 开发方案与验收口径（设计文档）
├── ARCHITECTURE.md            # 实现现状说明（本文）
├── server.mjs                 # 应用入口、HTTP 服务、路由、权限、静态资源
├── store.mjs                  # SQLite 数据访问、配置/答卷校验、统计、导出
├── schema.sql                 # 数据库表结构、约束和索引
├── package.json               # ESM、Node 版本和运行脚本
├── public/
│   ├── admin.html             # 后台 HTML 入口（/admin、/admin/data）
│   ├── admin.js               # 后台入口脚本，仅挂载 initAdmin()
│   ├── admin.mjs              # 后台实现：数据总表、统计、版本、预览路由
│   ├── data-table.mjs         # 后台「数据总表」：动态列、筛选、CSV 导出
│   ├── survey.html            # 前台 HTML 入口（/s/{versionId}/{mode}[/test]）
│   ├── survey.js              # 前台入口脚本，只读版本配置并挂载答题引擎
│   ├── survey.mjs             # 答题引擎（前台 + 后台预览共用）
│   ├── shared.mjs             # 两端共用的无状态工具、大图浏览与点击委托
│   ├── index.html             # 兼容入口，自动跳转 /admin
│   ├── styles.css             # 页面样式和布局
│   ├── survey-rules.mjs       # 前后端共享的调研规则
│   └── assets/                # 仓库内置图片素材
├── fixtures/
│   └── demo-config.json       # 初始问卷、题目、合集、图片和模式配置
├── scripts/
│   ├── open-demo.mjs          # 复制演示数据库并启动服务
│   ├── seed-demo.mjs          # 生成演示答卷
│   └── import-moodboard.mjs   # 导入本地 Moodboard 和图片素材
├── test/
│   └── survey.test.mjs        # Node 原生端到端测试
├── demo/
│   └── survey-demo.sqlite     # 仓库内演示数据库
└── data/                      # 运行时生成，已被 Git 忽略
    ├── survey.sqlite          # 正式本地数据
    ├── survey-demo-local.sqlite  # 演示库运行副本
    └── uploads/               # 导入或上传的图片
```

### 3.1 服务端：`server.mjs`

负责：

- 创建原生 HTTP 服务；
- 提供 `index.html`、JavaScript、CSS 和内置素材；
- 处理项目、草稿、版本、上传、问卷、答卷、统计和导出接口；
- 区分本机管理请求与局域网答题请求；
- 控制上传素材和已发布版本素材的访问范围；
- 将业务异常转换为 JSON HTTP 响应。

主要接口：

| 接口 | 用途 | 权限与关键参数 |
|---|---|---|
| `GET /api/session` | 获取当前访问会话的管理权限状态 | 公开 |
| `GET/POST /api/projects` | 查询或复制项目 | 管理员；POST 传 `{from,title}` |
| `GET/PUT /api/projects/:id/draft` | 读取或保存草稿 | 管理员；PUT 前经 `normalizeConfig()` 全量校验 |
| `GET/POST /api/projects/:id/versions` | 查询或发布试填版本 | 管理员；发布在事务内生成 `MAX(version_no)+1` 快照 |
| `POST /api/assets` | 上传素材 | 管理员；二进制 ≤ 4 MiB，魔数校验 PNG/JPEG/WebP |
| `GET /api/surveys/:id` | 读取已发布问卷 | 公开；`mode` 必填，`test=1` 需管理员 |
| `POST /api/surveys/:id/responses` | 提交答卷 | 公开；`test=1` 需管理员；返回 201 / 200 幂等 / 409 冲突 |
| `GET /api/surveys/:id/stats` | 查询统计结果 | 管理员；`mode`、`includeTest=1` |
| `GET /api/surveys/:id/export` | 导出 CSV 或 JSON | 管理员；`mode`、`includeTest=1`、`format=json` |
| `GET /api/front/surveys/:id` | 前台读取已发布问卷 | 公开；`mode` 必填，`test=1` 仅标记演练 |
| `POST /api/front/surveys/:id/responses` | 前台提交答卷 | 公开；姓名必填、同版本不重名 |
| `GET /api/admin/data` | 后台数据总表的全量数据 | 管理员；默认含演练，`includeTest=0` 排除 |

页面与静态资源白名单：`/`、`/index.html` 302 跳转到 `/admin`；`/admin`、`/admin.html`、`/admin/data` 返回后台页面；`/s/{versionId}/{mode}[/test]` 返回前台页面；`/styles.css`、`/admin.js`、`/survey.js`、`/shared.mjs`、`/survey.mjs`、`/admin.mjs`、`/data-table.mjs`、`/survey-rules.mjs` 为资源；另有图片通道 `/assets/{id}.webp`（内置）与 `/media/{id}`（上传）。

### 3.2 数据层：`store.mjs`

负责：

- 打开并初始化 SQLite；
- 从 `schema.sql` 创建表和索引；
- 读取演示配置并创建初始项目；
- 规范化、校验和保存问卷配置；
- 发布不可变版本快照；
- 校验答卷中的模式、合集、图片、理由、图形和配色引用；
- 使用提交键实现答卷幂等；
- 聚合统计并生成导出数据。

`openStore(file)` 带有**隐式写入副作用**：每次调用都会执行 `schema.sql`，若库中无项目则登记 `fixtures/demo-config.json` 的 37 张内置素材并创建 `id='initial'` 的初始项目，若库中无试填版本则自动发布 V1。因此任何调用该函数的脚本（包括 `scripts/*`）都会潜在改动目标数据库；`seed-demo.mjs` 通过「目标文件必须不存在」来避免覆盖。此外 `schema.sql` 只有 `CREATE TABLE IF NOT EXISTS`，项目没有数据库迁移机制。

### 3.3 前端：后台与前台两套独立入口

旧的单体 `public/app.js` 已删除，改为「两个入口 + 共享组件」：

| 文件 | 所属 | 职责 |
|---|---|---|
| `admin.html` / `admin.js` / `admin.mjs` | 后台 | 数据总表、答卷统计、试填版本与前台链接、设计师预览；题目改由题库同步脚本维护，后台不再编辑题目；需要 `admin` 权限 |
| `data-table.mjs` | 后台 | 数据总表的动态列、筛选、原始 JSON 展开、CSV 导出 |
| `survey.html` / `survey.js` / `survey.mjs` | 前台 | 只读已发布版本配置、五步答题、姓名必填、提交答卷；不请求任何后台接口 |
| `shared.mjs` | 共享 | 转义、请求、按钮、工作台示意、大图浏览、点击委托等无状态能力 |
| `survey.mjs` 的 `createSurvey()` | 共享 | 答题引擎；后台 `#preview/{mode}` 以 `preview=true` 复用，不写库 |

路由形态：

```text
后台  /admin             → 数据总表（默认视图）
      /admin#responses   → 答卷与统计
      /admin/data        → 数据总表（也可用 /admin#data）
      /admin#preview/remote|interview → 设计师预览（不写库）
      /                 → 302 /admin
      /index.html       → 302 /admin

前台  /s/{versionId}/remote
      /s/{versionId}/remote/test
      /s/{versionId}/interview
      /s/{versionId}/interview/test

兼容  旧 #survey/{versionId}/{mode}[/test] 由后台页面自动 location.replace 到 /s/*
```

后台只读接口新增 `GET /api/admin/data`（`assertAdmin()`，`includeTest=0` 可排除演练答卷），返回项目、版本、跨版本全部答卷及 `answers_json` 展开字段。前台仍只使用 `/api/front/surveys/*`，两端 API 不交叉。

### 3.4 共享规则：`public/survey-rules.mjs`

前端和服务端共同使用该模块，统一处理：

- `remote`（远程自填）和 `interview`（面谈协作）模式；
- 候选合集和图片池计算；
- 不同模式的图片选择上限。

这避免了“前端展示规则”和“后端校验规则”分叉。

## 4. 数据模型

```text
projects ────────< survey_versions ────────< responses
                         │
                         └────< version_assets >──── assets
```

| 表 | 作用 | 核心设计 |
|---|---|---|
| `projects` | 保存项目草稿 | `draft_json` 保存完整可编辑配置 |
| `survey_versions` | 保存发布后的问卷版本 | 发布时复制草稿，版本配置不可被后续草稿修改影响 |
| `assets` | 保存图片素材索引 | 记录图片路径、MIME 类型和创建时间 |
| `version_assets` | 维护版本与素材关系 | 约束某个版本实际引用的素材 |
| `responses` | 保存答卷 | `answers_json` 保存答题结果；`version_id + submission_key` 唯一 |

数据库已启用：

- 外键约束：`PRAGMA foreign_keys = ON`；
- JSON 合法性约束：`json_valid(...)`；
- 版本唯一约束：`UNIQUE(project_id, version_no)`；
- 答卷幂等约束：`UNIQUE(version_id, submission_key)`；
- 统计筛选索引：`responses(version_id, mode, is_test)`。

## 5. 核心业务链路

### 5.1 草稿编辑与发布

```text
加载项目
  → 修改题目/图片/规则
  → PUT 保存 draft_json
  → POST 发布版本
  → 复制为 config_json
  → 生成版本 ID 和答题链接
```

发布版本是配置快照，因此修改草稿生成 V2 后，V1 仍可读取原题目并继续关联旧答卷。

### 5.2 答题与提交

```text
读取版本配置
  → 选择合集
  → 选择精选图片和理由
  → 选择二维/立体表达
  → 选择配色
  → 确认答卷
  → POST 提交
  → 服务端重新校验并写入 SQLite
```

首次提交由前端生成 `submission_key`。网络重试时：

- 相同版本、相同提交键和相同答案：返回原答卷，避免重复计数；
- 相同提交键但答案不同：返回冲突，避免覆盖或重复写入。

### 5.3 统计与导出

```text
选择版本/模式
  → 读取 responses
  → 默认过滤测试答卷
  → 按合集、图片、理由、图形和配色聚合
  → 结果页展示
  → 导出 CSV 或 JSON
```

统计由 `summarize(config, rows)` 在内存中对答卷逐项 `filter` 完成，适合 5–6 份的小样本，数据量增大后需要改为 SQL 聚合。精选图的分母是「最终候选池呈现过该图的有效答卷数」（`shownImageIds`），而非全部答卷数；「暂时没有偏好」「无配色偏好」「跳过」分别单列。CSV 导出共 17 列，带 UTF-8 BOM，并对以 `= + @ -` 开头的单元格加 `'` 前缀以防公式注入。

## 6. 权限与部署边界

当前没有账号体系，管理权限依赖网络层信息，而非登录态：

- `admin` 的判定是 **Host 主机名属于 `localhost` / `127.0.0.1` / `[::1]`，且 `req.socket.remoteAddress` 为回环地址** 两个条件同时成立；因此从本机用内网 IP 访问也会被判为非管理员。
- 仅管理员可执行项目/草稿/版本/素材管理、统计与导出，以及 `test=1` 的演练答卷提交。非管理员访问这些接口返回 403。
- `--lan` 模式把本机所有 IPv4 地址加入 Host 白名单并监听 `0.0.0.0`，同局域网设备可打开答题链接并提交答卷，但仍是 `admin=false`。
- 非 GET 请求若携带 `Origin` 且与当前 origin 不一致，返回 403；响应统一带 `X-Content-Type-Options: nosniff`，默认 `no-store` 缓存。

**需要注意的实现边界**：

1. 图片授权由 `assetShared(id)` 判断，即素材是否被**任意**试填版本引用，并非「仅当前版本用到的图片」；且 `GET /api/surveys/:id` 会直接返回该版本全部合集的图片 `src`。因此非管理端可以请求到其它版本引用过的图片，版本隔离在素材访问层面并不严格。
2. 答卷的 `mode` 与 `submissionKey` 完全由客户端提供，服务端只校验取值合法，不校验 `mode` 是否与答题链接的入口一致；链接持有者可用不同提交键反复提交。系统没有认证、配额与限流。
3. `GET /api/surveys/:id?mode=` 中的 `mode` 仅做合法性检查，返回的 `config` 与模式无关；远程/面谈的差异由前端通过共享规则层呈现。

启动方式：

```bash
npm start                  # 本机服务，默认 127.0.0.1:3000
npm start -- --lan         # 允许同局域网设备访问答题端
npm run demo               # 使用演示数据库
npm test                   # 运行回归测试
```

## 7. 当前验证结果

已执行：

```text
node --version → v22.22.2
npm test       → 1 / 1 用例通过（TAP：tests 1，suites 0，约 271 ms）
```

该用例覆盖 SQLite 持久化、服务重启、版本隔离（V1 题干不变 / V2 新题干 / 新版本答卷为 0）、项目复制、图片上传与访问、提交幂等（重复 200 / 冲突 409 / 非法选图 400）、非法 Origin 403、模式与测试答卷筛选、CSV 与 JSON 导出。

当前数据库与素材快照（直接读取 SQLite 统计）：

| 文件 | 项目 | 版本 | 素材 | 版本-素材 | 答卷 | 是否 Git 跟踪 |
|---|---:|---:|---:|---:|---:|---|
| `data/survey.sqlite`（正式库） | 2 | 3 | 123 | 209 | 1 | 否 |
| `demo/survey-demo.sqlite`（演示库） | 1 | 1 | 37 | 37 | 6 | 是 |
| `data/survey-demo-local.sqlite`（演示副本） | 1 | 1 | 37 | 37 | 7 | 否 |

`public/assets/` 含 37 张内置 WebP；`data/uploads/` 含 Moodboard 导入与运行时上传的图片。备份须同时保留数据库文件与 `uploads/`。

注意：`package.json` 要求 Node.js `>=24`，当前环境为 Node.js `22.22.2`。本次测试仍然通过，但 `node:sqlite` 输出了实验性功能警告。正式运行前应将 Node.js 升级到项目声明的版本范围。

## 8. 架构优点

1. **部署成本低**：单个 Node.js 服务即可运行，无需独立数据库或前端构建链。
2. **规则一致性较好**：前后端复用同一个调研规则模块。
3. **版本隔离清晰**：草稿和已发布版本分离，旧答卷不受后续编辑影响。
4. **答卷写入可靠**：提交键和数据库唯一约束支持网络重试幂等。
5. **符合当前规模**：JSON 配置、SQLite 和单文件前端适合 5–6 份小样本答卷。
6. **测试覆盖关键路径**：已覆盖服务行为而不仅是单个函数。

## 9. 当前边界与后续演进方向

### 当前边界

- 管理权限不是账号认证，不适合直接暴露公网；
- 前后台已拆为独立路由与入口脚本，但仍共用同一个 Node 进程、同一个 SQLite 文件和同一份 `styles.css`；
- 后台管理接口仍散落在 `/api/projects/*`、`/api/surveys/*`、`/api/admin/data`，尚未统一到 `/api/admin/*` 前缀；
- 配置和答卷大量使用 JSON 字段，不适合高频复杂 SQL 查询；
- 没有 TypeScript、构建、Lint、CI/CD 和生产监控配置；
- 当前数据规模较小，统计采用读取答卷后即时聚合。

### 建议的演进顺序

1. **先补运行环境一致性**：升级并固定 Node.js 24+，增加版本检查和启动提示。
2. **收敛后台接口边界**：把编辑、发布、统计接口统一到 `/api/admin/*`，与前台 `/api/front/*` 完全对称，并补独立权限中间件。
3. **补充访问认证**：若需要公网或多设计师协作，引入用户认证、角色和会话机制。
4. **优化统计模型**：答卷规模增长后增加统计快照或结构化明细表。
5. **补齐工程化能力**：增加格式检查、类型检查、CI、备份策略和错误日志。

## 10. 关键文件索引

| 文件 | 作用 |
|---|---|
| `package.json` | 项目元数据、Node 版本要求和脚本 |
| `server.mjs` | HTTP 服务、路由、权限和静态资源 |
| `store.mjs` | SQLite 访问、校验、统计和导出 |
| `schema.sql` | 数据库表、约束和索引 |
| `public/admin.html` / `admin.js` / `admin.mjs` | 后台入口、挂载与实现（数据总表、统计、预览、版本与链接） |
| `public/data-table.mjs` | 后台数据总表组件 |
| `public/survey.html` / `survey.js` / `survey.mjs` | 前台入口、挂载与答题引擎 |
| `public/shared.mjs` | 前后台共用的工具与组件 |
| `public/index.html` | 兼容入口，跳转 `/admin` |
| `public/styles.css` | 页面样式 |
| `public/survey-rules.mjs` | 前后端共享调研规则 |
| `fixtures/demo-config.json` | 初始调研配置 |
| `scripts/import-moodboard.mjs` | Moodboard 导入 |
| `test/survey.test.mjs` | 核心服务回归测试 |

## 11. 前台独立化与提交者姓名（2026-12-01 变更）

按「前台展示并收集、后台分析并上传资源，先做前台」的定位做的调整：

| 项 | 变更前 | 变更后 |
|---|---|---|
| 前台入口 | `#survey/{versionId}/{mode}[/test]`，与编辑端共用页面 | `/s/{versionId}/{mode}[/test]`，由 `public/survey.html` 独立承载；旧 hash 链接自动重定向 |
| 前台接口 | 复用 `/api/surveys/*`（`test=1` 需管理员） | `GET /api/front/surveys/{id}` 读取配置、`POST /api/front/surveys/{id}/responses` 提交答卷；不设独立权限，仅保留全局 Host / Origin 校验 |
| 后台雏形 | 与答题端同页 | `index.html` + `app.js` 保留编辑、预览、统计、导出；管理接口仍需 `admin`（本轮已进一步拆为 `/admin` + `admin.js`/`admin.mjs`） |
| 提交者姓名 | 无 | 第 5 步必填输入框；`responses.submitter_name` 独立列；部分唯一索引 `UNIQUE(version_id, submitter_name) WHERE submitter_name IS NOT NULL AND submitter_name <> ''`，同版本内不允许重名、跨版本允许同名 |
| 输出 | 17 列 CSV | 新增 `submitterName` 列，统计接口的 `rows` 同步返回姓名 |

兼容与取舍：

- `openStore()` 在启动时检查 `PRAGMA table_info(responses)`，旧库自动 `ALTER TABLE ... ADD COLUMN submitter_name TEXT` 后建索引；历史答卷姓名为空且不受唯一约束影响。
- 该阶段仅分离了入口页面、URL 与 API，仍共用 `app.js` 的答题渲染逻辑；物理拆分 JS 已在第 12 节完成。
- 前台页面不请求 `/api/session` 与项目列表，不显示后台入口；409（重名或提交编号冲突）与 400 会清空本地待重试状态，允许用户改名后用新提交键重试。
- 回归测试 `test/survey.test.mjs` 现为 3 个用例，覆盖姓名必填、重名拒绝、幂等重试、SQLite 落库、CSV 导出、跨版本同名，以及本轮新增的双路由与数据总表接口。

**数据库校验命令**（在项目根目录执行，打印全部答卷及姓名）：

```bash
node -e "const{DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('data/survey.sqlite');console.table(d.prepare('SELECT id,version_id,mode,submitter_name,is_test,submitted_at,answers_json FROM responses ORDER BY submitted_at').all().map(r=>{const a=JSON.parse(r.answers_json);return{答卷编号:r.id.slice(0,8),版本:r.version_id.slice(0,8),模式:r.mode,提交者:r.submitter_name||'（历史答卷无姓名）',演练:r.is_test?'是':'否',提交时间:r.submitted_at,选组:a.groupIds.join(','),选图:a.imageIds.join(','),图形:a.graphic,配色:a.palette}}));d.close()"
```

## 12. 前后台正式分路由与后台数据总表（2026-12-01 变更）

### 12.1 两套路由

| 系统 | 入口 | 页面 / 脚本 | 说明 |
|---|---|---|---|
| 后台 | `/admin`、`/admin.html`、`/admin/data` | `admin.html` → `admin.js` → `admin.mjs` | 数据总表、统计、生成试填版、前台链接、预览；`/admin/data` 直达数据总表。题目编辑 UI 已移除 |
| 前台 | `/s/{versionId}/{mode}[/test]` | `survey.html` → `survey.js` → `survey.mjs` | 只读版本配置、答题、提交；不加载任何后台接口 |
| 兼容 | `/`、`/index.html` | 302 → `/admin` | 旧 `#survey/{versionId}/{mode}[/test]` 在后台页面自动 `location.replace` 到 `/s/*` |

后台内部视图仍用 hash：`#responses`、`#data`、`#preview/{mode}`（其余 hash 统一落到数据总表）。预览模式复用 `createSurvey({preview:true})`，不写库。

### 12.2 前端物理拆分

删除 775 行单体 `public/app.js`，改为：

- `admin.js` / `survey.js`：仅取 DOM 并挂载，不含业务逻辑；
- `admin.mjs`：数据、版本、预览路由（不再含题目编辑器）；`data-table.mjs`：数据总表组件；
- `survey.mjs`：答题引擎，前台与后台预览共用；
- `shared.mjs`：`api`、转义、按钮、工作台示意、大图浏览（`createViewer`）、点击委托（`bindClicks`）等无状态能力。

两端 API 彻底分离：前台只用 `/api/front/surveys/*`，后台用 `/api/projects/*`、`/api/surveys/*` 与新增的 `/api/admin/data`。

### 12.3 后台数据总表

`store.dataSnapshot(includeTest)` 用 `responses JOIN survey_versions JOIN projects` 一次取出跨项目、跨版本的全部答卷，把 `answers_json` 展开成对象并附带 `raw` 原文；`GET /api/admin/data` 需 `admin`，默认包含演练答卷（`includeTest=0` 排除）。

界面特性：

- 统计卡片：全部 / 有效 / 演练 / 项目数 / 版本数；
- 表格列按固定优先顺序 + `answers_json` 键自动生成并翻译成中文表头，后续改数据结构无需改前端；
- 版本、模式、演练开关、全字段关键词搜索（只重绘 `tbody`，不丢焦点）、刷新、导出当前筛选结果 CSV（BOM + 公式注入防护）；
- 每行可展开原始 `answers_json`；另有「项目与版本」小表；
- 样式在 `styles.css` 的 `.data-*` 段，粘性表头 + 横向滚动。

### 12.4 验证结果

- `npm test`：**3/3 通过**；新增用例覆盖 `/` 302、`/admin*` 与 `/s/*` 页面互不引用对方脚本、新模块可访问、`/api/admin/data` 返回全量字段与 `includeTest=0` 过滤。
- 无头 Chrome 逐个打开 `/admin`、`/admin/data`、`/admin#preview/remote`、`/s/{id}/remote/test`、`/s/{id}/interview` 与旧 hash 链接：表格 3 行、列 22 个字段、搜索「111」→ 1 行、取消演练 → 0 行、恢复 → 3 行、CSV 导出无异常、图库与面谈打点弹窗正常、旧链接正确跳转；所有页面 **JS 错误 0**。
- 当前正式库 3 份答卷全部为演练（`is_test=1`），因此「有效答卷」卡片为 0，这是数据状态而非读取错误。

### 12.5 仍待处理

- 后台管理接口尚未统一到 `/api/admin/*` 前缀（目前 `/api/admin/data` 是第一个）；
- 前后台仍共用同一 Node 进程、SQLite 文件与样式表；
- 本机模式下管理权限依旧依赖 Host + 回环地址，无账号体系；线上模式已取消口令，后台直接开放（见第 13 节）。

## 13. 线上发布

### 13.1 发布结果

- 分享链接：`https://visual-direction-survey.app.workbuddy.host/?sharecode=BVKHXSR4TY`
- 云模式下根路径 `/` 与 `/index.html` 302 到最新版本的前台答卷页（本机模式仍进 `/admin`）；受访者无需口令
- 后台入口：`https://visual-direction-survey.app.workbuddy.host/admin`（**无需口令，直接打开**）
- 前台答卷：`https://visual-direction-survey.app.workbuddy.host/s/{versionId}/{mode}`

### 13.2 线上适配改动

`server.mjs` 新增 `cloud` 模式（`node server.mjs --cloud`）：

- 监听 `process.env.PORT`，绑定 `0.0.0.0`；云模式放行任意合法 Host，并按 `X-Forwarded-Proto` 推导 Origin（默认 `https`），保证反向代理后的同域检查可用；
- 本机模式仍保持原来的 Host + 回环地址判定；云模式 `admin` 恒为 `true`，`/admin*` 与 `/api/admin/*` 直接开放；
- 原 `ADMIN_PASSWORD` / `admin_key` Cookie / `/admin/login` / `/api/admin/login` 已全部移除，不再需要口令；
- 反向代理仍会剥离 `Authorization` 头，因此不再依赖 Basic Auth。

### 13.3 数据边界与风险

- 发布包包含当前 `data/survey.sqlite`，即发布时本地的 3 份演练答卷；
- **每次重新发布都会用本地 `data/` 覆盖线上数据**，线上新增答卷在重新发布前必须先从后台导出 CSV/JSON 备份；
- 线上 SQLite 位于沙箱内，没有独立持久化声明，长期保存仍应依赖导出备份；
- 前端素材、题目、版本与答卷仍共用同一个 SQLite 文件与同一个 Node 进程；
- 当前 `npm test` 24/24 通过；线上实测：前台页 200、后台页 200、`/api/admin/data` 无需 Cookie 即可返回 200。

## 14. 云服务接入

### 14.1 环境与模块

- 应用 `wbapp_Y0V7RHHUH2RKOi7zVozsSe`（视觉方向调研工具）已开通云服务：`billingStatus=normal`、`provisionStatus=assigned`；
- 使用的模块：**Database**（答卷与上传素材）与 **Storage 的等价能力**（上传图片以 base64 存在云数据库 `uploaded_assets.data_url` 中）。未接入 WorkBuddy Auth：本项目受访者匿名，后台已取消口令、直接开放；云数据库不设 `owner_id`，因此不做用户级隔离；
- SDK：`@tencent-ai/workbuddy-cloud-sdk@dev`，Node 服务端单次初始化；配置来自 `cloud-config.json`（由 `workbuddy_cloud_service` 的 `publicConfig` 生成，含 `endpoint`、`oauthRelayBaseUrl`、`publishableKey`），源码中不硬编码 endpoint。

### 14.2 云端表结构

| 表 | 字段 | RLS |
|---|---|---|
| `survey_responses` | `id`、`version_id`、`mode`、`submission_key`、`submitter_name`、`is_test`、`submitted_at`、`answers_json(JSONB)`；唯一约束 `(version_id, submission_key)` 与 `(version_id, submitter_name)` | 开启；`anon`/`authenticated` 可 SELECT + INSERT |
| `uploaded_assets` | `id`、`project_id`、`file_path`、`mime_type`、`data_url`、`created_at` | 开启；`anon`/`authenticated` 可 SELECT + INSERT + DELETE |

安全取舍：因应用没有用户账号且需要匿名提交，表数据对所有调用者可见；不要在该环境存放敏感个人信息。若后续引入设计师登录，应补 `owner_id TEXT DEFAULT auth.uid()` 与按 owner 的 RLS。

### 14.3 代码改动

- `cloud.mjs`：初始化唯一 cloud client，统一把 `{data,error}` 转成 HTTP 语义错误；
- `store.mjs`：`openStore(file,{cloudClient})` 增加 `submitAsync`/`responsesAsync`/`dataSnapshotAsync`/`addAssetAsync`/`assetPayload`；云端模式下答卷读写与素材上传走云数据库，项目/版本/配置仍用本地 SQLite；
- `server.mjs`：`--cloud` 时把 client 注入 store；统计、导出、数据总表、提交与上传改用 async 适配器；`/media/{id}` 本地文件缺失时从 `uploaded_assets.data_url` 回退读取；
- `scripts/migrate-cloud.mjs` / `npm run migrate:cloud`：把本地 SQLite 中已有答卷与上传素材幂等迁移到云端（已执行：3 份答卷 + 86 个素材）。

### 14.4 验证结果

- `npm test`：**3/3 通过**（本地模式未受影响）；
- 云端读回：答卷 3 行、素材 86 行；
- 云端模式端到端：后台登录 200 → 答卷提交 201 → 重名 409 → 数据总表 `total=4` 且命中新答卷 → 统计 `total=4` → 素材上传 201 → `/media/{id}` 200 且字节一致 → 移除本地文件后仍从云端回退 200；
- 验证产生的 1 份答卷与 1 个素材已从云端与本地精确删除，复核回到 3 答卷 / 86 素材；
- 线上分享链接已重新发布并加载云服务代码：根路径 302 到最新版本前台答卷页，前台页 200，后台登录与数据接口正常；云端答卷不再被本地 `data/` 覆盖（云端模式以云数据库为准）；
- 沙箱部署需执行 `npm install` 安装 `@tencent-ai/workbuddy-cloud-sdk`，否则启动报 `ERR_MODULE_NOT_FOUND`（本次已把发布安装命令改为 `npm install --no-audit --no-fund`）。

## 15. 交互优化与后台精简（2026-12-02 变更）

| 项 | 变更前 | 变更后 |
|---|---|---|
| 前三题图条 | `.style-preview-a .style-image` 有 1px 黑色边框 | 删除黑边框，仅保留 `#edf0f4` 底色 |
| 展开动效 | `transition:flex`（含极大的 `flex-grow`），窄→超宽→回缩；点击图片有常驻蓝色选中描边 | 只过渡 `flex-basis`，`flex-grow` 恒 0，从 `--rest-w` 直接到 `--image-w`；hover 才展开，点击放大无选中态，键盘 `:focus-visible` 用 inset 阴影 |
| 载入期重算 | 每张图 `load` 都带过渡重算宽度 | 图片全部就绪前加 `.is-measuring` 关闭过渡，载入瞬间不跳动 |
| 局部重绘滚动 | 勾选/输入触发 `innerHTML` 重建后滚动条回顶 | `render()` 记录并恢复 `.style-scroll.scrollTop`；仅 `nextStep` / 提交完成 / `reset` 显式回顶 |
| 控件主题色 | 继承后台绿色 `--accent` / `#338e6e` 焦点描边，`outline-offset` 被滚动容器裁切 | `.style-question` 作用域统一 `#2f64f7`；文本框焦点态用蓝色 border + box-shadow，`.style-scroll` 补 7px 横向内边距 |
| 后台管理 | 五步题目编辑器、右侧预览、字段输入、素材上传/移除、保存草稿，默认 `#edit` | 删除全部编辑 UI；默认「数据总表」，保留答卷统计、预览、生成试填版、项目/版本/链接；`admin.html` 移除大图浏览 dialog |
| 第10题 | 固定 10 张 R01–R10，最多选 3 张 | 枚举题库「第10题」文件夹全部 22 张，最多选 4 张；`scripts/sync-question-bank.mjs` 自动生成 `q10-rNN.*` 并回写 `flow-rules.mjs` 生成区 |

题库素材槽位由 46 增至 58（16 + 6 + 14 + 22）。`rejectionLimit=4` 在 `flow-rules.mjs` 定义，前端提示/计数/禁用态与 `validFlow()` 后端校验共用；`zoomItemsForStep(9)` 随 `rejectionImages` 动态变化，无需改放大层代码。所有 webp 保留原始字节不做二次压缩。

新增 `test/interaction.test.mjs`；`npm test` 17/17。无头 Chrome（1440×900）验证：图条 border 0px、`transition:flex-basis`、hover 宽度 401→803 单调递增且无回弹；第4/8题滚动后勾选滚动位置不变；输入控件焦点色 `rgb(47,100,247)`；第10题 22 个选择/放大入口与「已选 0 / 4 张」；后台无编辑字段、默认显示数据总表。本轮按用户要求未发布到线上。

## 16. 第10题统一原因与标签体系（2026-12-02 变更）

| 层 | 变更前 | 变更后 |
|---|---|---|
| 答题 UI | 每张选中图片下方各一个 `textarea[data-rejection-reason=Rnn]` | 图片区下方一个 `.flow-reasons` 面板：8 类 `<fieldset>` 共 36 个 `.flow-reason-chip` 标签按钮 + 「其他原因」手写框 |
| 答案结构 | `flow.rejectionReasons: {R01:'…', R02:'…'}` | `flow.rejectionTags: string[]` + `flow.rejectionNote: string`，所有选中图片共用一份 |
| 校验 | `validFlow()` 要求每张图都有非空原因且键与图片一一对应 | `hasRejectionReason(f)` 被 `flowReady(9)` 与 `validFlow()` 共用：标签必须来自 `rejectionReasonTags` 白名单、不重复；至少 1 个标签；选 `rejectionOtherTag` 时 `rejectionNote` 必填且 ≤1000 字；`noRejection` 时三者皆空 |
| 交互动作 | 仅 `reject` / `no-rejection` | 新增 `reject-tag`（`toggle` 后用 `focusAfterRender` 恢复焦点）、`data-rejection-note` 输入只更新状态不重绘；选择「没有无法接受的风格」清空并禁用标签 |
| 后台数据 | 原因散落在 `flow` JSON 内 | `store.mjs` 的 `flowReasonText()` 生成 `flowRejectionReason` 可读列，加入 `/api/admin/data` 数据总表与 `formatCsv()`；兼容旧版逐图原因 |

`rejectionReasonGroups` / `rejectionReasonTags` / `rejectionOtherTag` 集中在 `public/flow-rules.mjs`，前端渲染与服务端 `validFlow()` 共用同一份白名单，新增标签只改这一处。标签面板保留上一轮的滚动位置恢复与 `#2f64f7` 主题色。`npm test` 20/20；本轮同样未发布到线上。

## 17. 点击闪烁修复与逐题分析（2026-12-02 变更）

| 问题 / 能力 | 实现 |
|---|---|
| 点击后图片闪烁 | `public/survey.mjs` 用 `setHtml()` 统一替换 DOM：重绘前收集已解码的 `<img>` 与前三题图条行内宽度变量，重建后按 `src + data-action/data-value/class/alt` 复用节点（`img.replaceWith`）。所有 `render()` 分支改走 `setHtml`，滚动位置恢复逻辑不变 |
| 题图重复下载 | `server.mjs` 新增 `bundledImageResponse()`：对 `/assets/style-groups|questions/*.{png,svg,webp,jpg}` 用 `size + mtime` 生成弱 ETag，`Cache-Control: no-cache`，命中 `If-None-Match` 返回 304；题库覆盖同名文件后 ETag 变化，仍能立即显示新图 |
| 后台逐题分析 | 新增 `public/analysis.mjs`（`createAnalysis`）+ `/admin#analysis` 视图；数据来自 `/api/admin/data?includeTest=1`，版本 / 模式 / 演练筛选在客户端即时重算，不重复请求 |
| 图表 | 零依赖 SVG：`pie()` 画 A/B 与有无排斥占比（单项 100% 改画整圆），`bars()` 画带缩略图的喜好率 / 标签 / 要素条形图，`axisBars()` 画第 9 题七轴 0–100 平均分 |
| 覆盖题目 | Q1–Q3 组占比 + 图片喜好率；Q4 控制要素；Q5–Q7 方案占比 + 图片喜好率；Q8 看板要素；Q9 七轴；Q10 排斥占比 / 图片被拒次数 / 原因标签 / 手写说明；另加全量图片喜好率 Top10 与旧版五步精选率 |
| 接入点 | `admin.mjs` 侧栏与路由 `analysis`、`server.mjs` 静态白名单 `/analysis.mjs`、`styles.css` 的 `.analysis-*` / `.chart-*` 样式；`test/analysis.test.mjs` 覆盖十题标题、图表结构、筛选口径与整圆边界 |

实测：勾选要素与点图选择分别复用 8/8、22/22 图片节点且无新图片请求；分析页 11 卡片 / 7 饼图 / 122 条形行 / 7 轴，切换筛选无 JS 异常。`npm test` 24/24。

## 18. 正式发布（2026-12-02）

沿用已激活的云服务应用与保留域名发布，分享链接不变：`https://visual-direction-survey.app.workbuddy.host/?sharecode=BVKHXSR4TY`。线上为 `http-service`（`npm install --no-audit --no-fund` + `npm start`，`PORT` 注入，cloud 模式绑定 `0.0.0.0`），根路径 302 到最新版本前台答卷页，后台 `/admin` 直接打开（无需口令）。

| 复核项 | 结果 |
|---|---|
| 运行模式 | `X-Survey-Runtime: cloud`、`X-Survey-Release: 2026-12-02-submit-v3` |
| 新代码 | `styles.css` / `survey.mjs` / `flow-rules.mjs` / `analysis.mjs` / `admin.mjs` / `data-table.mjs` 全部 200 且含本轮新增内容 |
| 静态资源 | 题图 `Cache-Control: no-cache` + 弱 ETag，命中 304 复用 |
| 浏览器 | 分享链接打开后前台 5/5 图片加载、`rejectionReasonGroups=8`、`rejectionImages=22`、`rejectionLimit=4`、无 JS 异常 |

网关要求首次访问分享链接写入 Cookie，之后静态资源请求凭 Cookie 放行（直接裸访问域名会返回「链接不完整」403，属预期行为）。

## 19. 第4/8题关键要素交互改造（交付包，2026-12-02）

交付任务包：`E:/智能机/交付/问卷关键要素交互demo-2026-12-02.zip`（README + `content.json` + 原型）。改动只在工作区，未发布线上。

| 项 | 实现 |
|---|---|
| 内容 | `visualFactorGroups` 六类 28 描述，英文 ID 存库、中文展示；`visualFactorsVersion = 2` |
| 答案 | `flow.version:2`，`visualFactors.q4/q8 = {selectedCategories, descriptions, unsure}`；v1 旧答卷原样保留 |
| 校验 | `validVisualFactors()` + `visualFactorsReady()`，取消大类最多 3 项，每类描述 ≤2，说不清互斥；`validFlow()` 与 `flowReady(3/7)` 共用 |
| 渲染 | `survey-flow.mjs` 的 `factors()`；`survey.mjs` 的 `factorOpen`、`syncFactorUi()`、`factor-toggle`、`factor-chip` 动作 |
| 样式 | `.factor-*` 系列，`grid-template-rows` 280ms 过渡、箭头旋转、直角、`#2f64f7`，`prefers-reduced-motion` 降级 |
| 展示 | `store.mjs` 的 `flowFactorText()` → `flowFactorsQ4/Q8` 可读列 → 数据总表、CSV；`analysis.mjs` 的 `visualFactorCard()` |
| 原型 bug | 点击 tag 冒泡命中 `.sp-detail[data-open]` 被当作展开按钮 → 容器改 `data-expanded`、箭头改 `data-toggle`、事件先处理 `[data-word]`；zip 已重打包 |

`npm test` 27/27；无头 Chrome 覆盖交付包验收要点（含 tag 连续多选不收起、收起不丢答案、六类全选、说不清互斥、返回恢复、窄屏布局、提交与后台可读列），0 JS 异常。

## 20. 第10/11题按场景拆分与 12月3日正式版（2026-12-03）

| 层 | 改动 |
|---|---|
| 题库 | `scripts/sync-question-bank.mjs` 同时枚举 `第10-11题/无法接受1`（HMI，16 张）与 `无法接受2`（Web/H5，16 张），生成 `q10-hmi-NN.*` / `q11-h5-NN.*`，回写 `flow-rules.mjs` 的两处生成区；清理旧 `q10-r*` |
| 配置 | `rejectionScenes`（hmi=step 9 / 第10题，h5=step 10 / 第11题）、`rejectionImages` / `rejectionImagesH5`（ID `H01…` / `W01…`）、`flowQuestionCount=11`、`submitStep=11`、`rejectionLimit=4` |
| 答案 | `flow.version:3`，`flow.rejections.{hmi,h5}={rejected,tags,note,none}`；`normalizeRejectionAnswer()` / `rejectionAnswer(flow,scene)` 兼容 v1/v2 单份答案 |
| 校验 | `validRejectionAnswer()` 按场景校验图片 ID 白名单、上限、36 个标签白名单、说明 ≤1000 字、`none` 互斥；`validFlow()` 分 v1/v2/v3 三条分支 |
| 前台 | `survey-flow.mjs` 的 `rejectionStep(answer,scene)` / `rejectionReasons(answer,scene)`；`survey.mjs` 的 `sceneAnswer()` 按当前题取对应答案，进度、放大标题与提交判断由常量驱动 |
| 放大 | `zoom-items.mjs` 用 `rejectionSceneForStep(step)` 取图集，第10/11题互不串图 |
| 后台 | `flowReasonText(flow,scene)` → `flowRejectionReason`（HMI）与 `flowRejectionReasonH5`（H5）可读列 + CSV；`personal-answer.mjs` 按场景分列；`analysis.mjs` 两张场景卡片，旧答卷只计入第10题 |
| 发布 | `X-Survey-Release: 2026-12-03-q10-q11-scenes-v1`；`officialRelease.id = 'release-2026-12-03'` 不变，沿用原分享链接 |

`npm test` 35/35；`node --check` 全部模块通过。旧答卷（v1/v2）不迁移、不覆盖，仍按原字段读取与统计。

## 21. 第10/11题上限与版面调整（2026-12-03 正式发布版合并）

| 层 | 改动 |
|---|---|
| 配置 | `flow-rules.mjs` 的 `rejectionLimit: 4 → 5`；提示、计数、禁用态、`validFlow()` / `validRejectionAnswer()` 与 `analysis.mjs` 说明文字全部由常量派生，无需分别硬编码 |
| 样式 | `styles.css` 的 `.flow-rejections` 网格 `repeat(5,…) → repeat(4,…)`、`gap:16px → 18px`；`.flow-reject-option > img` 高度 `clamp(120px,14vw,190px) → clamp(180px,20vw,320px)`，≤640px 断点补 `clamp(150px,36vw,220px)`；≤800px 仍 3 列、≤640px 仍 2 列 |
| 数据 | `flow.version=3`、`flow.rejections.{hmi,h5}` 结构不变，v1/v2 旧答卷兼容逻辑不变 |
| 测试 | `test/flow.test.mjs`（5 张合法 / 6 张拒绝）、`interaction.test.mjs`（常量与 CSS 断言）、`zoom.test.mjs`（计数文案 `/ 5 张`）同步更新，`npm test` 36/36 |
| 发布 | `X-Survey-Release: 2026-12-03-reject5-grid4-v1`，`officialRelease.id = 'release-2026-12-03'` 与原分享链接不变 |

## 22. 第10题素材替换与稳定槽位（2026-12-03）

| 层 | 改动 |
|---|---|
| 题库 | `第10-11题/无法接受1` 删 1 张（浅蓝底仪表卡拼图）、增 `补充.png`（德文 Formstation HMI）；`无法接受2` 不变 |
| 同步 | `sync-question-bank.mjs` 由「按文件名排序重排编号」改为「按字节匹配现有槽位」：题库图片与 `q10-hmi-NN.*` / `q11-h5-NN.*` 内容一致则复用原编号；删除腾出的空编号按最小优先分配给新增图片；空位不足才追加新编号。写入时比对目标文件字节，未变化则不落盘 |
| 结果 | 新图占用 `q10-hmi-02.png`（H02），其余 15 个 H 槽位与 16 个 W 槽位的文件名、内容、ID 全部不变；生成区仍为 16+16，重复同步幂等，历史答卷选图 ID 语义稳定 |
| 前台 | 槽位清单由 `flow-rules.mjs` 生成区驱动，未改代码；第10题仍 16 张、上限 5 张、一行 4 列 |
| 发布 | `X-Survey-Release: 2026-12-03-q10-image-replace-v1`，原分享链接不变 |

`npm test` 36/36；`cmp` 校验 `q10-hmi-02.png` 与题库 `补充.png` 字节一致。

## 23. 「都不太符合」字号统一与前三题隐藏参考图（2026-12-03）

| 层 | 改动 |
|---|---|
| 样式 | `.flow-compare-none span { font-size:18px }` 与 `.flow-option-label`（方案 A/B）一致；`.style-tiles .style-tile-none` 移除单独的 `font-size:18px`，继承 `.style-tile`（桌面 20px / ≤640px 18px），与 A/B 组选项一致 |
| 前三题 | `survey.mjs` 的 `renderStyleQuestion()`：`none = choice === 'none'` → `#style-preview` 加 `hidden` 属性，提示文案改为「本题不显示参考图」；改选 A/B 恢复 |
| 渲染 | 隐藏容器而非删除图片节点，`setHtml()` 仍按 `imageKey` 复用已解码 `<img>`，切换不重新请求、不闪烁；`zoomItemsForStep(0..2)` 在 `none` 时返回 `[]` |
| 测试 | `interaction.test.mjs` 新增字号与隐藏逻辑断言，`npm test` 40/40 |
| 发布 | `X-Survey-Release: 2026-12-03-none-font-preview-v1`，原分享链接不变 |
