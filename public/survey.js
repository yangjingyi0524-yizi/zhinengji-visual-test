// 前台入口：只负责读取版本配置并挂载答题引擎，不加载任何后台接口。
import {api, e, bindClicks, createViewer, viewerActions} from '/shared.mjs';
import {createSurvey} from '/survey.mjs';

const app = document.querySelector('#app');
const viewer = document.querySelector('#viewer');
const viewerContent = document.querySelector('#viewer-content');
const match = /^\/s\/([A-Za-z0-9_-]+)\/(remote|interview)(?:\/(test))?$/.exec(location.pathname);
let config = null;
let engine = null;

const viewerApi = createViewer({viewer, viewerContent,
  getConfig:() => config,
  getAnswer:() => engine?.getAnswer() ?? {marks:{}},
  onMarkDone:() => engine?.render()});

bindClicks({app, viewer,
  getActions:() => ({...viewerActions(viewerApi,() => config),...(engine?.actions ?? {})}),
  onCanvasClick:event => viewerApi.handleCanvasClick(event)});
document.addEventListener('input',event => engine?.handleInput(event));

async function start() {
  if (!match) {
    app.innerHTML = '<main class="survey-wrap"><h1>无法打开调研</h1><p class="hint">请使用设计师提供的试填链接。</p></main>';
    return;
  }
  try {
    const info = await api('/api/front/surveys/' + match[1] + '?mode=' + match[2] + (match[3] ? '&test=1' : ''));
    config = info.config;
    engine = createSurvey({app, config, mode:match[2], isTest:Boolean(match[3]),
      preview:false, front:true, surveyInfo:info});
    engine.render();
  } catch (error) {
    app.innerHTML = '<main class="survey-wrap"><h1>无法打开调研</h1><p class="hint">' + e(error.message) + '</p></main>';
  }
}

start();
