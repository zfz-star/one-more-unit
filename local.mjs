import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve, basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {withServer} from './mcp.mjs';
import {writeSources} from './evidence.mjs';

export const here = dirname(fileURLToPath(import.meta.url));
export const json = path => JSON.parse(readFileSync(path, 'utf8'));
export const save = (path, obj) => writeFileSync(path, JSON.stringify(obj, null, 2) + '\n');

const require = createRequire(import.meta.url);
function binary(pkg, script) {
  const id = '@knolo/' + pkg;
  for (const root of require.resolve.paths(id)) {
    const file = join(root, id, 'bin', script + '.mjs');
    if (existsSync(file)) {
      assert.equal(json(join(root, id, 'package.json')).version, json(join(here, 'package.json')).dependencies[id]);
      return file;
    }
  }
  throw Error('Run npm ci --ignore-scripts first. Missing ' + id);
}

export async function scratch(run) {
  const base = resolve(tmpdir());
  const cwd = mkdtempSync(join(base, 'one-more-unit-'));
  try {
    const folder = name => {
      const dir = join(cwd, name);
      mkdirSync(dir, {recursive:true});
      return dir;
    };
    const home = folder('home');
    const env = {
      HOME:home, USERPROFILE:home, APPDATA:home, LOCALAPPDATA:home, XDG_CONFIG_HOME:home,
      TMPDIR:cwd, TEMP:cwd, TMP:cwd, PATH:process.env.PATH, NO_COLOR:'1',
    };
    if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
    const exec = (program, args) => execFileSync(process.execPath, [program, ...args], {
      cwd, env, windowsHide:true, timeout:120000, encoding:'utf8', maxBuffer:4*1024*1024,
    });
    const cli = (...args) => exec(binary('cli', 'knolo'), ['receipt', ...args]);
    const mount = (image, policyPath, pin, fn) => {
      const config = join(cwd, 'server.json');
      const agentId = 'fixture';
      save(config, {
        agentId, auditDir:folder('audit'),
        mounts:[{id:'files', path:image, sha256:pin.sha256, stateRoot:pin.stateRoot,
          agents:[agentId], principal:'box:reader', policyPath}],
      });
      return withServer({bin:binary('mcp','knolo-mcp'), config, cwd, env}, async call => {
        const status = await call('knolo_status',{});
        assert.equal(status.mounts.length, 1);
        const [m] = status.mounts;
        assert.equal(m.imageId,'files');
        assert.equal(m.stateRoot,pin.stateRoot);
        assert.equal(m.status,'ready');
        assert.equal(m.source,'local');
        return fn(call, config);
      });
    };
    const build = rows => {
      const docs = folder('docs'), output = join(cwd, 'box'), out = join(cwd, 'export');
      const config = join(cwd, 'box.json');
      writeSources(docs, rows);
      save(config, {output, grokHome:folder('empty'), agents:['box'], agentId:'fixture',
        scopes:{files:{roots:[docs]}, skills:{roots:[]}, memory:{roots:[]}, transcripts:{roots:[]}}});
      const box = binary('box', 'knolo-box');
      exec(box, ['build', '--config', config, '--scope', 'files']);
      exec(box, ['export', '--config', config, '--scope', 'files', '--out', out, '--license', 'Apache-2.0']);
      const report = json(join(out, 'export-report.json'));
      assert.equal(report.ok,true);
      assert.equal(report.license,'Apache-2.0');
      assert.deepEqual(report.overrides, []);
      assert.deepEqual(report.confirmations, []);
      assert.deepEqual(report.findings, []);
      assert.equal(report.images.length, 1);
      const [{scope, sha256, stateRoot, bytes, chunks}] = report.images;
      assert.equal(scope, 'files');
      assert.match(sha256,/^[a-f0-9]{64}$/);
      assert.match(stateRoot,/^sha256-[a-f0-9]{64}$/);
      return {image:join(out,'files.v5'), policy:join(output,'policy.json'),
        pin:{scope,sha256,stateRoot,bytes,chunks,license:report.license}};
    };
    return await run({cwd, folder, build, mount, cli});
  } finally {
    if (dirname(cwd) === base && /^one-more-unit-[a-zA-Z0-9]+$/.test(basename(cwd))) {
      rmSync(cwd,{recursive:true,force:true,maxRetries:4});
    }
  }
}

export function verifyAndCite(cli, file, image, pin) {
  const bundle = json(file);
  assert.equal(bundle.redacted?.caller, true);
  const run = action => JSON.parse(cli(action, file, '--pack', image));
  const verify = run('verify'), cite = run('cite');
  assert.equal(verify.ok, true);
  assert.equal(verify.redactedCaller, true);
  assert.equal(verify.decision,'allow');
  assert.equal(verify.integrity,'record-and-replay');
  assert.equal(verify.receiptId,bundle.receipt.receiptId);
  assert.equal(verify.stateRoot,pin.stateRoot);
  assert.equal(verify.byteSha256,pin.sha256);
  assert.equal(cite.version,'knolo-verified-answer-v1');
  assert.deepEqual(cite.pack,{byteSha256:pin.sha256,stateRoot:pin.stateRoot});
  return {verify, cite};
}

export async function readSpan(call, hit, pin) {
  const {objectId, start, end} = hit;
  const obj = await call('knolo_get', {imageId:'files', stateRoot:pin.stateRoot, objectId, start, end});
  assert.equal(obj.objectId, objectId);
  assert.equal(obj.stateRoot, pin.stateRoot);
  assert.equal(obj.start, start);
  assert.equal(obj.end, end);
  return obj.content;
}

export async function retrieve(call, key, pin) {
  const hits = (await call('knolo_search', {imageIds:['files'],query:key,limit:2})).hits;
  assert.equal(hits.length,1, 'Need one unambiguous hit for ' + key);
  const [hit] = hits;
  assert.equal(hit.match,'all');
  assert.equal(hit.stateRoot,pin.stateRoot);
  const content = await readSpan(call,hit,pin);
  return {hit,content};
}
