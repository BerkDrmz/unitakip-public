// Only the server selects the repository, workflow and branch. No deploy credentials in the panel.
const SHA = /^[0-9a-f]{40}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/;
// The public release is read-only. Only the installation's own repo can receive a dispatch.
const OFFICIAL = 'BerkDrmz/unitakip-public';
const CACHE = 'kadran.release.v1';
const CHECK_INTERVAL = 60 * 60 * 1000;
const KEY = 'kadran.update.v1';
const WORKFLOW = 'kadran-update.yml';
const MAX_WAIT = 30 * 60 * 1000;

export class UpdateError extends Error {
  constructor(code, status = 409) { super(code); this.code = code; this.status = status; }
}

export function versionInfo(env) {
  const repository = REPO.test(env.KADRAN_GITHUB_REPO || '') ? env.KADRAN_GITHUB_REPO : null;
  const current = SHA.test(env.KADRAN_REVISION || '') ? env.KADRAN_REVISION : null;
  const official = env.KADRAN_UPDATE_SOURCE === 'official';
  return { repository, current, ...(official ? { source: OFFICIAL } : {}),
    enabled: Boolean(repository && current && env.KADRAN_GITHUB_TOKEN && (!env.KADRAN_UPDATE_SOURCE || official)) };
}

async function github(env, path, fetcher, payload, publicRead = false) {
  const repo = publicRead ? OFFICIAL : env.KADRAN_GITHUB_REPO;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetcher(`https://api.github.com/repos/${repo}/${path}`, {
      method: payload ? 'POST' : 'GET', redirect: 'manual', signal: controller.signal,
      headers: {
        'User-Agent': 'Kadran-Updates', Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10', ...(publicRead ? {} : { Authorization: `Bearer ${env.KADRAN_GITHUB_TOKEN}` }),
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

async function mainCommit(env, fetcher, publicRead) {
  const head = await github(env, 'git/ref/heads/main', fetcher, null, publicRead);
  const sha = head?.object?.sha;
  if (head?.object?.type !== 'commit' || typeof sha !== 'string' || !SHA.test(sha)) throw new UpdateError('update_network', 502);
  return sha;
}

export async function updateInfo(env, storage, input, fetcher = fetch, now = Date.now()) {
  const info = versionInfo(env);
  const { current, repository, enabled } = info;
  const official = Boolean(info.source);
  const automatic = input?.action === 'discover';
  const action = automatic ? (official && enabled ? 'check' : 'info') : input?.action;
  if (!['info', 'check', 'install', 'status'].includes(action)) throw new UpdateError('bad_request', 400);
  if (!enabled) {
    if (action === 'info') return info;
    throw new UpdateError('update_setup');
  }
  if (action === 'install' && (input.confirm !== true || input.current !== current ||
      typeof input.revision !== 'string' || !SHA.test(input.revision) || input.revision === current)) throw new UpdateError('update_changed');
  const previous = await storage.get(KEY);
  const job = previous?.repository === repository && previous.source === info.source ? previous : null;
  const link = id => `https://github.com/${repository}/actions` + (id ? `/runs/${id}` : '');
  const expired = job && now - job.at >= MAX_WAIT;
  // A run may still be awaiting a GitHub environment approval long after the job timeout.
  const pending = job && job.from === current && (job.id || !expired);
  if (action === 'status' && job?.revision === current) return { ...info, state: 'installed' };
  if (pending) {
    if (action === 'install') throw new UpdateError('update_pending');
    const waiting = { ...info, state: job.id || job.accepted ? 'pending' : 'unconfirmed',
      latest: job.revision, runUrl: link(job.id) };
    if (automatic || action === 'info' || !job.id) return waiting;
    const run = await github(env, `actions/runs/${job.id}`, fetcher);
    if (run?.head_sha !== (job.workflowSha || job.revision) || run.status === 'completed' && run.conclusion !== 'success') {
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

  // Only automatic reads are cached. Approval always rechecks the exact public head.
  if (automatic) {
    const saved = await storage.get(CACHE);
    if (saved?.current === current && saved.source === info.source && now >= saved.at && now < saved.until) {
      return saved.latest ? { ...info, state: saved.latest === current ? 'current' : 'available', latest: saved.latest } : info;
    }
  }
  const remember = async latest => {
    const until = now + (latest ? CHECK_INTERVAL : 5 * 60 * 1000);
    await storage.put(CACHE, { source: info.source, current, latest, at: now, until });
  };
  let latest;
  try {
    latest = await mainCommit(env, fetcher, official);
    if (action === 'install' && input.revision !== latest) throw new UpdateError('update_changed');
    if (latest !== current) {
      // Omit the changed-file list. Only the ancestry fields are needed.
      const comparison = await github(env, `compare/${current}...${latest}?per_page=1&page=2`, fetcher, null, official);
      if (comparison?.status !== 'ahead' || comparison.merge_base_commit?.sha !== current) throw new UpdateError('update_diverged');
    }
  } catch (err) {
    if (!automatic) throw err;
    await remember(null);
    return info;
  }
  if (action === 'check') {
    if (official) await remember(latest);
    return { ...info, state: latest === current ? 'current' : 'available', latest };
  }

  // Persist the attempt before dispatch. An interrupted POST must not be replayed automatically.
  const attempt = { repository, from: current, revision: latest, at: now };
  if (official) {
    // GitHub's run.head_sha identifies the installer in the user's repo, not the public release.
    attempt.source = info.source;
    attempt.workflowSha = await mainCommit(env, fetcher, false);
  }
  await storage.put(KEY, attempt);
  let run;
  try {
    run = await github(env, `actions/workflows/${WORKFLOW}/dispatches`, fetcher,
      { ref: 'main', inputs: { revision: latest, previous: current, ...(official ? { installer: attempt.workflowSha } : {}) } });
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
