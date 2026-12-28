import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';

const file = new URL('../../../.github/workflows/kadran-update.yml', import.meta.url);
const workflow = readFileSync(file, 'utf8');
const steps = [...workflow.matchAll(/node --input-type=module <<'JS'\n([\s\S]*?)\n +JS\n/g)].map(m => m[1]);
const sha = 'b'.repeat(40), installed = 'a'.repeat(40), installer = 'c'.repeat(40);
const triggers = { crons: ['7,17,27,37,47,57 * * * *', '2,12,22,32,42,52 * * * *'] };
const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');

test('the public installer packages only compiled assets and never applies repository vars', () => {
  assert.equal(steps.length, 2);
  const build = workflow.split('\n  deploy:')[0];
  assert.ok(!build.includes('secrets.') && !build.includes('environment:'));
  assert.ok(build.includes('repository: BerkDrmz/unitakip-public'));
  assert.ok(build.includes('ref: ${{ inputs.revision }}'));
  assert.ok(workflow.includes('if: ${{ !inputs.verify_only }}'));
  assert.ok(workflow.includes('--no-bundle --keep-vars'));
  assert.deepEqual([...workflow.matchAll(/--var "([A-Z_]+):/g)].map(m => m[1]),
    ['KADRAN_REVISION', 'KADRAN_GITHUB_REPO', 'KADRAN_UPDATE_SOURCE']);
  let output;
  const generate = new Function('readFileSync', 'writeFileSync', 'deepStrictEqual', steps[0].replace(/^\s*import .*;$/gm, ''));
  generate(() => config, (_, value) => { output = JSON.parse(value); }, assert.deepStrictEqual);
  assert.equal(output.vars, undefined);
  assert.deepEqual(output.triggers, triggers);
  assert.deepEqual(output.durable_objects.bindings, [{ name: 'MONITOR', class_name: 'Monitor' }]);
  assert.throws(() => generate(() => config.replace('"v1"', '"v2"'), assert.fail, assert.deepStrictEqual));
});

// Exercise the actual pre-deploy gate, never the deploy command. Stub all I/O.
function preflight(change = {}) {
  const env = {
    WORKER_NAME: 'student', LIVE_ENABLED: 'true', PANEL_URL: 'https://student.example.com',
    CLOUDFLARE_ACCOUNT_ID: 'e'.repeat(32), CLOUDFLARE_API_TOKEN: 'cf-test', GH_TOKEN: 'gh-test',
    GITHUB_REPOSITORY: 'student/installer', SOURCE_REPO: 'BerkDrmz/unitakip-public',
    REVISION: sha, GITHUB_SHA: installer, INSTALLER: change.first ? '' : installer,
    APPROVED_FROM: change.first ? '' : installed,
  };
  const settings = { PANEL_URL: env.PANEL_URL, LIVE_ENABLED: env.LIVE_ENABLED, CLASSROOM_BROKER_URL: 'custom',
    ...(!change.first && { KADRAN_GITHUB_REPO: env.GITHUB_REPOSITORY, KADRAN_REVISION: installed,
      KADRAN_UPDATE_SOURCE: 'official' }), ...change.settings };
  const bindings = Object.entries(settings).map(([name, text]) => ({ name, type: 'plain_text', text }));
  bindings.push({ name: 'MONITOR', type: 'durable_object_namespace', class_name: change.monitor || 'Monitor' });
  if (change.extra) bindings.push({ name: 'EXTRA', type: 'kv_namespace' });
  const keys = ['CONFIG_PARTS', 'CONFIG_0', 'STATE_KEY', 'ADMIN_TOKEN', 'KADRAN_GITHUB_TOKEN'].filter(k => k !== change.missing);
  const api = {
    settings: { result: { bindings } }, secrets: { result: keys.map(name => ({ name })) },
    schedules: { result: { schedules: (change.crons || triggers.crons).map(cron => ({ cron })) } },
    compare: { status: change.status || 'ahead', merge_base_commit: { sha: installed } },
    source: { object: { sha: change.head || sha } }, user: { object: { sha: change.user || installer } },
  };
  const setup = `
    const responses = ${JSON.stringify(api)};
    const readFileSync = () => JSON.stringify({ triggers: ${JSON.stringify(triggers)} });
    const fetch = async (url, options) => {
      const gh = url.startsWith('https://api.github.com/repos/');
      if (options.headers.Authorization !== (gh ? 'Bearer gh-test' : 'Bearer cf-test')) throw Error('wrong credential');
      const key = gh ? url.includes('/compare/') ? 'compare' : url.includes('/student/') ? 'user' : 'source' : url.split('/').pop();
      return Response.json(responses[key]);
    };
  `;
  return spawnSync(process.execPath, ['--input-type=module'], {
    env, input: setup + steps[1].replace(/^\s*import .*;$/gm, ''), encoding: 'utf8',
  });
}

test('ZIP bootstrap and an outdated fork both pass without changing the stored panel URL or schedule', () => {
  for (const change of [{ first: true }, {}]) {
    const result = preflight(change);
    assert.equal(result.status, 0, result.stderr);
  }
});

test('preflight blocks mismatched installations, data bindings, keys, schedules and unapproved revisions', () => {
  for (const change of [
    { settings: { PANEL_URL: 'https://other.test' } }, { settings: { LIVE_ENABLED: 'false' } },
    { settings: { KADRAN_REVISION: installer } }, { settings: { KADRAN_GITHUB_REPO: 'other/installer' } },
    { monitor: 'Other' }, { extra: true }, { missing: 'STATE_KEY' }, { missing: 'CONFIG_0' },
    { crons: [] }, { head: installer }, { user: sha }, { status: 'diverged' },
  ]) assert.equal(preflight(change).status, 1, JSON.stringify(change));
});
