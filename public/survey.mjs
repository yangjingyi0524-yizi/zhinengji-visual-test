import {newFlowAnswer,flowReady,tendencyAxes,controlImages,
  rejectionLimit,rejectionReasonTags,rejectionOtherTag,visualFactorGroups,
  visualFactorsUnsureLabel,setVisualFactorSelected,
  submitStep,flowQuestionCount,rejectionSceneForStep,comparisonChoices,comparisonNoneLabel,syncComparisonSkips,nextComparisonStep} from '/flow-rules.mjs';
import {renderFlowPage} from '/survey-flow.mjs';
import {zoomItemsForStep,parseZoomValue} from '/zoom-items.mjs';
import {zoomViewer,installZoomKeys} from '/zoom.mjs';
// 前台答题引擎；后台「从第一题预览」也复用它，但 preview 模式不写库。
import {api, json, e, button, notify, focusAfterRender,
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
  // 第4/8题当前展开的大类；undefined 表示首次进入，自动展开最后一次勾选的类。
  const factorOpen = {q4:undefined,q8:undefined};
  const factorTagMemory = {q4:{},q8:{}};
  const stylePreviewGroups=['A','A','A'];
  const zoom = zoomViewer();
  installZoomKeys();

  function newAnswer() {
    return {groups: ['A'], noGroup: false, images: [], reasons: {}, marks: {}, notes: {},
      graphic: '', palette: 'none', role: '', flow:newFlowAnswer(), styleGroups:['A','A','A'], skipImages:false, submitterName: ''};
  }
  const pools = () => getPools(config,mode,answer.groups);
  const currentLimit = () => imageLimit(config,mode,pools());
  // 第10题（传统工业 HMI）与第11题（Web / H5）各有一份独立答案。
  const sceneAnswer = () => {
    const scene = rejectionSceneForStep(step);
    if (!scene) return null;
    answer.flow.rejections ??= {hmi:{rejected:[],tags:[],note:'',none:false},h5:{rejected:[],tags:[],note:'',none:false}};
    return answer.flow.rejections[scene] ??= {rejected:[],tags:[],note:'',none:false};
  };

  // 前三题：hover 展开的目标宽度 = 固定高度 × 图片原始宽高比。
  // 只给 CSS 一个明确的静止宽度和目标宽度，动效只插值 flex-basis，
  // 不再动画 flex-grow，避免先冲过头再缩回来的「撞击抖动」。
  let stripObserver;
  function syncStripWidths() {
    const preview = app.querySelector('.style-preview');
    if (!preview?.clientWidth || !preview.clientHeight) return;
    const strips = [...preview.querySelectorAll('.style-image')];
    if (!strips.length) return;
    const styles = getComputedStyle(preview);
    const gap = parseFloat(styles.columnGap || styles.gap || '0') || 0;
    const available = Math.max(0,preview.clientWidth - gap * (strips.length - 1));
    const fallback = strips.map((_,index) => index === 0 ? 1.92 : 1);
    const fallbackSum = fallback.reduce((sum,ratio) => sum + ratio,0);
    const naturals = strips.map(strip => {
      const image = strip.querySelector('img');
      return image?.naturalWidth && image?.naturalHeight
        ? preview.clientHeight * image.naturalWidth / image.naturalHeight : 0;
    });
    const weights = naturals.every(Boolean) ? naturals : fallback;
    const weightSum = weights.reduce((sum,weight) => sum + weight,0);
    const minWidth = Math.max(24,Math.min(88,Math.round(available / (strips.length * 4))));
    const cap = Math.max(0,available - (strips.length - 1) * minWidth);
    strips.forEach((strip,index) => {
      const rest = Math.round(available * weights[index] / weightSum);
      const natural = naturals[index] ? Math.round(naturals[index])
        : Math.round(available * fallback[index] / fallbackSum);
      strip.style.setProperty('--rest-w',rest + 'px');
      strip.style.setProperty('--image-w',natural + 'px');
      strip.style.setProperty('--max-w',cap + 'px');
      strip.style.setProperty('--min-w',minWidth + 'px');
    });
  }
  function watchStrips() {
    stripObserver?.disconnect();
    stripObserver = null;
    const preview = app.querySelector('.style-preview');
    if (!preview) return;
    preview.classList.add('is-measuring');
    const images = [...preview.querySelectorAll('img')];
    const settle = () => {
      if (!preview.isConnected) return;
      syncStripWidths();
      if (images.every(image => image.complete)) {
        requestAnimationFrame(() => preview.classList.remove('is-measuring'));
      }
    };
    for (const image of images) {
      if (!image.complete) {
        image.addEventListener('load',settle,{once:true});
        image.addEventListener('error',settle,{once:true});
      }
    }
    if (typeof ResizeObserver !== 'undefined') {
      stripObserver = new ResizeObserver(syncStripWidths);
      stripObserver.observe(preview);
    } else {
      window.addEventListener('resize',syncStripWidths);
    }
    settle();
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
    const choice=answer.styleGroups[step];
    const none = choice === 'none';
    const group = stylePreviewGroups[step];
    const images = controlImages[step][group].map((src,i) => [src,'第'+(step+1)+'题 组'+group+'参考图'+(i+1)]);
    // 选「都不太符合」时隐藏参考图区域；保留已解码的 <img> 节点，改选 A/B 时不会重新加载闪烁。
    return '<main class="style-question"><div class="style-scroll"><h1 tabindex="-1">请比较A、B组图片，选择【视觉风格】更符合你心目中“智能机”定位的一组；也可以选择“都不太符合”。</h1>' +
      '<p class="style-zoom-hint">' + (none ? '已选择「都不太符合」，本题不显示参考图；改选 A / B 组可重新查看。'
        : '点击参考图可放大查看，并可左右切换本组图片。选择“都不太符合”也可以直接继续。') + '</p>' +
      '<fieldset class="style-tiles"><legend class="sr-only">选择视觉风格图片组</legend>' + comparisonChoices.map(id => {
        const selected = choice === id;
        return '<label class="style-tile'+(id==='none'?' style-tile-none':'') + (selected ? ' selected' : '') + '"><input type="radio" name="style-group" data-style-group="' + id +
          '" value="' + id + '"' + (selected ? ' checked' : '') + ' aria-controls="style-preview">' +
          '<img src="/assets/style-groups/radio-' + (selected ? 'selected' : 'default') + '.svg" alt="" aria-hidden="true"><span>' + (id==='none'?comparisonNoneLabel:id+'组图片') + '</span></label>';
      }).join('') + '</fieldset><div id="style-preview" class="style-preview style-preview-' + group.toLowerCase() + ' style-round-' + step + (images.length === 3 ? ' style-triple' : '') +
      '"' + (none ? ' hidden' : '') + ' role="region" aria-label="组' + group + '的' + images.length + '张参考图">' + images.map(([src,alt],index) =>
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

  // 勾选、输入等局部重绘会整体替换 innerHTML，必须把内容区滚动位置带回去；
  // 只有换题 / 提交完成才显式回到顶部（见 nextStep / submitAnswer）。
  function restoreScroll(position) {
    if (position > 0) {
      const scroller = app.querySelector('.style-scroll');
      if (scroller) scroller.scrollTop = position;
    }
  }

  // 局部重绘会整体替换 innerHTML。题图是 no-store，新建的 <img> 会重新请求并解码，
  // 表现为每次点击都「闪一下」。把已解码的 img 节点按 src + 关键属性复用到新 DOM，
  // 并带回前三题图条的行内宽度变量，使重绘前后画面完全一致。
  const imageKey = node => [node.getAttribute('src'),node.getAttribute('data-action') ?? '',
    node.getAttribute('data-value') ?? '',node.className,node.getAttribute('alt') ?? ''].join('|');
  function setHtml(html) {
    const images = [...app.querySelectorAll('img[src]')].map(node => ({node,key:imageKey(node)}));
    const stripStyles = [...app.querySelectorAll('.style-image')].map(node => node.style.cssText);
    app.innerHTML = html;
    const pool = new Map();
    for (const item of images) {
      if (!pool.has(item.key)) pool.set(item.key,[]);
      pool.get(item.key).push(item.node);
    }
    for (const img of app.querySelectorAll('img[src]')) {
      const queue = pool.get(imageKey(img));
      const old = queue?.[0];
      if (old?.complete && old.naturalWidth > 0) { img.replaceWith(old); queue.shift(); }
    }
    [...app.querySelectorAll('.style-image')].forEach((strip,index) => {
      if (stripStyles[index]) strip.style.cssText = stripStyles[index];
    });
  }

  // 第4/8题用局部同步代替整页重绘：保留 DOM 节点，280ms 高度过渡与箭头旋转才能播放，
  // 同时焦点、滚动位置和已解码图片都不会被打断。
  const factorKey = () => step===3 ? 'q4' : 'q8';
  const factorData = () => answer.flow.visualFactors[factorKey()];
  function syncFactorUi() {
    const root = app.querySelector('.factor-groups');
    if (!root) return;
    const key = factorKey();
    const data = factorData();
    const labelOf = id => visualFactorGroups.find(group => group.id===id)?.label ?? id;
    for (const row of root.querySelectorAll('.factor-row')) {
      const id = row.dataset.group;
      const selected = data.selectedCategories.includes(id);
      const open = factorOpen[key]===id;
      const picked = data.descriptions[id] ?? [];
      row.dataset.selected = String(selected);
      row.querySelector('[data-factor-group]').checked = selected;
      const toggle = row.querySelector('.factor-toggle');
      toggle.dataset.open = String(open);
      toggle.setAttribute('aria-expanded',String(open));
      toggle.setAttribute('aria-label',(open?'收起':'展开')+labelOf(id)+'的选填描述');
      const detail = row.querySelector('.factor-detail');
      detail.dataset.open = String(open);
      detail.setAttribute('aria-hidden',String(!open));
      if (open) detail.removeAttribute('inert'); else detail.setAttribute('inert','');
      for (const chip of row.querySelectorAll('.factor-chip')) {
        const tag = chip.dataset.value.split(':')[1];
        const active = picked.includes(tag);
        chip.setAttribute('aria-pressed',String(active));
        chip.disabled = !selected;
      }
    }
    app.querySelector('[data-factor-unsure]').checked = data.unsure;
    app.querySelector('[data-factor-count]').textContent = data.unsure
      ? '已选择：'+visualFactorsUnsureLabel : '已选 '+data.selectedCategories.length+' 项';
    const next = app.querySelector('[data-action="next"]');
    if (next) next.disabled = !flowReady(step,answer.flow) || saving;
  }

  function render({keepScroll = true} = {}) {
    const position = keepScroll ? app.querySelector('.style-scroll')?.scrollTop ?? 0 : 0;
    if (step===3 || step===7) {
      const key = factorKey();
      if (factorOpen[key]===undefined)
        factorOpen[key] = answer.flow.visualFactors[key].selectedCategories.at(-1) ?? null;
    }
    if (step < 3 && !submitted) {
      setHtml(renderStyleQuestion());
      watchStrips();
      restoreScroll(position);
      return;
    }
    stripObserver?.disconnect();
    stripObserver = null;
    if (submitted) {
      setHtml('<main class="style-question submission-success"><section role="status" class="success-panel"><div class="success-check" aria-hidden="true">✓</div><p class="success-eyebrow">'+(preview?'预览已完成':'感谢参与视觉方向测验')+'</p><h1 tabindex="-1">'+(preview?'预览完成':'提交成功')+'</h1><p>'+(preview?'本次预览未保存答卷。':'你的答卷已成功保存。现在可以关闭此页面。')+'</p>'+(preview?'':'<div class="success-receipt"><span>答卷编号</span><strong>'+e(completionId)+'</strong></div>')+button('重新体验','restart',{className:'style-next'})+'</section></main>');
      restoreScroll(position);
      return;
    }
    setHtml(renderFlowPage(step,answer,{preview,saving,review:renderSubmitter,error:submissionError,
      visualFactorOpen:factorOpen}));
    restoreScroll(position);
  }

  function nextStep(offset) {
    syncComparisonSkips(answer);
    step = nextComparisonStep(step,offset,answer);
    render({keepScroll:false});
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
    render({keepScroll:false});
    window.scrollTo(0,0);
    app.querySelector('.style-scroll')?.scrollTo(0,0);
    app.querySelector('h1')?.focus({preventScroll:true});
  }

  function reset() {
    step = 0;
    answer = newAnswer();
    for (const key of ['q4','q8']) { factorTagMemory[key]={}; factorOpen[key]=undefined; }
    stylePreviewGroups.fill('A');
    pending = undefined;
    submissionError = '';
    submitted = false;
    render({keepScroll:false});
  }

  function handleInput(event) {
    const target = event.target;
    if (target.dataset.factorGroup) {
      const id = target.dataset.factorGroup;
      const data = factorData();
      setVisualFactorSelected(data,id,target.checked,factorTagMemory[factorKey()]);
      if (target.checked) {
        factorOpen[factorKey()] = id;           // 勾选即展开，同时收起此前展开的类
      } else {
        if (factorOpen[factorKey()]===id) factorOpen[factorKey()] = null;
      }
      syncFactorUi();
      return;
    }
    if (target.hasAttribute('data-factor-unsure')) {
      const data = factorData();
      data.unsure = target.checked;
      if (data.unsure) {
        for (const id of [...data.selectedCategories])
          setVisualFactorSelected(data,id,false,factorTagMemory[factorKey()]);
        data.descriptions={}; factorOpen[factorKey()]=null;
      }
      syncFactorUi();
      return;
    }
    if (target.dataset.monitoring !== undefined) {
      answer.flow.monitoring[Number(target.dataset.monitoring)]=target.value;
      syncComparisonSkips(answer);
      render();
      app.querySelector('[data-monitoring][value="'+target.value+'"]')?.focus({preventScroll:true});
    }
    if (target.dataset.tendency) {
      const key=target.dataset.tendency;
      answer.flow.tendencies[key]=Number(target.value);
      const axis=tendencyAxes.find(x=>x[0]===key);
      const value=Number(target.value);
      app.querySelector('#value-'+key).textContent=value===50?'居中 · 50':(value<50?'偏向'+axis[2]:'偏向'+axis[3])+' · '+value;
    }
    // 本题统一原因面板：标签由按钮切换，手写说明只在输入时更新状态，不重绘以保留光标与滚动位置。
    if (target.dataset.rejectionNote !== undefined) {
      const current = sceneAnswer();
      if (current) current.note = target.value;
    }
    if (step>=3&&step<submitStep) {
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
      const zoomAnswer=step<3?{...answer,styleGroups:stylePreviewGroups}:answer;
      zoom.open(zoomItemsForStep(step,zoomAnswer,axisKey),index,`第 ${step+1} / ${flowQuestionCount} 题 · 图片放大查看`);
    },
    'zoom-prev': () => zoom.move(-1),
    'zoom-next': () => zoom.move(1),
    'zoom-close': () => zoom.close(),
    'factor-toggle': value => {
      factorOpen[factorKey()] = factorOpen[factorKey()]===value ? null : value;
      syncFactorUi();                            // 收起只改展示，不取消勾选、不清描述
    },
    'factor-chip': value => {
      const separator = value.indexOf(':');
      const group = value.slice(0,separator), tag = value.slice(separator+1);
      const data = factorData();
      const definition = visualFactorGroups.find(item => item.id===group);
      if (!definition || !definition.descriptions.some(item => item.id===tag) ||
          !data.selectedCategories.includes(group)) return;
      const picked = data.descriptions[group] ?? [];
      data.descriptions[group] = picked.includes(tag)
        ? picked.filter(item => item!==tag)
        : [...picked,tag];
      syncFactorUi();
    },
    reject: id => {
      const current = sceneAnswer();
      if (!current) return;
      current.none=false;
      current.rejected=toggle(current.rejected,id,rejectionLimit);
      render();
    },
    'reject-tag': value => {
      const current = sceneAnswer();
      if (!current || !rejectionReasonTags.includes(value) || current.none) return;
      current.tags=toggle(current.tags,value,rejectionReasonTags.length);
      if (!current.tags.includes(rejectionOtherTag)) current.note='';
      render();
      focusAfterRender(app,'reject-tag',value);
    },
    'no-rejection': () => {
      const current = sceneAnswer();
      if (!current) return;
      current.none=!current.none;
      current.rejected=[]; current.tags=[]; current.note='';
      render();
    },
    'choose-group': value => {
      if (!comparisonChoices.includes(value)) return;
      answer.styleGroups[step] = value;
      if(value!=='none') stylePreviewGroups[step]=value;
      if (step === 0) {answer.groups = value==='none'?[]:[value];answer.noGroup=value==='none';}
      syncComparisonSkips(answer);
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
      if (step>=3 && step<submitStep && !flowReady(step,answer.flow)) return;
      return step === submitStep ? submitAnswer() : nextStep(1);
    },
    restart: reset
  };

  return {render, reset, actions, handleInput, getAnswer:() => answer};
}
