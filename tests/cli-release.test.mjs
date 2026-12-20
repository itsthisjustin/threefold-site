import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateKeyPair, SignJWT } from 'jose';
import bootstrap from '../worker/cli.json' with { type: 'json' };
import { activeCLI, publishCLI } from '../worker/cli-release.mjs';
import worker from '../worker/releases.mjs';

const url = 'https://threefold.build/updates/cli/publish';
const repo = 'itsthisjustin/threefold';
const sha = 'b'.repeat(40);
const descriptor = 'cli/stable.json';
const bytes = Buffer.from('candidate');
const digest = data => createHash('sha256').update(data).digest('hex');
const {publicKey, privateKey} = await generateKeyPair('RS256');
const claims = {
  repository:repo, repository_id:'1503013689', repository_owner_id:'1875695',
  workflow_ref:repo + '/.github/workflows/release-cli.yml@refs/heads/release', workflow_sha:sha,
  sha, run_number:'10', ref:'refs/heads/release', event_name:'push', runner_environment:'github-hosted',
};

async function request({version='7.3.0', body=bytes, checksum=digest(body), changes={}, key=privateKey,
  audience=url+'/'+version+'/'+checksum, expires='60s', host=url} = {}) {
  const token = await new SignJWT({...claims,...changes}).setProtectedHeader({alg:'RS256'})
    .setIssuer('https://token.actions.githubusercontent.com').setAudience(audience)
    .setIssuedAt().setNotBefore('0s').setExpirationTime(expires).sign(key);
  return new Request(host,{method:'POST',body,headers:{Authorization:'Bearer '+token,'Content-Length':String(body.length),
    'X-ThreeFold-Version':version,'X-ThreeFold-SHA256':checksum}});
}

function storage() {
  const files = new Map(), writes = [];
  const bucket = {
    files, writes,
    async get(key) {
      const data = files.get(key);
      if (!data) return null;
      return {size:data.length, etag:digest(data), arrayBuffer:async () => data, json:async () => JSON.parse(data)};
    },
    async put(key, data, {onlyIf}) {
      const prev = files.get(key);
      if (onlyIf instanceof Headers) {
        assert.equal(onlyIf.get('If-None-Match'), '*');
        if (prev) return null;
      } else if (!prev || onlyIf.etagMatches !== digest(prev)) return null;
      files.set(key,Buffer.from(data));
      writes.push(key);
      return bucket.get(key);
    },
    async publish(opts) { return (await publishCLI(await request(opts),bucket,publicKey)).status; },
  };
  return bucket;
}

test('only the exact GitHub-hosted push, branch, repo, workflow, version and digest can publish', async () => {
  const bucket = storage();
  const bad = [{repository:'someone/threefold'}, {repository_id:'3'}, {repository_owner_id:'1'},
    {ref:'refs/heads/topic'}, {event_name:'pull_request_target'}, {runner_environment:'self-hosted'},
    {workflow_ref:claims.workflow_ref.replace('release-cli','test')}, {job_workflow_ref:'elsewhere'},
    {sha:'c'.repeat(40)}, {run_number:'-1'}];
  for (const changes of bad) assert.equal(await bucket.publish({changes}),403);
  assert.equal(await bucket.publish({key:(await generateKeyPair('RS256')).privateKey}),403);
  assert.equal(await bucket.publish({audience:'wrong'}),403);
  assert.equal(await bucket.publish({expires:'-60s'}),403);
  assert.equal(await bucket.publish({host:url+'?fake'}),400);
  assert.equal(await bucket.publish({version:'../editor'}),400);
  assert.equal(await bucket.publish({checksum:'a'.repeat(64)}),422);
  assert.equal((await worker.fetch(new Request(url),{})).status,405);
  assert.equal((await worker.fetch(new Request(url,{method:'POST'}),{})).status,400);
  assert.deepEqual(bucket.writes,[]);
});

test('publish verifies the immutable archive before changing both public URLs, never editor keys', async () => {
  const bucket = storage();
  assert.deepEqual(await activeCLI(bucket),bootstrap);
  assert.equal(await bucket.publish(),200);
  assert.deepEqual(bucket.writes,['cli/packages/threefold-7.3.0.tgz',descriptor]);
  const serve = suffix => worker.fetch(new Request('https://threefold.build/downloads/threefold.' + suffix),
    {EDITOR_RELEASES:bucket});
  const info = await (await serve('json')).json();
  assert.equal(info.version,'7.3.0');
  assert.equal(info.sha256,digest(bytes));
  assert.equal((await serve('tgz')).headers.get('Location'),info.url);
  assert.equal(await bucket.publish(),200);
  assert.equal(await bucket.publish({body:Buffer.from('other')}),409);
  assert.equal(await bucket.publish({version:'7.2.99'}),409);
  assert.equal(await bucket.publish({version:'8.0.0',changes:{run_number:'9'}}),409);
  assert.equal(bucket.writes.length,2);
  assert.equal(await bucket.publish({version:'7.10.0',changes:{run_number:'11'}}),200);
  assert.equal((await activeCLI(bucket)).version,'7.10.0');
  assert.deepEqual(bucket.files.get('cli/packages/threefold-7.3.0.tgz'),bytes);
});

test('mismatched or unreadable archives never advance stable and a retry can recover', async () => {
  const bucket = storage(), name = 'cli/packages/threefold-7.3.0.tgz';
  bucket.files.set(name,Buffer.from('corrupted'));
  assert.equal(await bucket.publish(),409);
  assert.deepEqual(await activeCLI(bucket),bootstrap);
  assert.deepEqual(bucket.writes,[]);
  bucket.files.set(name,bytes);
  assert.equal(await bucket.publish(),200);
  assert.deepEqual(bucket.writes,[descriptor]);
  bucket.files.set(descriptor,Buffer.from('{}'));
  await assert.rejects(activeCLI(bucket),/Invalid CLI/);
  const response = await worker.fetch(new Request('https://threefold.build/downloads/threefold.json'), {EDITOR_RELEASES:bucket});
  assert.equal(response.status,503);
});

test('a racing release cannot replace another successful promotion', async () => {
  const bucket = storage();
  const requests = await Promise.all([request(), request({version:'7.4.0',changes:{run_number:'11'}})]);
  const results = await Promise.all(requests.map(r => publishCLI(r,bucket,publicKey)));
  assert.ok(results.some(r => r.status === 200));
  const active = await activeCLI(bucket);
  assert.ok(bucket.files.has('cli/packages/'+active.file));
  assert.equal(active.sha256,digest(bytes));
});
