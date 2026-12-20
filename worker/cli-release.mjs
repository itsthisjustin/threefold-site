// One tested archive, one immutable name. The editor has a separate feed.
// Only the release job in the SDK repo can promote a package from a push.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import bootstrap from './cli.json' with { type: 'json' };

const repo = 'itsthisjustin/threefold';
const workflow = repo + '/.github/workflows/release-cli.yml@refs/heads/release';
const issuer = 'https://token.actions.githubusercontent.com';
const githubKeys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks'));
const latest = 'cli/stable.json';
const host = 'https://threefold.build';
const versionPattern = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;
const checksumPattern = /^[a-f0-9]{64}$/;
const maxSize = 32 * 1024 * 1024;

function fileFor(version) { return 'threefold-' + version + '.tgz'; }

function compare(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function validate(info) {
  if (typeof info?.version !== 'string' || !versionPattern.test(info.version) || info.file !== fileFor(info.version)
    || info.url !== host + '/downloads/' + info.file || !Number.isSafeInteger(info.bytes) || info.bytes < 1
    || info.bytes > maxSize || !checksumPattern.test(info.sha256) || compare(info.version, bootstrap.version) < 0) {
    throw Error('Invalid CLI release');
  }
  return info;
}

async function readPointer(bucket) {
  const object = await bucket.get(latest);
  if (!object) return {info:validate(bootstrap), sequence:0};
  if (object.size > 8192) throw Error('Invalid CLI pointer');
  const {info, sequence, revision} = await object.json();
  if (!Number.isSafeInteger(sequence) || sequence < 1 || !/^[a-f0-9]{40}$/.test(revision))
    throw Error('Invalid CLI revision');
  return {info:validate(info), sequence, revision, etag:object.etag};
}

export async function activeCLI(bucket) {
  return (await readPointer(bucket)).info;
}

async function identity(token, audience, keys) {
  const {payload} = await jwtVerify(token, keys, {
    issuer, audience, algorithms:['RS256'], requiredClaims:['exp','iat','nbf'], maxTokenAge:'5m', clockTolerance:5,
  });
  if (payload.repository !== repo || payload.repository_id !== '1503013689' || payload.repository_owner_id !== '1875695'
    || payload.workflow_ref !== workflow || payload.workflow_sha !== payload.sha || payload.ref !== 'refs/heads/release'
    || payload.event_name !== 'push' || payload.runner_environment !== 'github-hosted'
    || (payload.job_workflow_ref && payload.job_workflow_ref !== workflow) || !/^[a-f0-9]{40}$/.test(payload.sha)
    || !/^[1-9]\d{0,12}$/.test(payload.run_number)) throw Error('Wrong workflow');
  return {revision:payload.sha, sequence:Number(payload.run_number)};
}

async function sha256(data) {
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
}

function reply(status, message) {
  return Response.json({message}, {status, headers:{'Cache-Control':'no-store'}});
}

export async function publishCLI(request, bucket, keys = githubKeys) {
  if (request.method !== 'POST') return reply(405, 'POST required');
  const version = request.headers.get('X-ThreeFold-Version');
  const checksum = request.headers.get('X-ThreeFold-SHA256');
  const size = Number(request.headers.get('Content-Length'));
  if (request.url !== host + '/updates/cli/publish' || !versionPattern.test(version) || !checksumPattern.test(checksum)
    || !Number.isSafeInteger(size) || size < 1 || size > maxSize) return reply(400, 'Invalid release request');
  const bearer = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') || '');
  if (!bearer) return reply(401, 'GitHub identity required');
  let source;
  try {
    // The audience binds this short-lived token to exactly one version and digest.
    source = await identity(bearer[1], request.url + '/' + version + '/' + checksum, keys);
  } catch { return reply(403, 'Unverified GitHub release job'); }
  const current = await readPointer(bucket);
  const order = compare(version, current.info.version);
  if (order < 0 || source.sequence < current.sequence || (order === 0 && checksum !== current.info.sha256)
    || (order > 0 && source.sequence === current.sequence)) return reply(409, 'Older or conflicting release');
  const data = await request.arrayBuffer();
  if (data.byteLength !== size || await sha256(data) !== checksum) return reply(422, 'Archive checksum mismatch');
  const file = fileFor(version);
  const info = validate({version, file, bytes:size, sha256:checksum, url:host + '/downloads/' + file});
  const key = 'cli/packages/' + file;
  const absent = () => new Headers({'If-None-Match':'*'});
  // A retry can reuse the archive if it has the verified bytes. Never
  // overwrite an immutable URL, even if another run won the upload race.
  if (order > 0) await bucket.put(key, data, {onlyIf:absent(), httpMetadata:{contentType:'application/gzip'}});
  const saved = await bucket.get(key);
  if (!saved || saved.size !== size || await sha256(await saved.arrayBuffer()) !== checksum)
    return reply(409, 'Immutable archive missing or different');
  if (order === 0 && current.etag) return reply(200, 'Already published');
  const promoted = await bucket.put(latest, JSON.stringify({info, ...source}), {
    onlyIf:current.etag ? {etagMatches:current.etag} : absent(), httpMetadata:{contentType:'application/json'},
  });
  return promoted ? reply(200, 'Published') : reply(409, 'A newer release won the race');
}
