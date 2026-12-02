import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newFlowAnswer,validFlow,flowReady,tendencyAxes,controlFactors,monitoringFactors,
  rejectionImages,rejectionLimit,rejectionReasonGroups,rejectionReasonTags,rejectionOtherTag,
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
  return f;
}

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
  f.noRejection=true;  // 本测试只关注关键要素，第10题明确选「没有无法接受的风格」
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

test('第10题原因标签体系覆盖 8 类 36 个选项，并含手动输入的「其他原因」',()=>{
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
  assert.deepEqual(f.rejectionTags,[]);
  assert.equal(f.rejectionNote,'');
});

test('第10题纳入题库全部图片，可选上限为 4 张',()=>{
  assert.equal(rejectionLimit,4);
  assert.ok(rejectionImages.length>=22,'题库第10题图片应全部纳入');
  assert.equal(new Set(rejectionImages.map(item=>item.id)).size,rejectionImages.length);
  const four=completed();
  four.rejected=rejectionImages.slice(0,4).map(item=>item.id);
  four.rejectionTags=['太拥挤','对比不清'];
  assert.equal(validFlow(four),true);
  const five=structuredClone(four);
  five.rejected.push(rejectionImages[4].id);
  assert.equal(validFlow(five),false);
});

test('第10题统一回答：一份标签答案适用于所有选中的图片',()=>{
  const f=completed();
  f.rejected=rejectionImages.slice(0,3).map(item=>item.id);
  assert.equal(flowReady(9,f),false,'未勾选原因标签时不能进入下一题');
  assert.equal(validFlow(f),false);
  f.rejectionTags=['花哨','太亮','字太小'];
  assert.equal(flowReady(9,f),true);
  assert.equal(validFlow(f),true);
  assert.ok(!JSON.stringify(f).includes('rejectionReasons'),'原因不再与单张图片绑定');
  f.rejectionTags=[rejectionOtherTag];
  assert.equal(validFlow(f),false,'选择「其他原因」必须补充说明');
  f.rejectionNote='  颜色与图标搭配让我看不清状态  ';
  assert.equal(validFlow(f),true);
  assert.equal(flowReady(9,f),true);
  f.rejectionNote='x'.repeat(1001);
  assert.equal(validFlow(f),false);
});

test('十题流程校验覆盖关键要素、滑块完成与统一原因',()=>{
  const f=newFlowAnswer();
  assert.equal(validFlow(f),false);
  assert.equal(flowReady(3,f),false);
  Object.assign(f,completed());
  f.tendencies={};
  assert.equal(flowReady(8,f),false);
  assert.equal(validFlow(f),false,'滑块未确认且第10题未选原因');
  f.tendencies=Object.fromEntries(tendencyAxes.map(([key])=>[key,50]));
  f.rejected=['R01']; f.rejectionTags=['老气'];
  assert.equal(validFlow(f),true);
  for(const step of [3,4,5,6,7,8,9]) assert.ok(flowReady(step,f));
  const unknownFactor=structuredClone(f);
  unknownFactor.visualFactors.q4.selectedCategories=['配色'];
  assert.equal(validFlow(unknownFactor),false,'旧中文分类不能静默映射成新 ID');
  const missing=structuredClone(f);delete missing.tendencies.density;assert.equal(validFlow(missing),false);
  const range=structuredClone(f);range.tendencies.density=101;assert.equal(validFlow(range),false);
  const unknown=structuredClone(f);unknown.rejectionTags=['自定义标签'];assert.equal(validFlow(unknown),false);
  const duplicate=structuredClone(f);duplicate.rejectionTags=['老气','老气'];assert.equal(validFlow(duplicate),false);
  const staleNote=structuredClone(f);staleNote.rejectionNote='手写说明';assert.equal(validFlow(staleNote),true);
  const none=structuredClone(f);none.noRejection=true;none.rejected=[];none.rejectionTags=[];none.rejectionNote='';
  assert.equal(validFlow(none),true);
  assert.equal(flowReady(9,none),true);
  const noneWithTags=structuredClone(none);noneWithTags.rejectionTags=['老气'];assert.equal(validFlow(noneWithTags),false);
  const legacy=structuredClone(f);
  legacy.version=1; legacy.controlFactors=controlFactors.slice(0,3);
  legacy.monitoringFactors=monitoringFactors.slice(0,3); delete legacy.visualFactors;
  assert.equal(validFlow(legacy),true,'旧版答卷仍可读取，不被新规则清空或强行映射');
  assert.equal(flowReady(3,legacy),true);
  assert.equal(flowReady(7,legacy),true);
});
