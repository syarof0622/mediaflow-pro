import { beforeEach, describe, expect, it } from 'vitest';
import {
  readStorageJson,
  readStorageString,
  removeStorageKey,
  writeStorageJson,
  writeStorageString,
} from '../lib/storage';
import { queryKeys } from '../lib/queryKeys';

describe('storage helpers & queryKeys', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('reads and writes JSON and strings safely with fallbacks', () => {
    expect(readStorageString('missing', 'default')).toBe('default');
    expect(writeStorageString('k1', 'hello')).toBe(true);
    expect(readStorageString('k1', 'default')).toBe('hello');

    expect(writeStorageJson('k2', { a: 1, b: true })).toBe(true);
    expect(readStorageJson('k2', { a: 0, b: false })).toEqual({ a: 1, b: true });

    window.localStorage.setItem('corrupt', '{not-json');
    expect(readStorageJson('corrupt', ['safe'])).toEqual(['safe']);

    expect(removeStorageKey('k1')).toBe(true);
    expect(readStorageString('k1', 'gone')).toBe('gone');
  });

  it('produces stable hierarchical TanStack Query keys', () => {
    expect(queryKeys.campaigns('ws-1')).toEqual(['workspace', 'ws-1', 'campaigns']);
    expect(queryKeys.taskStageSummaries('ws-1')).toEqual([
      'workspace',
      'ws-1',
      'task-stage-summaries',
    ]);
    expect(queryKeys.notifications('u-9')).toEqual(['notifications', 'u-9']);
  });
});
