import { combinedRecords, deadlineKind } from "./deadlines.js";

const PREVIEW_LIMIT = 5;

export function latestAnnouncements(sites, tasks) {
  return combinedRecords(sites, tasks)
    .filter(item => deadlineKind(item) === "announcement")
    .slice(0, PREVIEW_LIMIT);
}

export function latestNotifications(activity = []) {
  return [...activity].sort((a, b) => (b.sentAt || 0) - (a.sentAt || 0)).slice(0, PREVIEW_LIMIT);
}
