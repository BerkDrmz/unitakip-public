import { MonitorError, itemFingerprint, mergeSnapshot, text } from './core.js';
import { classroomItem, classroomRandomToken } from './classroom.js';
import { platformRecovered } from './health.js';
import { hash } from './hash.js';
import { clearSiteRecords } from './sites.js';

export const CLASSROOM_SCRIPT_PATH = '/sync/classroom/';
export const CLASSROOM_SCRIPT_LIMIT = 1024 * 1024;
const ID = /^[a-zA-Z0-9_-]{1,120}$/;
const SOURCE = /^[a-f0-9-]{36}$/i;
const TOKEN = /^([a-zA-Z0-9_-]{43})\.([a-zA-Z0-9_-]{43})$/;
export const validClassroomScriptKey = (token) => TOKEN.test(token || '');
const encoder = new TextEncoder();
const signingKey = (secret) => crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const message = (site, nonce) => encoder.encode(`unitakip/classroom-script/v1/${site}/${nonce}`);

export async function issueClassroomScriptKey(site, secret) {
  const nonce = classroomRandomToken();
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(secret), message(site, nonce)));
  const encoded = btoa(String.fromCharCode(...signature)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return `${nonce}.${encoded}`;
}

export async function verifyClassroomScriptKey(token, site, secret) {
  const match = TOKEN.exec(token || '');
  if (!match || typeof secret !== 'string' || secret.length < 32) return false;
  const [, nonce, encoded] = match;
  const signature = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/') + '='), (letter) => letter.charCodeAt(0));
  return crypto.subtle.verify('HMAC', await signingKey(secret), signature, message(site, nonce));
}

export function matchesClassroomScriptKey(token, digest) {
  if (!validClassroomScriptKey(token) || typeof digest !== 'string' || digest.length !== 64) return false;
  const actual = hash(token);
  let diff = 0;
  for (let index = 0; index < digest.length; index++) diff |= digest.charCodeAt(index) ^ actual.charCodeAt(index);
  return diff === 0;
}

const invalid = () => new MonitorError('bad_request', 'Classroom aktarım paketi okunamadı.');
export function readClassroomScriptSnapshot(payload, now) {
  const { source, capturedAt, courses } = payload || {};
  if (typeof source !== 'string' || !SOURCE.test(source) || !Number.isSafeInteger(capturedAt) ||
      capturedAt < now - 15 * 60000 || capturedAt > now + 120000 ||
      !Array.isArray(courses) || courses.length > 80) throw invalid();
  const items = [], complete = ['classroom/courses'], errors = [];
  const courseIds = new Set();
  for (const course of courses) {
    if (typeof course?.id !== 'string' || !ID.test(course.id) || courseIds.has(course.id) || typeof course.name !== 'string' || !text(course.name)) throw invalid();
    courseIds.add(course.id);
    const resources = [['courseWork', 'assignment'], ['announcements', 'announcement']];
    const failed = course.failed === undefined ? [] : course.failed;
    if (course.courseWorkMaterial !== undefined || (Array.isArray(failed) && failed.includes('courseWorkMaterial'))) {
      resources.push(['courseWorkMaterial', 'material']);
    }
    if (!Array.isArray(failed) || failed.some(key => !resources.some(([name]) => name === key))) throw invalid();
    for (const [resource, kind] of resources) {
      const scope = `classroom/${course.id}/${resource}`;
      if (failed.includes(resource)) {
        if (course[resource] !== undefined) throw invalid();
        errors.push({ scope, code: 'partial' });
        continue;
      }
      if (!Array.isArray(course[resource]) || items.length + course[resource].length > 2000) throw invalid();
      const seen = new Set();
      for (const entry of course[resource]) {
        if (typeof entry?.id !== 'string' || !ID.test(entry.id) || seen.has(entry.id)) throw invalid();
        for (const field of ['title', 'description', 'text', 'alternateLink', 'creationTime']) {
          if (entry[field] !== undefined && typeof entry[field] !== 'string') throw invalid();
        }
        seen.add(entry.id);
        items.push(classroomItem({ ...course, name: text(course.name).slice(0, 250) }, kind, scope, entry));
      }
      complete.push(scope);
    }
  }
  return { source, capturedAt, items, complete, errors, courseIds, attachmentVersion: payload.attachmentVersion };
}

export function importClassroomScriptSnapshot(state, site, bridge, update, now) {
  if (bridge.source === update.source && bridge.capturedAt >= update.capturedAt) return { ok: true, duplicate: true };
  if (bridge.source && bridge.source !== update.source && !bridge.allowNewSource) throw new MonitorError('classroom_source', 'Apps Script için yeniden eşleştirme gerekli.');
  if (bridge.source !== update.source) {
    // Never replace a paired account with an incomplete first snapshot.
    if (update.errors.length && bridge.source) throw invalid();
    // The trigger can start while the existing Google connection handles monitoring.
    const current = state.platforms[site.id]?.classroom;
    if (update.errors.length && (current?.refreshToken || current?.broker)) {
      return { ok: true, items: 0, partial: true };
    }
    clearSiteRecords(state, site.id);
    (state.classroomBridges ||= {})[site.id] = bridge;
  } else {
    for (const scope of Object.keys(state.platforms[site.id]?.scopes || {})) {
      // A legacy sender cannot report materials. Only retire scopes belonging to an inactive course.
      if (scope.startsWith('classroom/') && scope !== 'classroom/courses' && !update.courseIds.has(scope.split('/')[1])) {
        update.complete.push(scope);
      }
    }
  }
  // On the migration to attachment support, enrich existing rows silently.
  // New assignments and any simultaneous changes to titles or deadlines still notify.
  if (update.attachmentVersion === 2 && !bridge.attachmentVersion) {
    for (const item of update.items) {
      const old = state.platforms[site.id]?.items?.[item.id];
      if (!old || !item.files?.length) continue;
      if (old.fingerprint === itemFingerprint({ ...item, files: undefined })) {
        old.item = item;
        old.fingerprint = itemFingerprint(item);
      }
    }
    if (!update.errors.length) bridge.attachmentVersion = 2;
  }
  const previousIncident = state.platforms[site.id]?.healthIncident?.key;
  mergeSnapshot(state, site.id, update, now);
  const record = state.platforms[site.id];
  delete record.classroom;
  if (previousIncident && !update.errors.length) for (const [key, change] of Object.entries(state.pending || {})) {
    if (change.noticeKey === previousIncident) delete state.pending[key];
  }
  if (state.siteTests) delete state.siteTests[site.id];
  Object.assign(bridge, { source: update.source, capturedAt: update.capturedAt, receivedAt: now, allowNewSource: false });
  if (update.errors.length) return { ok: true, items: update.items.length, partial: true };
  platformRecovered(state, site.id, now, { full: true });
  return { ok: true, items: update.items.length };
}
