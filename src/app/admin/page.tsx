"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight, CircleDot, ExternalLink, GalleryHorizontal, Globe, Loader2, Lock, MessageSquareText, Presentation, ScrollText } from "lucide-react";
import { presentations, type PresentationMeta } from "@/content/registry";
import {
  isLive, isOpenFeedback, isOpenRequest, useDeckDetails, useProblemPanel, type DeckRequest,
} from "@/components/admin/deck-details";
import type { Feedback } from "@/lib/feedback";

/** Latest entries on the page itself; the number above opens all of them. */
const LATEST = 8;

const FILTERS: { key: string; label: string; test: (deck: PresentationMeta) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "scroll", label: "Scroll", test: (d) => d.type === "scroll" },
  { key: "slides", label: "Slides", test: (d) => d.type === "slides" },
  { key: "public", label: "Public", test: (d) => (d.visibility ?? "public") === "public" },
  { key: "hidden", label: "Not listed", test: (d) => (d.visibility ?? "public") !== "public" },
  { key: "unfinished", label: "Not live", test: (d) => !isLive(d) },
];

const shortDay = (date: string) => new Date(date).toLocaleDateString("en", { day: "numeric", month: "short" });

export default function AdminDashboard() {
  const { requests, feedback, loading, problem, decks, requestList, feedbackList } = useDeckDetails();
  const explain = useProblemPanel();
  const [filter, setFilter] = useState("all");

  const live = presentations.filter(isLive);
  const locked = presentations.filter((p) => p.protected);
  const waiting = requests.filter(isOpenRequest);
  const unanswered = feedback.filter(isOpenFeedback);
  const filters = FILTERS.map((f) => ({ ...f, list: presentations.filter(f.test) })).filter((f) => f.list.length > 0);
  const shown = filters.find((f) => f.key === filter) ?? filters[0];

  return (
    <div className="space-y-9">
      <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>

      <div className="deck-stats">
        <Stat label="Live" icon={<Globe />} value={live.length} sub={`of ${presentations.length} presentations`}
          onOpen={() => decks("Live presentations", live, "Finished and not a draft.")} />
        <Stat label="With a password" icon={<Lock />} value={locked.length} sub={locked.length ? "Visitors are asked for it" : "Nobody is asked for one"}
          onOpen={() => decks("With a password", locked, "Visitors type a password before these open.")} />
        <Stat label="Requests waiting" icon={<CircleDot />} value={waiting.length} sub={`of ${requests.length} ever asked`} loading={loading} unknown={!!problem}
          onOpen={() => (problem ? explain("Requests waiting") : requestList("Requests", [...waiting, ...requests.filter((r) => !isOpenRequest(r))], `${waiting.length} waiting, listed first.`))} />
        <Stat label="Open feedback" icon={<MessageSquareText />} value={unanswered.length} sub={`of ${feedback.length} ever sent`} loading={loading} unknown={!!problem}
          onOpen={() => (problem ? explain("Open feedback") : feedbackList("Feedback", [...unanswered, ...feedback.filter((f) => !isOpenFeedback(f))], `${unanswered.length} open, listed first.`))} />
      </div>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Presentations</h2>
          <div className="deck-tabs" role="group" aria-label="Which presentations">
            {filters.map((f) => (
              <button key={f.key} type="button" aria-pressed={f === shown} onClick={() => setFilter(f.key)}>{f.label}<b>{f.list.length}</b></button>
            ))}
          </div>
        </div>
        <div className="deck-list">{shown?.list.map((p) => <DeckItem key={p.slug} deck={p} />)}</div>
      </section>

      <div className="grid gap-9 lg:grid-cols-2">
        <Latest title="Requests" loading={loading} problem={problem} empty="Nothing asked for yet.">
          {requests.slice(0, LATEST).map((r) => <RequestItem key={r.issueNumber} request={r} />)}
        </Latest>
        <Latest title="Feedback" loading={loading} problem={problem} empty="No feedback yet.">
          {feedback.slice(0, LATEST).map((f) => <FeedbackItem key={f.id} item={f} />)}
        </Latest>
      </div>
    </div>
  );
}

function Stat({ label, icon, value, sub, loading = false, unknown = false, onOpen }: {
  label: string; icon: ReactNode; value: number; sub: string; loading?: boolean; unknown?: boolean; onOpen: () => void;
}) {
  return (
    <button type="button" className="deck-stat" onClick={onOpen}>
      <span>{icon}{label}</span>
      {loading ? <b className="is-unknown">…</b> : unknown ? <b className="is-unknown">Unknown</b> : <b>{value}</b>}
      <small>{unknown ? "GitHub could not be read" : loading ? "Loading" : sub}</small>
    </button>
  );
}

function Latest({ title, loading, problem, empty, children }: { title: string; loading: boolean; problem: string | null; empty: string; children: ReactNode[] }) {
  return (
    <section className="min-w-0">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      <div className="deck-list">
        {loading ? <p className="deck-empty flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading</p>
          : problem ? <p className="deck-empty">Not available: GitHub could not be read.</p>
          : children.length === 0 ? <p className="deck-empty">{empty}</p> : children}
      </div>
    </section>
  );
}

function DeckItem({ deck: d }: { deck: PresentationMeta }) {
  const { deck } = useDeckDetails();
  const ended = d.expiresAt && new Date(d.expiresAt) < new Date();
  const reach = { public: "", unlisted: "Unlisted", private: "Private" }[d.visibility ?? "public"];
  const note = ended ? "Ended" : { live: reach, draft: "Draft", generating: "Being made", failed: "Failed" }[d.status ?? "live"];
  return (
    <div className="deck-item">
      <button type="button" onClick={() => deck(d)}>
        <span className="deck-item-icon">{d.type === "slides" ? <GalleryHorizontal /> : d.type === "scroll" ? <ScrollText /> : <Presentation />}</span>
        <span><b>{d.title}</b><small>{[d.customer, d.date, `/${d.slug}`].filter(Boolean).join(", ")}</small></span>
        {note && <span className={`deck-item-note${ended || d.status === "failed" ? " is-warning" : ""}`}>{note}</span>}
        {d.protected && <Lock className="h-4 w-4 shrink-0 text-muted" aria-label="With a password" />}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </button>
      <a href={`/${d.slug}`} target="_blank" rel="noreferrer" aria-label={`Open ${d.title}`} title="Open the presentation"><ExternalLink aria-hidden /></a>
    </div>
  );
}

function RequestItem({ request: r }: { request: DeckRequest }) {
  const { request } = useDeckDetails();
  return (
    <div className="deck-item">
      <button type="button" onClick={() => request(r)}>
        <span className="deck-item-icon"><CircleDot /></span>
        <span><b>{r.title}</b><small>#{r.issueNumber}, {shortDay(r.createdAt)}</small></span>
        <span className={`deck-item-note${isOpenRequest(r) ? " is-warning" : ""}`}>{isOpenRequest(r) ? "Waiting" : "Done"}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </button>
    </div>
  );
}

function FeedbackItem({ item: f }: { item: Feedback }) {
  const { feedbackItem } = useDeckDetails();
  return (
    <div className="deck-item">
      <button type="button" onClick={() => feedbackItem(f)}>
        <span className="deck-item-icon"><MessageSquareText /></span>
        <span><b>{f.content}</b><small>{f.pageUrl}, {shortDay(f.createdAt)}</small></span>
        <span className={`deck-item-note${f.status === "new" ? " is-warning" : ""}`}>{{ new: "New", reviewed: "Reviewed", completed: "Done" }[f.status]}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </button>
    </div>
  );
}
