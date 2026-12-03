// 放大查看的图片清单：只描述「本题范围内」可见的图片，供前台与后台预览共用。
// 保持纯函数，方便在无 DOM 的 Node 测试里校验切换范围。
import {controlImages,monitoringImages,tendencyImages,tendencyAxes,
  rejectionSceneForStep,rejectionImagesForScene} from './flow-rules.mjs';

const styleSrc = src => '/assets/style-groups/' + src;
const pair = key => {
  const images = tendencyImages[key];
  return images ? [
    {src:images.left.src,label:images.left.label},
    {src:images.right.src,label:images.right.label}
  ] : [];
};

export function zoomItemsForStep(step,answer,axisKey = null) {
  if (step >= 0 && step <= 2) {
    const group = answer.styleGroups?.[step] ?? 'A';
    return (controlImages[step][group] ?? []).map((src,index) =>
      ({src:styleSrc(src),label:`第${step+1}题 · 组${group} · 参考图${index+1}`}));
  }
  if (step === 3) {
    return [0,1,2].flatMap(index => {
      const group = answer.styleGroups?.[index] ?? 'A';
      return (controlImages[index][group] ?? []).map((src,order) =>
        ({src:styleSrc(src),label:`第${index+1}题 · 组${group} · 参考图${order+1}`}));
    });
  }
  if (step >= 4 && step <= 6) {
    return monitoringImages[step-4].map(item => ({src:item.src,label:item.label}));
  }
  if (step === 7) {
    return [0,1,2].flatMap((unused,index) => {
      const group = answer.flow?.monitoring?.[index];
      if(!['A','B'].includes(group)) return [];
      const item = monitoringImages[index][group === 'A' ? 0 : 1];
      return {src:item.src,label:`第${index+5}题 · 方案${group === 'A' ? 'A' : 'B'}`};
    });
  }
  if (step === 8) {
    // 第9题只允许在同一维度的两极图片之间切换，不跨维度、不跨题。
    return pair(axisKey ?? tendencyAxes[0][0]);
  }
  // 第10/11题只能在本题场景的图片之间切换，不跨场景。
  const scene = rejectionSceneForStep(step);
  if (scene) {
    return rejectionImagesForScene(scene).map(item => ({src:item.src,label:item.label}));
  }
  return [];
}

export function parseZoomValue(step,value) {
  const raw = String(value ?? '');
  if (step === 8) {
    const split = raw.indexOf(':');
    return {axisKey:raw.slice(0,split),index:Number(raw.slice(split+1))};
  }
  return {axisKey:null,index:Number(raw)};
}
