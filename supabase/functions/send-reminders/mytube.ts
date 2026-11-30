/**
 * New uploads from MyTube (my YouTube learning feed, github.com/KunalShukla-Al/mytube) to push:
 * the ones from channels I starred there, published in the last few hours, newest first.
 * MyTube publishes them every 30 minutes as data/fresh.json; my starred channels and the on/off
 * switch come from its synced document (mytube_sync, migration 067).
 */

export interface FreshUpload {
  i: string; // video id
  t: string; // title
  c: string; // channel id
  n: string; // channel name
  p: string; // published, ISO
}

export interface MytubeDoc {
  starredChannels?: string[];
  notifyStarred?: boolean;
}

export const MYTUBE_URL = "https://kunalshukla-al.github.io/mytube/";

export function uploadsToPush(fresh: FreshUpload[], doc: MytubeDoc | null, now: number, hours = 12, max = 3): FreshUpload[] {
  if (!doc || doc.notifyStarred === false) return [];
  const starred = new Set(doc.starredChannels ?? []);
  if (!starred.size) return [];
  const since = now - hours * 3_600_000;
  return fresh
    .filter((u) => starred.has(u.c) && Date.parse(u.p) >= since)
    .sort((a, b) => b.p.localeCompare(a.p))
    .slice(0, max);
}
