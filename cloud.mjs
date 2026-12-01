import { readFileSync } from 'node:fs';
import { HttpError } from './store.mjs';
import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk';

// publicConfig 来自 workbuddy_cloud_service 的 activate 结果，随应用一起发布。
const publicConfig = JSON.parse(readFileSync(new URL('./cloud-config.json', import.meta.url), 'utf8'));

export const cloud = createWorkBuddyCloud({
  endpoint: publicConfig.endpoint,
  oauthRelayBaseUrl: publicConfig.oauthRelayBaseUrl,
  publishableKey: publicConfig.publishableKey
});

export function unwrap({ data, error }) {
  if (error) {
    if (error.code === '23505') throw new HttpError(409, '该记录已存在，请勿重复提交');
    if (error.code === '42501') throw new HttpError(403, '云端权限不足');
    if (error.code === '42P01') throw new HttpError(500, '云端数据表尚未创建');
    throw new HttpError(502, '云端服务暂不可用：' + (error.message ?? '请求失败'));
  }
  return data;
}
