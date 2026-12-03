export const officialRelease={id:'release-2026-12-03',name:'12月3日正式发布版'};
export const versionLabel=version=>version.id===officialRelease.id
  ? officialRelease.name+' · V'+version.number : '历史版本 · V'+version.number;
export const defaultVersion=versions=>versions.some(version=>version.id===officialRelease.id)?officialRelease.id:'';
export function personOptions(responses) {
  return [['','全部答题人'],...[...new Set(responses.map(row=>row.submitterName).filter(Boolean))]
    .sort((a,b)=>a.localeCompare(b,'zh-CN')).map(name=>[name,name])];
}
