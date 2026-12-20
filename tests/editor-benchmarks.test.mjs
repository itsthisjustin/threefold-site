import assert from 'node:assert/strict';
import test from 'node:test';
import { editorBenchmarks, results } from '../tools/editor-benchmarks.mjs';

test('editor comparisons use per-editor medians and the Defold baseline', () => {
  const values = results().map(({df,tf,delta}) => [df,tf,delta]);
  assert.deepEqual(values, [
    ['6.950 s', '0.215 s', -97], ['1,834.8 MiB', '398.9 MiB', -78],
    ['4.8 ms', '1.1 ms', -77],
  ]);
  assert.match(editorBenchmarks(), /Cozy Railways/);
  assert.doesNotMatch(editorBenchmarks(), /<input|<details|Last Stop/);
});
