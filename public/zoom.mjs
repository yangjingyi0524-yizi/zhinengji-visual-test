// 答卷图片放大查看：全屏遮罩 + 84vw×84vh 固定画布 + 本题范围内左右切换。
// 画布尺寸恒定、图片等比 contain，切换不同宽高比的图片不会忽大忽小。
// 与后台「大图浏览」dialog 完全独立，避免影响原有的打点/选择行为。
let shared = null;
let keysInstalled = false;

function create() {
  const dialog = document.createElement('dialog');
  dialog.className = 'zoom-dialog';
  dialog.setAttribute('aria-label','图片放大查看');
  dialog.innerHTML =
    '<div class="zoom-stage"><img alt="" draggable="false"></div>' +
    '<button type="button" class="zoom-close" data-action="zoom-close" aria-label="关闭放大查看">×</button>' +
    '<button type="button" class="zoom-nav zoom-prev" data-action="zoom-prev" aria-label="上一张">‹</button>' +
    '<button type="button" class="zoom-nav zoom-next" data-action="zoom-next" aria-label="下一张">›</button>' +
    '<span class="zoom-status sr-only" role="status"></span>';
  document.body.append(dialog);

  const image = dialog.querySelector('.zoom-stage img');
  const status = dialog.querySelector('.zoom-status');
  const previous = dialog.querySelector('.zoom-prev');
  const next = dialog.querySelector('.zoom-next');
  let items = [];
  let index = 0;

  function render() {
    const item = items[index];
    if (!item) return;
    image.src = item.src;
    image.alt = item.label;
    // 底部不再显示文字（会遮挡图片）；计数与图名只提供给读屏软件。
    status.textContent = `${item.heading ?? '图片放大查看'} · ${index+1} / ${items.length} · ${item.label}`;
    previous.hidden = items.length < 2;
    next.hidden = items.length < 2;
    // 预取相邻图片，切换时不会先闪一下空白。
    if (items.length > 1) {
      for (const offset of [-1,1]) {
        const neighbour = items[(index + offset + items.length) % items.length];
        if (neighbour?.src) { const preload = new Image(); preload.src = neighbour.src; }
      }
    }
  }
  function move(offset) {
    if (!dialog.open || items.length < 2) return;
    index = (index + offset + items.length) % items.length;
    render();
  }
  function open(list,start = 0,title = '图片放大查看') {
    items = list.filter(item => item && item.src).map(item => ({...item,heading:title}));
    if (!items.length) return;
    index = Math.min(Math.max(0,Number(start) || 0),items.length - 1);
    dialog.setAttribute('aria-label',title);
    render();
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.zoom-close').focus({preventScroll:true});
  }
  function close() { if (dialog.open) dialog.close(); }

  // dialog 铺满视口且透明，点击其空白区域即点到了遮罩；画布与按钮不关闭。
  dialog.addEventListener('click',event => {
    if (event.target === dialog) close();
  });
  document.addEventListener('keydown',event => {
    if (!dialog.open) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); move(1); }
  });
  return {dialog,open,move,close};
}

export function zoomViewer() {
  return shared ??= create();
}

// 让带 tabindex 的图片区（前三题参考图条）可以用键盘打开大图。
export function installZoomKeys() {
  if (keysInstalled) return;
  keysInstalled = true;
  // 选择类图片外层的 label 不应因点击「放大」按钮而被激活（顺带兼容键盘触发）。
  document.addEventListener('click',event => {
    if (event.target?.closest?.('[data-action="zoom-image"]')) event.preventDefault();
  },true);
  document.addEventListener('keydown',event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (shared?.dialog.open) return;
    const target = event.target?.closest?.('[data-action="zoom-image"][tabindex]');
    if (!target) return;
    event.preventDefault();
    target.click();
  });
}
