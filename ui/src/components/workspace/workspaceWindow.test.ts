import { describe, expect, test } from 'vitest';
import {
  decodeTab,
  encodeTab,
  isWorkspaceWindow,
  parseWorkspaceUrl,
  tabKey,
  workspaceWindowUrl,
  type WorkspaceTab,
} from './workspaceWindow';

describe('workspaceWindow URL & tab helpers', () => {
  test('encodes and decodes canvas and doc tabs cleanly', () => {
    const c1: WorkspaceTab = { kind: 'canvas', canvasId: 'cv_d818a57b' };
    const c2: WorkspaceTab = { kind: 'canvas', canvasId: 'cv_d818a57b', pageId: 'p_304a06f4' };
    const d1: WorkspaceTab = { kind: 'doc', projectId: 'proj-1', pageId: null };
    const d2: WorkspaceTab = { kind: 'doc', projectId: 'proj-1', pageId: 'page-99' };

    expect(decodeTab(encodeTab(c1))).toEqual(c1);
    expect(decodeTab(encodeTab(c2))).toEqual(c2);
    expect(decodeTab(encodeTab(d1))).toEqual(d1);
    expect(decodeTab(encodeTab(d2))).toEqual(d2);
    expect(decodeTab('bad-token')).toBeNull();
    expect(decodeTab('c:invalid')).toBeNull();
  });

  test('round-trips multi-tab workspace URLs and clamps active index', () => {
    const tabs: WorkspaceTab[] = [
      { kind: 'canvas', canvasId: 'cv_aaa11111', pageId: 'p_1' },
      { kind: 'doc', projectId: 'p-123', pageId: 'pg-456' },
    ];
    const url = new URL(workspaceWindowUrl(tabs, 1, 'http://127.0.0.1:10001/?foo=bar'));
    expect(isWorkspaceWindow(url.search)).toBe(true);
    expect(isWorkspaceWindow('?foo=bar')).toBe(false);
    expect(parseWorkspaceUrl(url.search)).toEqual({ tabs, active: 1 });
    expect(tabKey(tabs[0])).toBe('c:cv_aaa11111');
    expect(tabKey(tabs[1])).toBe('d:p-123:pg-456');
  });
});
