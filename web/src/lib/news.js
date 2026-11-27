// news.js — 11.9c's what's-new card decisions, pure and node-tested. The
// card is quiet by contract: it exists only in the lobby (an empty lane),
// only after the tour is done (a fresh install's welcome is the tour, not a
// changelog), and only once per version. components/NewsCard.jsx draws what
// shouldShowNews answers; lib/onboarding.js's markOnboarded writes the
// fresh-install seen mark through markNewsSeen.

export const NEWS_SEEN_KEY = "pixal.news.seen.v1";

// The last version whose card was dismissed (or pre-emptively marked by the
// tour's finish). null = never marked. A throwing storage (private mode)
// reads as "never seen" — the worst case is one extra card, not a crash.
export function newsSeen(storage = globalThis.localStorage) {
  try { return (storage && storage.getItem(NEWS_SEEN_KEY)) || null; } catch { return null; }
}

export function markNewsSeen(version, storage = globalThis.localStorage) {
  try {
    if (version && storage) storage.setItem(NEWS_SEEN_KEY, version);
  } catch { /* private mode / full storage */ }
}

// ALL of these hold, or the card stays away:
// - the running version has headlines (a 404 from a pre-11.8 sidecar arrives
//   as null news and ends here);
// - this version's card was not already seen;
// - the tour is done — a fresh install sees the tour, not news;
// - the open chat has no messages — the card is a lobby resident, never a
//   guest over a conversation.
export function shouldShowNews({ news, seen, onboarded, hasMessages }) {
  if (!news || !Array.isArray(news.items) || news.items.length === 0) return false;
  if (seen === news.version) return false;
  if (!onboarded) return false;
  if (hasMessages) return false;
  return true;
}
