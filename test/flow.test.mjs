import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newFlowAnswer,validFlow,flowReady,tendencyAxes,controlFactors,monitoringFactors,
  rejectionImages,rejectionImagesH5,rejectionImagesForScene,rejectionScenes,rejectionSceneIds,
  rejectionSceneForStep,newRejectionAnswer,validRejectionAnswer,rejectionAnswer,rejectionReady,
  rejectionLimit,rejectionReasonGroups,rejectionReasonTags,rejectionOtherTag,
  flowQuestionCount,submitStep,syncComparisonSkips,nextComparisonStep,
  visualFactorsVersion,visualFactorGroups,visualFactorIds,
  visualFactorsUnsureLabel,validVisualFactors,visualFactorsReady,setVisualFactorSelected,newVisualFactorsAnswer} from '../public/flow-rules.mjs';

function completed() {
  const f=newFlowAnswer();
  f.visualFactors.q4.selectedCategories=['color','layout'];
  f.visualFactors.q4.descriptions={color:['color_01','color_04'],layout:[]};
  f.visualFactors.q8.selectedCategories=['typography'];
  f.visualFactors.q8.descriptions={typography:['typography_01']};
  f.monitoring=['A','B','A'];
  f.tendencies=Object.fromEntries(tendencyAxes.map(([key])=>[key,50]));
  // 两题都明确选择「没有无法接受的风格」，让其它断言聚焦在被检查的字段上。
  for (const scene of rejectionSceneIds) f.rejections[scene].none=true;
  return f;
}

test('三轮均不符合时双向跳过关键要素题，改选后恢复必答；部分不符合不跳过',()=>{
  const answer={styleGroups:['none','none','none'],flow:completed()};
  answer.flow.monitoring=['none','none','none'];
  syncComparisonSkips(answer);
  assert.equal(answer.flow.visualFactors.q4.skipped,true);
  assert.equal(answer.flow.visualFactors.q8.skipped,true);
  assert.equal(nextComparisonStep(2,1,answer),4);
  assert.equal(nextComparisonStep(4,-1,answer),2);
  assert.equal(nextComparisonStep(6,1,answer),8);
  assert.equal(nextComparisonStep(8,-1,answer),6);
  assert.equal(validFlow(answer.flow,answer.styleGroups),true,'均不符合仍是有效完成的答卷');
  const forged=structuredClone(answer);forged.styleGroups[0]='A';
  assert.equal(validFlow(forged.flow,forged.styleGroups),false,'不能伪造跳题标记');
  answer.styleGroups[0]='B';answer.flow.monitoring[1]='A';
  syncComparisonSkips(answer);
  assert.equal(nextComparisonStep(2,1,answer),3);
  assert.equal(nextComparisonStep(6,1,answer),7);
  assert.equal(flowReady(3,answer.flow),false);
  assert.equal(flowReady(7,answer.flow),false);
  assert.equal(validFlow(answer.flow,answer.styleGroups),false);
});

test('第9题默认七个维度居中，可直接继续，调整单项不改变其他默认值',()=>{
  const flow=newFlowAnswer();
  assert.deepEqual(flow.tendencies,Object.fromEntries(tendencyAxes.map(([key])=>[key,50])));
  assert.equal(flowReady(8,flow),true);
  flow.tendencies.density=23;
  assert.equal(flow.tendencies.density,23);
  assert.ok(tendencyAxes.filter(([key])=>key!=='density').every(([key])=>flow.tendencies[key]===50));
});

test('取消大类后保留标签记忆，重新勾选恢复，未选标签不混入提交答案',()=>{
  const value={selectedCategories:['color','layout'],descriptions:{color:['color_01','color_03'],layout:['layout_01']},unsure:false};
  const memory={};
  setVisualFactorSelected(value,'color',false,memory);
  assert.deepEqual(memory.color,['color_01','color_03']);
  assert.ok(!Object.hasOwn(value.descriptions,'color'));
  assert.equal(validVisualFactors(value),true);
  setVisualFactorSelected(value,'color',true,memory);
  assert.deepEqual(value.descriptions.color,['color_01','color_03']);
  value.descriptions.color.push('color_04');
  assert.deepEqual(memory.color,['color_01','color_03'],'恢复后不得共享数组引用');
  setVisualFactorSelected(value,'color',false,memory);
  setVisualFactorSelected(value,'color',true,memory);
  assert.deepEqual(value.descriptions.color,['color_01','color_03','color_04']);
  const otherQuestion=newVisualFactorsAnswer();
  setVisualFactorSelected(otherQuestion,'color',true,{});
  assert.equal(otherQuestion.descriptions.color,undefined,'不同题目不得共用标签记忆');
});

test('第4/8题内容：六类 28 个描述，稳定英文 ID，描述可全选',()=>{
  assert.equal(visualFactorsVersion,2);
  assert.deepEqual(visualFactorGroups.map(group=>group.label),
    ['颜色搭配','页面布局','文字和数字','图标和图表','设备模型和示意图','面板和按钮的样子']);
  assert.equal(visualFactorGroups.reduce((sum,group)=>sum+group.descriptions.length,0),28);
  assert.equal(new Set(visualFactorIds).size,6);
  for (const group of visualFactorGroups) {
    assert.ok(group.descriptions.length>=4);
    assert.equal(new Set(group.descriptions.map(item=>item.id)).size,group.descriptions.length);
    assert.ok(group.descriptions.every(item=>item.id.startsWith(group.id+'_')));
  }
  const f=newFlowAnswer();
  assert.deepEqual(f.visualFactors.q4,{selectedCategories:[],descriptions:{},unsure:false});
  assert.deepEqual(f.visualFactors.q8,{selectedCategories:[],descriptions:{},unsure:false});
  assert.ok(!Object.hasOwn(f,'rejectionReasons'));
});

test('第4/8题大类不设上限，勾选即完成、描述选填、说不清与大类互斥',()=>{
  const f=completed();
  f.visualFactors.q4.selectedCategories=[...visualFactorIds];  // 六类全选
  f.visualFactors.q4.descriptions=Object.fromEntries(visualFactorIds.map(id=>[id,[]]));
  assert.equal(visualFactorsReady(f.visualFactors.q4),true);
  assert.equal(validVisualFactors(f.visualFactors.q4),true);
  assert.equal(flowReady(3,f),true);
  assert.equal(validFlow(f),true,'旧的最多 3 项限制已取消');
  const single=structuredClone(f);
  single.visualFactors.q4.selectedCategories=['color'];
  single.visualFactors.q4.descriptions={};
  assert.equal(flowReady(3,single),true,'只选一个大类且不填描述即可继续');
  const unsure=structuredClone(single);
  unsure.visualFactors.q4={selectedCategories:[],descriptions:{},unsure:true};
  assert.equal(flowReady(3,unsure),true,'只选「说不清」也能继续');
  assert.equal(validFlow(unsure),true);
  const mixed=structuredClone(unsure);
  mixed.visualFactors.q4.selectedCategories=['color'];
  assert.equal(validVisualFactors(mixed.visualFactors.q4),false,'说不清与大类互斥');
  const empty=structuredClone(single);
  empty.visualFactors.q4.selectedCategories=[];
  assert.equal(visualFactorsReady(empty.visualFactors.q4),false,'什么都不选不能继续');
  const allTags=structuredClone(single);
  allTags.visualFactors.q4.descriptions={color:visualFactorGroups[0].descriptions.map(item=>item.id)};
  assert.equal(validVisualFactors(allTags.visualFactors.q4),true,'具体描述不设上限，可全选');
  allTags.visualFactors.q4.descriptions.color.push('color_01');
  assert.equal(validVisualFactors(allTags.visualFactors.q4),false,'多选仍不能重复保存同一标签');
  const unknown=structuredClone(single);
  unknown.visualFactors.q4.descriptions={color:['not_a_tag']};
  assert.equal(validVisualFactors(unknown.visualFactors.q4),false);
  const stale=structuredClone(single);
  stale.visualFactors.q4.descriptions={layout:['color_01']};
  assert.equal(validVisualFactors(stale.visualFactors.q4),false,'标签必须属于所在大类');
  assert.equal(visualFactorsUnsureLabel,'整体感觉喜欢，说不清具体哪里');
});

test('第10/11题按场景拆成两题，共用 8 类 36 个原因标签',()=>{
  assert.equal(flowQuestionCount,11);
  assert.equal(submitStep,11);
  assert.deepEqual(rejectionSceneIds,['hmi','h5']);
  assert.equal(rejectionScenes.length,2);
  assert.deepEqual(rejectionScenes.map(scene=>scene.number),[10,11]);
  assert.equal(rejectionScenes[0].label,'传统工业 HMI');
  assert.equal(rejectionScenes[1].label,'Web / H5 交互风格');
  assert.equal(rejectionSceneForStep(9),'hmi');
  assert.equal(rejectionSceneForStep(10),'h5');
  assert.equal(rejectionSceneForStep(11),null);
  assert.equal(rejectionReasonGroups.length,8);
  assert.deepEqual(rejectionReasonGroups.map(group=>group.name),
    ['整体感觉','颜色明暗','布局信息','文字数字','图标图表','模型场景','面板装饰','其他']);
  assert.deepEqual(rejectionReasonGroups.at(-1).tags,['就是不喜欢',rejectionOtherTag]);
  assert.equal(rejectionReasonTags.length,36);
  assert.equal(new Set(rejectionReasonTags).size,rejectionReasonTags.length);
  for (const expected of ['老气','看起来不实用','对比不清','排版太乱','状态不清','示意图难懂','光效太多']) {
    assert.ok(rejectionReasonTags.includes(expected));
  }
  const f=newFlowAnswer();
  assert.deepEqual(f.rejections.hmi,newRejectionAnswer());
  assert.deepEqual(f.rejections.h5,newRejectionAnswer());
  assert.notEqual(f.rejections.hmi,f.rejections.h5,'两题答案必须是独立对象');
});

test('第10/11题分别纳入两个题库目录的全部图片，各限 5 张',()=>{
  assert.equal(rejectionLimit,5);
  assert.equal(rejectionImages.length,16);
  assert.equal(rejectionImagesH5.length,16);
  assert.equal(new Set([...rejectionImages,...rejectionImagesH5].map(item=>item.id)).size,32);
  assert.ok(rejectionImages.every(item=>item.id.startsWith('H')));
  assert.ok(rejectionImagesH5.every(item=>item.id.startsWith('W')));
  assert.equal(rejectionImagesForScene('hmi'),rejectionImages);
  assert.equal(rejectionImagesForScene('h5'),rejectionImagesH5);
  const f=completed();
  for (const scene of rejectionSceneIds) {
    f.rejections[scene]={rejected:rejectionImagesForScene(scene).slice(0,5).map(item=>item.id),
      tags:['太拥挤','对比不清'],note:'',none:false};
    assert.equal(validRejectionAnswer(f.rejections[scene],rejectionImagesForScene(scene)),true);
  }
  assert.equal(validFlow(f),true);
  const six=structuredClone(f);
  six.rejections.hmi.rejected.push(rejectionImages[5].id);
  assert.equal(validFlow(six),false,'第10题超过 5 张应被拒绝');
  const swapped=structuredClone(f);
  swapped.rejections.hmi.rejected=[rejectionImagesH5[0].id];
  assert.equal(validFlow(swapped),false,'第11题的图片不能填到第10题');
  const empty=structuredClone(f);
  empty.rejections.h5={rejected:[],tags:[],note:'',none:false};
  assert.equal(validFlow(empty),false,'第11题未作答不能提交');
});

test('每题共用一份统一原因：标签、其他原因手写说明与两题互不串答案',()=>{
  const f=completed();
  f.rejections.hmi={rejected:rejectionImages.slice(0,3).map(item=>item.id),
    tags:[],note:'',none:false};
  assert.equal(flowReady(9,f),false,'未勾选原因标签时不能进入下一题');
  assert.equal(validFlow(f),false);
  f.rejections.hmi.tags=['花哨','太亮','字太小'];
  assert.equal(flowReady(9,f),true);
  assert.equal(validFlow(f),true);
  assert.equal(flowReady(10,f),true,'第11题的「没有无法接受的风格」不受第10题影响');
  assert.deepEqual(rejectionAnswer(f,'h5').rejected,[],'第10题选中的图片不得混入第11题');
  assert.deepEqual(rejectionAnswer(f,'h5').tags,[],'第10题的原因标签不得混入第11题');
  assert.ok(!JSON.stringify(f).includes('rejectionReasons'),'原因不再与单张图片绑定');
  f.rejections.hmi.tags=[rejectionOtherTag];
  assert.equal(validFlow(f),false,'选择「其他原因」必须补充说明');
  f.rejections.hmi.note='  颜色与图标搭配让我看不清状态  ';
  assert.equal(validFlow(f),true);
  assert.equal(flowReady(9,f),true);
  f.rejections.hmi.note='x'.repeat(1001);
  assert.equal(validFlow(f),false);
  assert.equal(rejectionReady({rejected:[],tags:[],note:'',none:true}),true);
});

test('十一题流程校验覆盖关键要素、滑块完成与两题场景原因',()=>{
  const f=newFlowAnswer();
  assert.equal(validFlow(f),false);
  assert.equal(flowReady(3,f),false);
  assert.equal(flowReady(9,f),false);
  assert.equal(flowReady(10,f),false);
  Object.assign(f,completed());
  f.tendencies={};
  assert.equal(flowReady(8,f),false);
  assert.equal(validFlow(f),false,'滑块未确认时不应通过');
  f.tendencies=Object.fromEntries(tendencyAxes.map(([key])=>[key,50]));
  for (const scene of rejectionSceneIds) f.rejections[scene]={rejected:[rejectionImagesForScene(scene)[0].id],tags:['老气'],note:'',none:false};
  assert.equal(validFlow(f),true);
  for(const step of [3,4,5,6,7,8,9,10]) assert.ok(flowReady(step,f));
  const unknownFactor=structuredClone(f);
  unknownFactor.visualFactors.q4.selectedCategories=['配色'];
  assert.equal(validFlow(unknownFactor),false,'旧中文分类不能静默映射成新 ID');
  const missing=structuredClone(f);delete missing.tendencies.density;assert.equal(validFlow(missing),false);
  const range=structuredClone(f);range.tendencies.density=101;assert.equal(validFlow(range),false);
  const unknown=structuredClone(f);unknown.rejections.hmi.tags=['自定义标签'];assert.equal(validFlow(unknown),false);
  const duplicate=structuredClone(f);duplicate.rejections.h5.tags=['老气','老气'];assert.equal(validFlow(duplicate),false);
  const staleNote=structuredClone(f);staleNote.rejections.hmi.note='手写说明';assert.equal(validFlow(staleNote),true);
  const none=structuredClone(f);none.rejections.hmi={rejected:[],tags:[],note:'',none:true};
  assert.equal(validFlow(none),true);
  assert.equal(flowReady(9,none),true);
  const noneWithTags=structuredClone(none);noneWithTags.rejections.hmi.tags=['老气'];
  assert.equal(validFlow(noneWithTags),false);
  const legacy=structuredClone(f);
  legacy.version=1; legacy.controlFactors=controlFactors.slice(0,3);
  legacy.monitoringFactors=monitoringFactors.slice(0,3); delete legacy.visualFactors;
  Object.assign(legacy,{rejected:['R01'],rejectionTags:['老气'],rejectionNote:'',noRejection:false});
  assert.equal(validFlow(legacy),true,'v1 旧版答卷仍可读取，不被新规则清空或强行映射');
  assert.equal(flowReady(3,legacy),true);
  assert.equal(flowReady(7,legacy),true);
});

test('旧版单份第10题答卷仍可校验与读取，第11题按未作答处理',()=>{
  const f={...completed(),version:2};
  delete f.rejections;
  Object.assign(f,{rejected:['R01'],rejectionTags:['老气'],rejectionNote:'',noRejection:false});
  assert.equal(validFlow(f),true);
  assert.equal(flowReady(9,f),true);
  assert.equal(rejectionAnswer(f,'hmi').rejected[0],'R01');
  assert.deepEqual(rejectionAnswer(f,'h5'),newRejectionAnswer());
  const none={...f,noRejection:true,rejected:[],rejectionTags:[],rejectionNote:''};
  assert.equal(validFlow(none),true);
  assert.equal(flowReady(9,none),true);
});
