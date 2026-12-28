// Only the server selects the repository, workflow and branch. No deploy credentials in the panel.
const SHA = /^[0-9a-f]{40}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/;
const KEY = 'kadran.update.v1';
const WORKFLOW = 'kadran-update.yml';
const MAX_WAIT = 30 * 60 * 1000;

export class UpdateError extends Error {
  constructor(code, status = 409) { super(code); this.code = code; this.status = status; }
}

export function versionInfo(env) {
  const repository = REPO.test(env.KADRAN_GITHUB_REPO || '') ? env.KADRAN_GITHUB_REPO : null;
  const current = SHA.test(env.KADRAN_REVISION || '') ? env.KADRAN_REVISION : null;
  return { repository, current, enabled: Boolean(repository && current && env.KADRAN_GITHUB_TOKEN) };
}

async function github(env, path, fetcher, payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetcher(`https://api.github.com/repos/${env.KADRAN_GITHUB_REPO}/${path}`, {
      method: payload ? 'POST' : 'GET', redirect: 'manual', signal: controller.signal,
      headers: {
        'User-Agent': 'Kadran-Updates', Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10', Authorization: `Bearer ${env.KADRAN_GITHUB_TOKEN}`,
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if (payload && [400, 409, 422, 429].includes(response.status)) throw new UpdateError('update_rejected', 409);
      throw new UpdateError([401, 403, 404].includes(response.status) ? 'update_access' : 'update_network', 502);
    }
    if (response.status === 204) return {};
    return await response.json();
  } catch (error) {
    if (error instanceof UpdateError) throw error;
    throw new UpdateError('update_network', 502);
  } finally {
    clearTimeout(timer);
  }
}

export async function updateInfo(env, storage, input, fetcher = fetch, now = Date.now()) {
  const info = versionInfo(env);
  const { current, repository, enabled } = info;
  const action = input?.action;
  if (!['info', 'check', 'install', 'status'].includes(action)) throw new UpdateError('bad_request', 400);
  if (!enabled) {
    if (action === 'info') return info;
    throw new UpdateError('update_setup');
  }
  if (action === 'install' && (input.confirm !== true || input.current !== current ||
      typeof input.revision !== 'string' || !SHA.test(input.revision) || input.revision === current)) throw new UpdateError('update_changed');
  const previous = await storage.get(KEY);
  const job = previous?.repository === repository ? previous : null;
  const link = id => `https://github.com/${repository}/actions` + (id ? `/runs/${id}` : '');
  const expired = job && now - job.at >= MAX_WAIT;
  // A run may still be awaiting a GitHub environment approval long after the job timeout.
  const pending = job && job.from === current && (job.id || !expired);
  if (action === 'status' && job?.revision === current) return { ...info, state: 'installed' };
  if (pending) {
    if (action === 'install') throw new UpdateError('update_pending');
    const waiting = { ...info, state: job.id || job.accepted ? 'pending' : 'unconfirmed',
      latest: job.revision, runUrl: link(job.id) };
    if (action === 'info' || !job.id) return waiting;
    const run = await github(env, `actions/runs/${job.id}`, fetcher);
    if (run?.head_sha !== job.revision || run.status === 'completed' && run.conclusion !== 'success') {
      await storage.delete(KEY);
      return { ...waiting, state: 'failed' };
    }
    // A green CI result alone doesn't prove the panel has been upgraded.
    if (expired && run.status === 'completed') {
      await storage.delete(KEY);
      return { ...waiting, state: 'unknown' };
    }
    return waiting;
  }
  if (action === 'info') return info;
  if (action === 'status') return { ...info, state: 'unknown', runUrl: link(job?.id) };

  const head = await github(env, 'git/ref/heads/main', fetcher);
  const latest = head?.object?.sha;
  if (head?.object?.type !== 'commit' || typeof latest !== 'string' || !SHA.test(latest)) throw new UpdateError('update_network', 502);
  if (action === 'install' && input.revision !== latest) throw new UpdateError('update_changed');
  if (latest === current) return { ...info, state: 'current', latest };
  // Request a later page to omit the changed-file list; only the ancestry fields are needed.
  const comparison = await github(env, `compare/${current}...${latest}?per_page=1&page=2`, fetcher);
  if (comparison?.status !== 'ahead' || comparison.merge_base_commit?.sha !== current) throw new UpdateError('update_diverged');
  if (action === 'check') return { ...info, state: 'available', latest };

  // Persist the attempt before dispatch. An interrupted POST must not be replayed automatically.
  const attempt = { repository, from: current, revision: latest, at: now };
  await storage.put(KEY, attempt);
  let run;
  try {
    run = await github(env, `actions/workflows/${WORKFLOW}/dispatches`, fetcher,
      { ref: 'main', inputs: { revision: latest, previous: current } });
  } catch (error) {
    if (['update_access', 'update_rejected'].includes(error.code)) await storage.delete(KEY);
    throw error;
  }
  const id = run?.workflow_run_id;
  attempt.accepted = true;
  if (Number.isSafeInteger(id) && id > 0) attempt.id = id;
  await storage.put(KEY, attempt);
  return { ...info, state: 'pending', latest, runUrl: link(attempt.id) };
}
