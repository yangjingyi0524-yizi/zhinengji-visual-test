// 答卷图片放大查看：遮罩 + 70% 视口的查看区 + 本题范围内左右切换。
// 与后台「大图浏览」dialog 完全独立，避免影响原有的打点/选择行为。
let shared = null;
let keysInstalled = false;

function create() {
  const dialog = document.createElement('dialog');
  dialog.className = 'zoom-dialog';
  dialog.setAttribute('aria-label','图片放大查看');
  dialog.innerHTML =
    '<div class="zoom-stage"><img alt=""></div>' +
    '<p class="zoom-heading"></p>' +
    '<button type="button" class="zoom-close" data-action="zoom-close" aria-label="关闭放大查看">×</button>' +
    '<button type="button" class="zoom-nav zoom-prev" data-action="zoom-prev" aria-label="上一张">‹</button>' +
    '<button type="button" class="zoom-nav zoom-next" data-action="zoom-next" aria-label="下一张">›</button>' +
    '<p class="zoom-caption"><span class="zoom-label"></span><span class="zoom-counter"></span></p>';
  document.body.append(dialog);

  const image = dialog.querySelector('.zoom-stage img');
  const heading = dialog.querySelector('.zoom-heading');
  const label = dialog.querySelector('.zoom-label');
  const counter = dialog.querySelector('.zoom-counter');
  const previous = dialog.querySelector('.zoom-prev');
  const next = dialog.querySelector('.zoom-next');
  let items = [];
  let index = 0;

  function render() {
    const item = items[index];
    if (!item) return;
    image.src = item.src;
    image.alt = item.label;
    label.textContent = item.label;
    heading.textContent = item.heading ?? '图片放大查看';
    counter.textContent = items.length > 1 ? `${index+1} / ${items.length}` : '1 / 1';
    previous.hidden = items.length < 2;
    next.hidden = items.length < 2;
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
    render();
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.zoom-close').focus({preventScroll:true});
  }
  function close() { if (dialog.open) dialog.close(); }

  dialog.addEventListener('click',event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) close();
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
