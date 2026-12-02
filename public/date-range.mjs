// 问卷按北京时间的提交日期筛选，结束日期包含当天全部时间。
const dates = new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'
});
export function submissionDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = Object.fromEntries(dates.formatToParts(date).map(part => [part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function dateRangeError({from = '',to = ''} = {}) {
  for (const value of [from,to]) {
    if (!value) continue;
    const parsed = new Date(value+'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10)!==value) return '请选择有效的日期';
  }
  return from && to && from>to ? '开始日期不能晚于结束日期' : '';
}
export function inSubmissionRange(value,range = {}) {
  if (dateRangeError(range)) return false;
  if (!range.from && !range.to) return true;
  const day = submissionDate(value);
  return Boolean(day && (!range.from || day>=range.from) && (!range.to || day<=range.to));
}
