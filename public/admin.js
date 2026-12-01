// 后台入口：只负责挂载 DOM，业务实现全部在 admin.mjs。
import {initAdmin} from '/admin.mjs';

initAdmin({
  app:document.querySelector('#app'),
  viewer:document.querySelector('#viewer'),
  viewerContent:document.querySelector('#viewer-content')
});
