import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {zoomItemsForStep,parseZoomValue} from '../public/zoom-items.mjs';
import {newFlowAnswer,controlImages,monitoringImages,rejectionImages,rejectionImagesH5,tendencyImages,tendencyAxes,
  rejectionReasonGroups,rejectionReasonTags} from '../public/flow-rules.mjs';

// 浏览器模块使用 /xxx.mjs 绝对地址，Node 测试里复制到临时目录并改成相对地址。
async function loadRenderFlow() {
  const directory = await mkdtemp(join(tmpdir(),'zoom-render-'));
  for (const file of ['flow-rules.mjs','survey-rules.mjs','shared.mjs','survey-flow.mjs']) {
    const source = await readFile(join(process.cwd(),'public',file),'utf8');
    await writeFile(join(directory,file),source.replace(/from '\/([\w-]+\.mjs)'/g,"from './$1'"));
  }
  const {renderFlowContent} = await import(pathToFileURL(join(directory,'survey-flow.mjs')).href);
  return {renderFlowContent,cleanup:() => rm(directory,{recursive:true,force:true})};
}

const answer = {styleGroups:['A','B','A'],flow:{...newFlowAnswer(),monitoring:['A','B','A']}};
const reviewCount = controlImages.reduce((sum,set,index) => sum + set[answer.styleGroups[index] ?? 'A'].length,0);

test('放大查看的图片清单严格限定在本题范围内',()=>{
  assert.equal(zoomItemsForStep(0,answer).length,controlImages[0].A.length);
  assert.equal(zoomItemsForStep(2,answer).length,controlImages[2].A.length);
  assert.equal(zoomItemsForStep(2,{styleGroups:['A','B','B']}).length,controlImages[2].B.length);
  assert.equal(zoomItemsForStep(3,answer).length,reviewCount);
  assert.equal(zoomItemsForStep(4,answer).length,2);
  assert.equal(zoomItemsForStep(5,answer).length,2);
  assert.equal(zoomItemsForStep(6,answer).length,2);
  assert.equal(zoomItemsForStep(7,answer).length,3);
  assert.equal(zoomItemsForStep(7,answer)[1].src,monitoringImages[1][1].src);
  assert.equal(zoomItemsForStep(9,answer).length,rejectionImages.length);
  assert.equal(zoomItemsForStep(9,answer).at(-1).src,rejectionImages.at(-1).src);
  assert.equal(zoomItemsForStep(10,answer).length,rejectionImagesH5.length);
  assert.equal(zoomItemsForStep(10,answer).at(-1).src,rejectionImagesH5.at(-1).src);
  assert.notEqual(zoomItemsForStep(9,answer)[0].src,zoomItemsForStep(10,answer)[0].src);
  for(const step of [0,2,3,4,5,6,7,9,10]) {
    for(const item of zoomItemsForStep(step,answer)) assert.ok(item.src && item.label);
  }
});

test('第9题只在当前维度的两极之间切换，不跨维度',()=>{
  for(const [key] of tendencyAxes) {
    const items = zoomItemsForStep(8,answer,key);
    assert.equal(items.length,2);
    assert.equal(items[0].src,tendencyImages[key].left.src);
    assert.equal(items[1].src,tendencyImages[key].right.src);
    for(const [other] of tendencyAxes) {
      if(other === key) continue;
      assert.ok(!items.some(item => item.src === tendencyImages[other].left.src));
    }
  }
  assert.deepEqual(parseZoomValue(8,'density:1'),{axisKey:'density',index:1});
  assert.deepEqual(parseZoomValue(5,'1'),{axisKey:null,index:1});
});

test('选择类图片使用独立放大按钮，纯展示图直接点击放大',async()=>{
  const {renderFlowContent,cleanup} = await loadRenderFlow();
  try {
    const q5 = renderFlowContent(4,answer);
    assert.equal((q5.match(/type="radio"/g) ?? []).length,3);
    assert.ok(q5.includes('value="none"') && q5.includes('都不太符合'));
    assert.equal((q5.match(/class="zoom-button"/g) ?? []).length,2);
    assert.ok(!q5.includes('class="zoomable" data-action="zoom-image" data-value="0"'));

    const q4 = renderFlowContent(3,answer);
    assert.equal((q4.match(/class="zoomable" data-action="zoom-image"/g) ?? []).length,reviewCount);
    assert.ok(q4.includes('data-value="0"') && q4.includes(`data-value="${reviewCount-1}"`));
    const mixed={...answer,styleGroups:['none','B','none'],flow:{...answer.flow,monitoring:['none','A','none']}};
    const mixedControl=renderFlowContent(3,mixed);
    assert.equal(zoomItemsForStep(3,mixed).length,controlImages[1].B.length);
    assert.ok(!mixedControl.includes('第1题 · 组none') && !mixedControl.includes('第3题 · 组none'));
    assert.equal((mixedControl.match(/class="zoomable" data-action="zoom-image"/g) ?? []).length,controlImages[1].B.length);
    assert.equal(zoomItemsForStep(7,mixed).length,1);
    assert.equal(zoomItemsForStep(7,mixed)[0].src,monitoringImages[1][0].src);
    assert.equal((renderFlowContent(7,mixed).match(/class="zoomable" data-action="zoom-image"/g) ?? []).length,1);

    const q9 = renderFlowContent(8,answer);
    assert.equal((q9.match(/data-action="zoom-image" data-value="[^"]+:[01]"/g) ?? []).length,14);
    assert.ok(q9.includes('data-value="density:0"') && q9.includes('data-value="density:1"'));

    const q10 = renderFlowContent(9,answer);
    assert.equal((q10.match(/class="zoom-button"/g) ?? []).length,rejectionImages.length);
    assert.equal((q10.match(/data-action="reject"/g) ?? []).length,rejectionImages.length);
    assert.ok(q10.includes('data-value="0"') && q10.includes('data-value="' + (rejectionImages.length-1) + '"'));
    assert.match(q10,/已选 0 \/ 5 张/);
    // 原因改为一份统一的分类标签答案，不再按每张图渲染一个文本框。
    assert.equal((q10.match(/class="flow-reason-group"/g) ?? []).length,rejectionReasonGroups.length);
    assert.equal((q10.match(/data-action="reject-tag"/g) ?? []).length,rejectionReasonTags.length);
    assert.ok(q10.includes('统一回答') && q10.includes('已选 0 个原因标签'));
    assert.ok(!q10.includes('data-rejection-reason'));
    const q11 = renderFlowContent(10,answer);
    assert.equal((q11.match(/class="zoom-button"/g) ?? []).length,rejectionImagesH5.length);
    assert.equal((q11.match(/data-action="reject"/g) ?? []).length,rejectionImagesH5.length);
    assert.equal((q11.match(/data-action="reject-tag"/g) ?? []).length,rejectionReasonTags.length);
    assert.match(q11,/已选 0 \/ 5 张/);
    // 两题场景各自独立保存，互不影响。
    const twoScenes={...answer,flow:{...answer.flow,rejections:{
      hmi:{rejected:[rejectionImages[0].id],tags:['老气'],note:'',none:false},
      h5:{rejected:[],tags:[],note:'',none:true}}}};
    assert.match(renderFlowContent(9,twoScenes),/已选 1 \/ 5 张/);
    const h5Html=renderFlowContent(10,twoScenes);
    assert.match(h5Html,/已选 0 \/ 5 张/);
    assert.ok(h5Html.includes('已选择「没有无法接受的风格」'));
  } finally {
    await cleanup();
  }
});

test('放大层使用固定画布与右上角关闭，不再渲染底部说明文字',async()=>{
  const [source,css] = await Promise.all([
    readFile(join(process.cwd(),'public','zoom.mjs'),'utf8'),
    readFile(join(process.cwd(),'public','styles.css'),'utf8')
  ]);
  assert.ok(!source.includes('zoom-heading') && !source.includes('zoom-caption'));
  assert.ok(source.includes('zoom-status') && source.includes('sr-only'));
  assert.match(css,/\.zoom-stage\s*\{[^}]*width:84vw; height:84vh/);
  assert.match(css,/\.zoom-stage img\s*\{[^}]*object-fit:contain/);
  assert.match(css,/\.zoom-close\s*\{[^}]*right:/);
  assert.match(css,/\.zoom-prev\s*\{[^}]*left:/);
});

test('所有图片槽位都指向存在且格式正确的素材文件',async()=>{
  const paths = [
    ...controlImages.flatMap(set => ['A','B'].flatMap(group => set[group].map(file => 'style-groups/'+file))),
    ...monitoringImages.flat().map(item => item.src.replace('/assets/','')),
    ...Object.values(tendencyImages).flatMap(pair => [pair.left.src,pair.right.src]).map(src => src.replace('/assets/','')),
    ...rejectionImages.map(item => item.src.replace('/assets/','')),
    ...rejectionImagesH5.map(item => item.src.replace('/assets/',''))
  ];
  const expected = controlImages.reduce((sum,set) => sum + set.A.length + set.B.length,0) +
    monitoringImages.flat().length + Object.keys(tendencyImages).length * 2 +
    rejectionImages.length + rejectionImagesH5.length;
  assert.equal(paths.length,expected);
  const magic = {'.png':[0x89,0x50,0x4e,0x47],'.jpg':[0xff,0xd8],'.webp':[0x52,0x49,0x46,0x46]};
  for (const relative of paths) {
    const file = join(process.cwd(),'public','assets',relative);
    const info = await stat(file);
    assert.ok(info.size > 1000,relative + ' 文件过小');
    const head = await readFile(file);
    const ext = extname(relative);
    if (ext === '.svg') assert.match(head.subarray(0,200).toString('utf8'),/<svg|<\?xml/,relative);
    else assert.deepEqual([...head.subarray(0,magic[ext].length)],magic[ext],relative + ' 格式与扩展名不符');
  }
});
