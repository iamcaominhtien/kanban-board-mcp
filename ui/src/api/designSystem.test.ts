import { expect, test } from 'vitest';
import { fetchDesignSystem, saveDesignSystem } from './canvases';
import { client } from './client';

test('the design system is read and saved under the names the server uses', async () => {
  const stored = { rev: 2, source_canvas_id: 'cv_1', tokens: [], shared_css: '.a {}', components: [] };
  const sent: unknown[] = [];
  const was = client.defaults.adapter;
  client.defaults.adapter = async (config) => {
    if (config.data) sent.push(JSON.parse(config.data as string));
    return { data: { ...stored }, status: 200, statusText: 'OK', headers: {}, config };
  };
  try {
    const read = await fetchDesignSystem('cv_2');
    expect(read).toEqual(stored);
    // saved back, the link to the other canvas and the shared rules are still there
    await saveDesignSystem('cv_2', { ...read, base_rev: read.rev });
    expect(sent[0]).toMatchObject({ source_canvas_id: 'cv_1', shared_css: '.a {}', base_rev: 2 });
    expect(await saveDesignSystem('cv_2', read)).toEqual(stored);
  } finally {
    client.defaults.adapter = was;
  }
});
