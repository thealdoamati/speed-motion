import { describe, expect, it } from 'vitest';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { buildProjectFile, parseProjectFile } from '../services/projectLibrary';

describe('project library', () => {
  it('the file roundtrips and validates', async () => {
    const { project, layers, workArea } = INITIAL_STATE.present;
    const file = await buildProjectFile(project, layers, [], workArea);
    const back = parseProjectFile(JSON.parse(JSON.stringify(file)));
    expect(back.layers).toHaveLength(layers.length);
    expect(back.project.name).toBe(project.name);
  });

  it('rejects files that are not projects', () => {
    expect(() => parseProjectFile({ foo: 1 })).toThrow(/is not a Speed Motion project/);
    // the kind written before the rename is still accepted: the error is about the content
    expect(() => parseProjectFile({ kind: 'motion-mcp-project', project: {}, layers: [{ id: 1 }] })).toThrow(/invalid/);
    expect(() => parseProjectFile({ kind: 'speed-motion-project', project: {}, layers: [{ id: 1 }] })).toThrow(/invalid/);
  });

  it('LOAD_PROJECT swaps the project and clears history/selection', () => {
    const { project, layers, workArea } = INITIAL_STATE.present;
    let s = editorReducer(INITIAL_STATE, { type: 'CLEAR_SCENE' });
    expect(s.past.length).toBeGreaterThan(0);
    s = editorReducer(s, { type: 'LOAD_PROJECT', project, layers, assets: [], workArea });
    expect(s.past).toHaveLength(0);
    expect(s.present.layers).toHaveLength(layers.length);
    expect(s.present.selectedLayerId).toBe(layers[0].id);
  });
});
