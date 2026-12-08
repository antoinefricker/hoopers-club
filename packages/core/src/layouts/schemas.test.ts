import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { LayoutError } from './errors';
import { MAX_LAYOUT_JSON_LENGTH, parseSaveLayoutInput } from './schemas';

const editorOutput = () => ({
  expectedVersion: 3,
  blocks: [
    { id: randomUUID(), type: 'markdown', minRole: 'public', data: { markdown: 'Bonjour' } },
    { id: randomUUID(), locked: true },
    { id: randomUUID(), type: 'separator', minRole: 'viewer', data: {} },
    { id: randomUUID(), type: 'gallery', minRole: 'member', data: { imageIds: [randomUUID()] } },
  ],
});

/** What `parseSaveLayoutInput` throws for this input. */
function refusal(raw: string): LayoutError {
  try {
    parseSaveLayoutInput(raw);
  } catch (error) {
    if (error instanceof LayoutError) return error;
    throw error;
  }
  throw new Error('The input was accepted, but it should have been refused');
}

describe('parseSaveLayoutInput', () => {
  it('accepts what the editor produces, locked entries included', () => {
    const input = editorOutput();

    expect(parseSaveLayoutInput(JSON.stringify(input))).toEqual(input);
  });

  it('accepts a layout with no block', () => {
    expect(parseSaveLayoutInput('{"expectedVersion":1,"blocks":[]}')).toEqual({
      expectedVersion: 1,
      blocks: [],
    });
  });

  it('refuses a string above the limit without reading it', () => {
    const tooLong = ' '.repeat(MAX_LAYOUT_JSON_LENGTH + 1);

    expect(refusal(tooLong).code).toBe('invalid_block_data');
  });

  it('accepts a string at the limit', () => {
    const atLimit = '{"expectedVersion":1,"blocks":[]}'.padEnd(MAX_LAYOUT_JSON_LENGTH, ' ');

    expect(parseSaveLayoutInput(atLimit).blocks).toEqual([]);
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['an empty string', ''],
    ['JSON that is not an object', '[]'],
    ['no version', '{"blocks":[]}'],
    ['a version of zero', '{"expectedVersion":0,"blocks":[]}'],
    ['a fractional version', '{"expectedVersion":1.5,"blocks":[]}'],
    ['a version that is not a number', '{"expectedVersion":"1","blocks":[]}'],
    ['no blocks', '{"expectedVersion":1}'],
    ['blocks that are not a list', '{"expectedVersion":1,"blocks":{}}'],
  ])('refuses %s', (_label, raw) => {
    expect(refusal(raw).code).toBe('invalid_block_data');
  });

  it('refuses a key it does not know, at the top and in a block', () => {
    const top = { ...editorOutput(), extra: true };
    const inBlock = editorOutput();
    Object.assign(inBlock.blocks[0]!, { extra: true });
    const inLocked = editorOutput();
    Object.assign(inLocked.blocks[1]!, { data: { markdown: 'Contenu glissé' } });

    for (const input of [top, inBlock, inLocked]) {
      expect(refusal(JSON.stringify(input)).code).toBe('invalid_block_data');
    }
  });

  it('refuses a block with no id, a bad id, no data or a role that does not exist', () => {
    const block = { id: randomUUID(), type: 'markdown', minRole: 'public', data: { markdown: '' } };
    const without = (key: string) => {
      const copy: Record<string, unknown> = { ...block };
      delete copy[key];
      return copy;
    };

    for (const bad of [
      without('id'),
      { ...block, id: 'not-an-id' },
      without('data'),
      without('type'),
      { ...block, minRole: 'owner' },
      { ...block, locked: false },
    ]) {
      expect(refusal(JSON.stringify({ expectedVersion: 1, blocks: [bad] })).code).toBe(
        'invalid_block_data',
      );
    }
  });

  it('leaves the validation of the data of a block to its type', () => {
    const input = {
      expectedVersion: 1,
      blocks: [{ id: randomUUID(), type: 'markdown', minRole: 'public', data: { markdown: 12 } }],
    };

    expect(parseSaveLayoutInput(JSON.stringify(input))).toEqual(input);
  });
});
