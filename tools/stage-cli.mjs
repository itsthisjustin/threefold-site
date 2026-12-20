// Verify locally by default. --upload stores the immutable archive before
// deploying the Worker that exposes the public npm URL and checksum.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import cli from '../worker/cli.json' with { type: 'json' };

const [dir, flag] = process.argv.slice(2);
assert.ok(dir && (!flag || flag === '--upload'), 'Usage: node tools/stage-cli.mjs <pack output> [--upload]');
assert.match(cli.file, /^threefold-\d+\.\d+\.\d+\.tgz$/);
assert.equal(cli.file, 'threefold-' + cli.version + '.tgz');
assert.equal(cli.url, 'https://threefold.build/downloads/' + cli.file);
assert.deepEqual(JSON.parse(fs.readFileSync(path.resolve(dir,'cli.json'))), cli);
function verify(file) {
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.length, cli.bytes, 'Archive size mismatch. Use a new version for changed contents.');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), cli.sha256, 'Archive hash mismatch. Use a new version for changed contents.');
}
const archive = path.resolve(dir, cli.file);
verify(archive);
console.log('Verified package', cli.file, cli.sha256);
if (flag === '--upload') {
  const key = 'threefold-editor-releases/cli/packages/' + cli.file;
  function remote(action, file) {
    const r = spawnSync('wrangler', ['r2','object',action,key,'--remote','--file',file,
      ...(action === 'put' ? ['--content-type','application/gzip'] : [])],
      {encoding:'utf8',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
    if (r.error) throw r.error;
    if (!r.status) return true;
    if (action === 'get' && (r.stdout + r.stderr).includes('The specified key does not exist')) return false;
    throw Error('R2 operation failed for ' + key + '. Check Wrangler access.');
  }
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'threefold-r2-'));
  try {
    const before = path.join(scratch, 'before'), after = path.join(scratch, 'after');
    if (remote('get', before)) verify(before);
    else remote('put', archive);
    assert.ok(remote('get', after));
    verify(after);
    console.log('Verified R2 readback', key);
  } finally { fs.rmSync(scratch, {recursive:true,force:true}); }
}
