import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkStaticRefs, checkUiImports } from '../scripts/check-ui-imports.mjs';

test('los módulos de portraits y ui se importan sin tocar el DOM', async () => {
  assert.deepEqual(await checkUiImports(), []);
});

test('index.html, manifiesto, CSS y el precaché de sw.js solo referencian archivos existentes', () => {
  assert.deepEqual(checkStaticRefs(), []);
});
