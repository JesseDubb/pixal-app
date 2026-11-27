// NewsCard.jsx — 11.9c's what's-new card: one quiet card in the lobby after
// an update. Never on a fresh install (the tour is that welcome), never over
// a live conversation, never twice for the same version. Every one of those
// decisions is lib/news.js's shouldShowNews; this file only draws. The split
// mirrors Onboarding.jsx: NewsCardView is the pure tree the node tests walk,
// NewsCard is the stateful mount Chat.jsx places above the lobby greeting.
import { useState } from "react";
import { X, ArrowRight } from "@phosphor-icons/react";
import { Btn } from "../lib/Btn.jsx";
import { W, TYPE, SPACE, RADIUS, MOTION } from "../lib/design-tokens.js";
import { isOnboarded } from "../lib/onboarding.js";
import { markNewsSeen, newsSeen, shouldShowNews } from "../lib/news.js";

const MONO = "ui-monospace, Consolas, monospace";

// The app's standard entrance and nothing more (HistoryGrid's px-reveal is
// the same token): a small rise on MOTION.reveal, off under reduced motion.
const NEWS_CSS = `
@keyframes px-news-in { from { opacity: 0; transform: translateY(6px); }
                        to { opacity: 1; transform: none; } }
.px-news-in { animation: px-news-in ${MOTION.reveal} both; }
@media (prefers-reduced-motion: reduce) { .px-news-in { animation: none !important; } }
`;

export const NewsCardView = ({ news, onClose }) => (
  <section aria-label={`What's new in ${news.version}`} className="px-news-in"
    style={{
      background: "var(--bg2)", border: "1px solid var(--border)",
      borderRadius: RADIUS.card, padding: `${SPACE[16]}px ${SPACE[20]}px`,
      display: "flex", flexDirection: "column", gap: SPACE[12],
    }}>
    <style>{NEWS_CSS}</style>
    <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
      <span style={{ fontSize: TYPE.body, fontWeight: W.heading,
                     color: "var(--accent)" }}>New</span>
      <span style={{ fontFamily: MONO, fontSize: TYPE.label,
                     color: "var(--textTer)" }}>{news.version}</span>
      <button type="button" onClick={() => { markNewsSeen(news.version); onClose(); }}
        aria-label="Close"
        style={{ marginLeft: "auto", background: "none", border: "none",
                 color: "var(--textTer)", cursor: "pointer", padding: 4,
                 display: "inline-flex" }}>
        <X size={14} weight="bold" />
      </button>
    </div>
    <ul style={{ margin: 0, padding: 0, listStyle: "none",
                 display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      {news.items.slice(0, 3).map((item, i) => (
        <li key={i} style={{ display: "flex", gap: SPACE[10], fontSize: TYPE.body,
                             lineHeight: 1.55, color: "var(--text)" }}>
          <span aria-hidden="true" style={{ color: "var(--textTer)" }}>•</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
    {news.more > 0 && (
      <div style={{ fontSize: TYPE.label, color: "var(--textTer)" }}>
        and {news.more} more
      </div>
    )}
    <div>
      <Btn as="a" variant="link" size="sm" href={news.url} target="_blank"
        rel="noreferrer" iconRight={<ArrowRight size={12} weight="bold" />}>
        All notes
      </Btn>
    </div>
  </section>
);

export const NewsCard = ({ news, hasMessages }) => {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || !shouldShowNews({
    news, seen: newsSeen(), onboarded: isOnboarded(), hasMessages,
  })) return null;
  return <NewsCardView news={news} onClose={() => setDismissed(true)} />;
};
