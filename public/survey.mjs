import {newFlowAnswer,flowReady,controlFactors,monitoringFactors,tendencyAxes,controlImages} from '/flow-rules.mjs';
import {renderFlowPage} from '/survey-flow.mjs';
import {zoomItemsForStep,parseZoomValue} from '/zoom-items.mjs';
import {zoomViewer,installZoomKeys} from '/zoom.mjs';
// 前台答题引擎；后台「从第一题预览」也复用它，但 preview 模式不写库。
import {api, json, e, button, notify,
  getPools, imageLimit, roles, toggle} from '/shared.mjs';

export function createSurvey({app, config, mode, isTest = false, preview = false, front = true,
  surveyInfo = null, onExit = () => {}}) {
  let step = 0;
  let saving = false;
  let pending;
  let submitted = false;
  let completionId;
  let submissionError = '';
  let answer = newAnswer();
  const zoom = zoomViewer();
  installZoomKeys();

  function newAnswer() {
    return {groups: ['A'], noGroup: false, images: [], reasons: {}, marks: {}, notes: {},
      graphic: '', palette: 'none', role: '', flow:newFlowAnswer(), styleGroups:['A','A','A'], skipImages:false, submitterName: ''};
  }
  const pools = () => getPools(config,mode,answer.groups);
  const currentLimit = () => imageLimit(config,mode,pools());

  // 前三题：hover/focus 展开的目标宽度 = 固定高度 × 图片原始宽高比。
  // 每张图各自计算，因此宽图展开得多、窄图展开得少，而不是统一放大到固定宽度。
  let stripObserver;
  function syncStripWidths() {
    const preview = app.querySelector('.style-preview');
    if (!preview?.clientWidth || !preview.clientHeight) return;
    const strips = [...preview.querySelectorAll('.style-image')];
    if (!strips.length) return;
    const styles = getComputedStyle(preview);
    const gap = parseFloat(styles.columnGap || styles.gap || '0') || 0;
    const available = Math.max(0,preview.clientWidth - gap * (strips.length - 1));
    const firstRatio = strips.length === 3 ? 1.92 : 1.78;
    const fallback = strips.map((_,index) => index === 0 ? firstRatio : 1);
    const fallbackSum = fallback.reduce((sum,ratio) => sum + ratio,0);
    const naturals = strips.map(strip => {
      const image = strip.querySelector('img');
      return image?.naturalWidth && image?.naturalHeight
        ? preview.clientHeight * image.naturalWidth / image.naturalHeight : 0;
    });
    // 静止时按各图原始宽度等比分配，hover 时展开到该图的完整宽度；
    // 这样宽图展开得多、窄图展开得少，且每张图在静止状态下都有被遮住的部分。
    const weights = naturals.every(Boolean) ? naturals : fallback;
    const weightSum = weights.reduce((sum,weight) => sum + weight,0);
    const cap = Math.max(0,available - (strips.length - 1) * 88);
    strips.forEach((strip,index) => {
      const rest = Math.round(available * weights[index] / weightSum);
      const natural = naturals[index] ? Math.round(naturals[index])
        : Math.round(available * fallback[index] / fallbackSum);
      strip.style.setProperty('--rest-flex',weights[index] + ' 1 0%');
      strip.style.setProperty('--rest-w',rest + 'px');
      strip.style.setProperty('--image-w',natural + 'px');
      strip.style.setProperty('--max-w',cap + 'px');
    });
  }
  function watchStrips() {
    stripObserver?.disconnect();
    stripObserver = null;
    const preview = app.querySelector('.style-preview');
    if (!preview) return;
    for (const image of preview.querySelectorAll('img')) {
      if (!image.complete) image.addEventListener('load',syncStripWidths,{once:true});
    }
    if (typeof ResizeObserver !== 'undefined') {
      stripObserver = new ResizeObserver(syncStripWidths);
      stripObserver.observe(preview);
    } else {
      window.addEventListener('resize',syncStripWidths);
    }
    syncStripWidths();
  }

  function reconcileImages() {
    const allowed = new Set(pools().flatMap(pool => pool.ids));
    answer.images = answer.images.filter(id => allowed.has(id)).slice(0, currentLimit());
    for (const key of ['marks','reasons','notes']) {
      for (const id of Object.keys(answer[key])) {
        if (!answer.images.includes(id)) delete answer[key][id];
      }
    }
  }

  function renderStyleQuestion() {
    const group = answer.styleGroups[step];
    const images = controlImages[step][group].map((src,i) => [src,'第'+(step+1)+'题 组'+group+'参考图'+(i+1)]);
    return '<main class="style-question"><div class="style-scroll"><h1 tabindex="-1">请从下面两组图片中选择【视觉风格】最符合你心目中“智能机”定位的一组。</h1>' +
      '<p class="style-zoom-hint">点击参考图可放大查看，并可左右切换本组图片。</p>' +
      '<fieldset class="style-tiles"><legend class="sr-only">选择视觉风格图片组</legend>' + ['A','B'].map(id => {
        const selected = group === id;
        return '<label class="style-tile' + (selected ? ' selected' : '') + '"><input type="radio" name="style-group" data-style-group="' + id +
          '" value="' + id + '"' + (selected ? ' checked' : '') + ' aria-controls="style-preview">' +
          '<img src="/assets/style-groups/radio-' + (selected ? 'selected' : 'default') + '.svg" alt="" aria-hidden="true"><span>组' + id + '</span></label>';
      }).join('') + '</fieldset><div id="style-preview" class="style-preview style-preview-' + group.toLowerCase() + ' style-round-' + step + (images.length === 3 ? ' style-triple' : '') +
      '" role="region" aria-label="组' + group + '的' + images.length + '张参考图">' + images.map(([src,alt],index) =>
        '<figure tabindex="0" role="button" data-action="zoom-image" data-value="' + index + '" aria-label="放大查看 ' + alt + '" class="style-image zoomable style-image-' + (index+1) + '"><img src="/assets/style-groups/' + src + '" alt="' + alt + '" draggable="false"></figure>'
      ).join('') + '</div>' + (preview ? button('返回编辑','editor',{className:'plain'}) : '') + '</div>' +
      '<div class="style-confirm' + (step ? ' style-confirm-pair' : '') + '">' + (step ? button('返回上一题','back',{className:'style-next style-back'}) : '') + button('选好了','next',{className:'style-next'}) + '</div></main>';
  }

  function renderSubmitter() {
    const nameField = front && !preview
      ? '<p class="subtle" style="margin:16px 0 7px">提交者姓名（必填，同一版本内不可重复）</p>' +
        '<label class="field" style="max-width:360px"><input data-name="submitter" maxlength="50" autocomplete="name" aria-label="提交者姓名" placeholder="请输入姓名" value="' +
        e(answer.submitterName ?? '') + '"></label>'
      : '';
    return '<p class="subtle" style="margin:16px 0 7px">你的角色（选填）</p><div class="actions">' +
      roles.map(role => button(role,'role',{value:role,className:'pill',pressed:answer.role===role})).join('') +
      '</div>' + nameField;
  }

  function render() {
    if (step < 3 && !submitted) {
      app.innerHTML = renderStyleQuestion();
      watchStrips();
      return;
    }
    stripObserver?.disconnect();
    stripObserver = null;
    if (submitted) {
      app.innerHTML = '<main class="style-question submission-success"><section role="status" class="success-panel"><div class="success-check" aria-hidden="true">✓</div><p class="success-eyebrow">'+(preview?'预览已完成':'感谢参与视觉方向测验')+'</p><h1 tabindex="-1">'+(preview?'预览完成':'提交成功')+'</h1><p>'+(preview?'本次预览未保存答卷。':'你的答卷已成功保存。现在可以关闭此页面。')+'</p>'+(preview?'':'<div class="success-receipt"><span>答卷编号</span><strong>'+e(completionId)+'</strong></div>')+button('重新体验','restart',{className:'style-next'})+'</section></main>';

      return;
    }
    app.innerHTML = renderFlowPage(step,answer,{preview,saving,review:renderSubmitter,error:submissionError});
  }

  function nextStep(offset) {
    step = Math.max(0,Math.min(10,step+offset));
    render();
    window.scrollTo(0,0);
    app.querySelector('.style-scroll')?.scrollTo(0,0);
    app.querySelector('h1')?.focus({preventScroll:true});
  }

  async function submitAnswer() {
    if (saving || submitted) return;
    if (!preview) {
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
      const {submitterName, ...answers} = answer;
      const response = {mode,answers:structuredClone(answers)};
      const name = submitterName?.trim() ?? '';
      const fingerprint = JSON.stringify({...response,submitterName:name});
      if (pending && pending.fingerprint !== fingerprint) {
        notify('上次提交尚未确认。请恢复原选择后重试，以免重复计数。');
        return;
      }
      pending ??= {fingerprint, body:{...response,submitterName:name,submissionKey:key}};
      submissionError='';
      saving = true;
      render();
      try {
        const endpoint = front
          ? '/api/front/surveys/' + surveyInfo.id + '/responses'
          : '/api/surveys/' + surveyInfo.id + '/responses';
        const receipt = await api(endpoint + (isTest ? '?test=1' : ''),
          {...json('POST',pending.body), signal:AbortSignal.timeout(12000)});
        completionId = receipt.id;
      } catch (error) {
        if (error.status === 409 || error.status === 400) pending = undefined;
        submissionError='提交未成功：'+error.message+'。答案已保留，请检查后重试。';
        return;
      } finally {
        saving = false;
        render();
      }
    }
    submitted = true;
    render();
    window.scrollTo(0,0);
    app.querySelector('.style-scroll')?.scrollTo(0,0);
    app.querySelector('h1')?.focus({preventScroll:true});
  }

  function reset() {
    step = 0;
    answer = newAnswer();
    pending = undefined;
    submissionError = '';
    submitted = false;
    render();
  }

  function handleInput(event) {
    const target = event.target;
    if (target.dataset.factor) {
      const key=target.dataset.factor;
      const options=key==='controlFactors'?controlFactors:monitoringFactors;
      answer.flow[key]=toggle(answer.flow[key],options[Number(target.value)],3);
      render();
      app.querySelector('[data-factor="'+key+'"][value="'+target.value+'"]')?.focus({preventScroll:true});
    }
    if (target.dataset.monitoring !== undefined) {
      answer.flow.monitoring[Number(target.dataset.monitoring)]=target.value;
      render();
      app.querySelector('[data-monitoring][value="'+target.value+'"]')?.focus({preventScroll:true});
    }
    if (target.dataset.tendency) {
      const key=target.dataset.tendency;
      answer.flow.tendencies[key]=Number(target.value);
      const axis=tendencyAxes.find(x=>x[0]===key);
      const value=Number(target.value);
      app.querySelector('#value-'+key).textContent=value===50?'居中':(value<50?'偏向'+axis[2]:'偏向'+axis[3])+' · '+value;
      app.querySelector('#tendency-count').textContent='已确认 '+Object.keys(answer.flow.tendencies).length+' / 7 项';
    }
    if (target.dataset.rejectionReason) answer.flow.rejectionReasons[target.dataset.rejectionReason]=target.value;
    if (step>=3&&step<10) {
      const next=app.querySelector('[data-action="next"]');
      if(next) next.disabled=!flowReady(step,answer.flow)||saving;
    }
    if (target.dataset.styleGroup && target.checked) {
      actions['choose-group'](target.dataset.styleGroup);
      app.querySelector('[data-style-group="' + target.dataset.styleGroup + '"]')?.focus({preventScroll:true});
    }
    if (target.dataset.note) answer.notes[target.dataset.note] = target.value;
    if (target.dataset.name === 'submitter') {
      answer.submitterName = target.value;
      const next = app.querySelector('[data-action="next"]');
      if (next) next.disabled = !target.value.trim() || saving;
    }
  }

  const actions = {
    editor: onExit,
    'zoom-image': value => {
      const {axisKey,index} = parseZoomValue(step,value);
      zoom.open(zoomItemsForStep(step,answer,axisKey),index,`第 ${step+1} / 10 题 · 图片放大查看`);
    },
    'zoom-prev': () => zoom.move(-1),
    'zoom-next': () => zoom.move(1),
    'zoom-close': () => zoom.close(),
    'neutral-axes': () => { for(const [key] of tendencyAxes) answer.flow.tendencies[key]??=50; render(); },
    reject: id => {
      answer.flow.noRejection=false;
      answer.flow.rejected=toggle(answer.flow.rejected,id,3);
      for(const key of Object.keys(answer.flow.rejectionReasons)) if(!answer.flow.rejected.includes(key)) delete answer.flow.rejectionReasons[key];
      render();
    },
    'no-rejection': () => { answer.flow.noRejection=!answer.flow.noRejection; answer.flow.rejected=[]; answer.flow.rejectionReasons={}; render(); },
    'choose-group': value => {
      if (!['A','B'].includes(value)) return;
      answer.styleGroups[step] = value;
      if (step === 0) answer.groups = [value];
      answer.noGroup = false;
      reconcileImages();
      render();
    },
    'choose-image': value => {
      answer.skipImages = false;
      answer.images = toggle(answer.images,value,currentLimit());
      reconcileImages();
      render();
    },
    reason: value => {
      const split = value.indexOf('|');
      const id = value.slice(0,split);
      const tag = value.slice(split+1);
      answer.reasons[id] = toggle(answer.reasons[id] ?? [],tag,2);
      render();
    },
    graphic: value => { answer.graphic = value; render(); },
    color: value => { answer.palette = value; render(); },
    role: value => { answer.role = answer.role === value ? '' : value; render(); },
    skip: () => {
      if (step === 0) {
        answer.noGroup = !answer.noGroup;
        answer.groups = [];
        reconcileImages();
        render();
      } else if (step === 1) {
        answer.skipImages = true;
        answer.images = [];
        reconcileImages();
        nextStep(1);
      } else if (step === 2) {
        answer.graphic = 'skip';
        nextStep(1);
      } else if (step === 3) {
        answer.palette = 'skip';
        nextStep(1);
      }
    },
    back: () => nextStep(-1),
    next: () => {
      if (step === 1) answer.skipImages = true;
      if (step === 2) answer.graphic = 'none';
      if (step>=3 && step<10 && !flowReady(step,answer.flow)) return;
      return step === 10 ? submitAnswer() : nextStep(1);
    },
    restart: reset
  };

  return {render, reset, actions, handleInput, getAnswer:() => answer};
}
