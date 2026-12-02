import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const read = name => readFile(join(process.cwd(),'public',name),'utf8');
const readScript = name => readFile(join(process.cwd(),'scripts',name),'utf8');

test('前三题参考图条无黑色边框、无常驻选中态，展开只插值 flex-basis', async()=>{
  const [css,engine] = await Promise.all([read('styles.css'),read('survey.mjs')]);
  assert.ok(!css.includes('.style-preview-a .style-image { border: 1px solid #000 }'));
  assert.ok(!css.includes('--rest-flex'),'不应再动画 flex-grow');
  assert.ok(!css.includes('.style-preview .style-image:focus { outline'),'点击放大不应留下选中描边');
  assert.ok(!css.includes(':is(:hover,:focus)'),'hover 不应由焦点状态触发');
  assert.match(css,/transition:flex-basis \.45s/);
  assert.match(css,/\.style-preview:has\(\.style-image:hover\) \.style-image:hover/);
  assert.match(css,/\.style-preview \.style-image:focus-visible \{ box-shadow:inset/);
  assert.match(css,/\.style-preview\.is-measuring \.style-image \{ transition:none \}/);
  assert.match(engine,/classList\.add\('is-measuring'\)/);
  assert.ok(engine.includes("setProperty('--rest-w'"));
  assert.ok(engine.includes("setProperty('--min-w'"));
  assert.ok(!engine.includes("--rest-flex"));
});

test('局部重绘复用已解码图片节点，避免每次点击重新请求题图', async()=>{
  const [engine,server] = await Promise.all([
    read('survey.mjs'),readFile(join(process.cwd(),'server.mjs'),'utf8')
  ]);
  assert.match(engine,/function setHtml\(html\)/);
  assert.match(engine,/img\.replaceWith\(old\)/);
  assert.match(engine,/stripStyles/);
  assert.equal((engine.match(/app\.innerHTML = /g) ?? []).length,1,'只允许在 setHtml 内替换 DOM');
  assert.match(engine,/setHtml\(renderFlowPage\(/);
  assert.match(engine,/setHtml\(renderStyleQuestion\(\)\)/);
  assert.match(server,/async function bundledImageResponse/);
  assert.match(server,/res\.writeHead\(304,headers\)/);
  assert.match(server,/'Cache-Control':'no-cache'/);
});

test('局部重绘保留内容区滚动位置，只有换题与提交完成才回到顶部', async()=>{
  const engine = await read('survey.mjs');
  assert.match(engine,/function render\(\{keepScroll = true\} = \{\}\)/);
  assert.match(engine,/function restoreScroll\(position\)/);
  assert.match(engine,/app\.querySelector\('\.style-scroll'\)\?\.scrollTop \?\? 0/);
  assert.match(engine,/render\(\{keepScroll:false\}\)/);
  const inputStart = engine.indexOf('function handleInput(');
  const inputEnd = engine.indexOf('const actions = {');
  assert.ok(inputStart >= 0 && inputEnd > inputStart);
  assert.ok(!engine.slice(inputStart,inputEnd).includes('scrollTo(0,0)'),'勾选/输入处理不应重置滚动');
});

test('前台控件焦点/选中态统一蓝 #2f64f7，激活态不被滚动容器裁切', async()=>{
  const css = await read('styles.css');
  const globalGreen = css.indexOf('outline: 2px solid #338e6e');
  const scopedBlue = css.indexOf('.style-question :is(button,input,textarea,select,a):focus-visible');
  assert.ok(globalGreen >= 0 && scopedBlue > globalGreen,'前台应覆盖后台绿色焦点描边');
  assert.match(css,/\.style-question \.flow-reasons textarea:focus \{[^}]*outline:none; border-color:#2f64f7/);
  assert.match(css,/\.style-question \.pill\[aria-pressed=true\] \{[^}]*#2f64f7/);
  assert.match(css,/scrollbar-gutter:stable; padding:0 7px/);
});

test('后台管理移除题目编辑界面，保留数据总表与统计', async()=>{
  const [admin,html,entry] = await Promise.all([read('admin.mjs'),read('admin.html'),read('admin.js')]);
  for (const removed of ['editorPanel','editorSteps','data-field','data-upload','data-list',
    'renderEditorPreview','setValue','uploadImages','saveDraft','createViewer']) {
    assert.ok(!admin.includes(removed),'后台仍残留 '+removed);
  }
  assert.ok(!html.includes('id="viewer"'));
  assert.match(admin,/view = 'data'/);
  assert.match(admin,/dataTable\.panel\(\)/);
  assert.match(entry,/initAdmin\(\{app:/);
});

test('第10题槽位由题库目录全量生成，可选上限为 4 张', async()=>{
  const [rules,flow,script] = await Promise.all([
    read('flow-rules.mjs'),read('survey-flow.mjs'),readScript('sync-question-bank.mjs')
  ]);
  assert.match(rules,/export const rejectionLimit = 4;/);
  assert.match(rules,/\/\/ BEGIN Q10 SOURCES[\s\S]*const rejectionSources = \[[\s\S]*\/\/ END Q10 SOURCES/);
  assert.match(script,/readdirSync\(q10Dir/);
  assert.match(script,/writeFileSync\(rulesPath/);
  assert.match(flow,/rejectionLimit/);
  assert.match(flow,/最多选择 '\+rejectionLimit\+' 张/);
});

test('第10题统一回答原因：分类标签、手写说明与后台可读列', async()=>{
  const [rules,flow,engine,css,store,table] = await Promise.all([
    read('flow-rules.mjs'),read('survey-flow.mjs'),read('survey.mjs'),read('styles.css'),
    readFile(join(process.cwd(),'store.mjs'),'utf8'),read('data-table.mjs')
  ]);
  assert.match(rules,/export const rejectionReasonGroups = \[[\s\S]*'面板装饰'[\s\S]*'其他'/);
  assert.match(rules,/export const rejectionOtherTag = '其他原因';/);
  assert.match(rules,/export function hasRejectionReason/);
  assert.ok(!rules.includes('rejectionReasons'));
  assert.match(flow,/rejectionReasons\(answer\)[\s\S]*flow-reason-group/);
  assert.match(flow,/data-rejection-note/);
  assert.ok(!flow.includes('data-rejection-reason'));
  assert.match(engine,/'reject-tag': value =>/);
  assert.match(engine,/answer\.flow\.rejectionNote=target\.value/);
  assert.match(engine,/focusAfterRender\(app,'reject-tag',value\)/);
  assert.ok(!engine.includes('rejectionReasons'));
  assert.match(css,/\.flow-reason-chip\[aria-pressed=true\] \{[^}]*#2f64f7/);
  assert.match(css,/\.style-question \.flow-reasons textarea:focus \{[^}]*border-color:#2f64f7/);
  assert.match(store,/function flowReasonText\(flow\)/);
  assert.match(store,/'flowRejectionReason','flowFactorsQ4','flowFactorsQ8'/);
  assert.match(table,/flowRejectionReason:'第10题不接受原因'/);
});

test('第4/8题交付包交互：无上限、勾选即展开、单项展开、收起不丢答案', async()=>{
  const [rules,flow,engine,css,store,table] = await Promise.all([
    read('flow-rules.mjs'),read('survey-flow.mjs'),read('survey.mjs'),read('styles.css'),
    readFile(join(process.cwd(),'store.mjs'),'utf8'),read('data-table.mjs')
  ]);
  // 内容与答案结构来自 content.json / answer-example.json
  assert.match(rules,/export const visualFactorsVersion = 2;/);
  assert.match(rules,/id:'color',label:'颜色搭配'/);
  assert.match(rules,/id:'panels_controls',label:'面板和按钮的样子'/);
  assert.match(rules,/visualFactors:\{q4:newVisualFactorsAnswer\(\),q8:newVisualFactorsAnswer\(\)\}/);
  assert.ok(!/data-factor="controlFactors"/.test(flow));
  assert.ok(!/最多 3 项/.test(flow));
  assert.match(flow,/data-factor-group="/);
  assert.match(flow,/data-action="factor-toggle"/);
  assert.match(flow,/aria-expanded="/);
  assert.match(flow,/data-factor-unsure/);
  assert.match(flow,/'factor-chip'/);
  assert.match(flow,/factor-detail/);
  assert.match(rules,/具体喜欢哪里？选填，可多选，不设上限/);
  assert.match(rules,/具体描述选填，选好方面就能继续/);
  assert.match(flow,/visualFactorsDetailHint/);
  assert.match(flow,/visualFactorsFooterHint/);
  // 状态更新只同步 DOM，不整页重绘，保证 280ms 过渡与焦点不中断
  assert.match(engine,/function syncFactorUi\(\)/);
  assert.match(engine,/factorOpen\[factorKey\(\)\] = id/);
  assert.match(engine,/setVisualFactorSelected\(data,id,target.checked,factorTagMemory\[factorKey\(\)\]\)/);
  assert.match(engine,/setVisualFactorSelected\(data,id,false,factorTagMemory\[factorKey\(\)\]\)/);
  assert.ok(!/answer\.flow\[key\]=toggle/.test(engine),'不应保留旧的最多 3 项勾选逻辑');
  // 直角、280ms 高度过渡、箭头旋转、减少动态效果
  assert.match(css,/\.factor-row \{[^}]*border-radius:0/);
  assert.match(css,/\.factor-chip \{[^}]*border-radius:0/);
  assert.match(css,/\.factor-toggle \{[^}]*border-radius:0/);
  assert.match(css,/\.factor-detail \{[^}]*grid-template-rows:0fr; transition:grid-template-rows 280ms/);
  assert.match(css,/\.factor-toggle\[data-open=true\] \.factor-chevron \{ transform:rotate\(225deg\)/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css,/\.factor-label input \{[^}]*accent-color:#2f64f7/);
  // 保存、后台可读列与导出兼容旧答卷
  assert.match(store,/function flowFactorText\(value,legacy\)/);
  assert.match(store,/具体描述未填/);
  assert.match(store,/旧版分类：/);
  assert.match(table,/flowFactorsQ4:'第4题关键要素'/);
  assert.match(table,/flowFactorsQ8:'第8题关键要素'/);
});
