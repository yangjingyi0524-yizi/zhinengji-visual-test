export const modes = {remote: '远程自填', interview: '面谈协作'};
export const roles = ['市场', '产品', '设计', '现场使用者', '其他'];
export const graphicLabels = {flat: '二维示意', depth: '立体示意', none: '都可以', skip: '跳过'};

export function getPools(config, mode, groups) {
  const count = config.modes[mode].pool;
  const selected = config.groups.filter(group => groups.includes(group.id));
  if (selected.length === 1) {
    const group = selected[0];
    const task = group.task.slice(0, count);
    const object = group.object.filter(id => !task.includes(id)).slice(0, count);
    return [{name: '看任务与状态', ids: task}, {name: '看设备与工件', ids: object}];
  }
  const fallback = config.fallbackGroups ?? [config.groups[0].id, config.groups[2].id];
  return (selected.length ? selected : config.groups.filter(group => fallback.includes(group.id))).map(group => ({
    name: group.name,
    ids: [...new Set([...group.task, ...group.object, ...group.images.map(item => item.id)])].slice(0, count)
  }));
}

export function imageLimit(config, mode, pools) {
  return Math.min(config.modes[mode].limit, pools.reduce((total, pool) => total + pool.ids.length, 0));
}
