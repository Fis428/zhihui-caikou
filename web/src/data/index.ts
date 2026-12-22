import type { DataSource } from './source';
import { createMockSource } from './mock';
import { createHttpSource } from './http';

const kind = import.meta.env.VITE_DATA_SOURCE === 'http' ? 'http' : 'mock';

/** 整個前端共用的資料來源 */
export const source: DataSource =
  kind === 'http' ? createHttpSource(import.meta.env.VITE_API_BASE || '/api') : createMockSource();

export * from './types';
export * from './rules';
export type { AnnotatePatch } from './source';
