"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Facts, Rows, Section, useDetails, type Row } from "@/components/admin-kit/admin-kit";
import { presentations, type PresentationMeta } from "@/content/registry";
import type { Feedback } from "@/lib/feedback";

export interface DeckRequest {
  slug: string;
  issueNumber: number;
  issueUrl: string;
  state: string;
  title: string;
  createdAt: string;
  labels: string[];
  comments?: { body: string; createdAt: string; author: string }[];
}

const day = (date: string) => new Date(date).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const isLive = (deck: PresentationMeta) => !deck.status || deck.status === "live";
const isExpired = (deck: PresentationMeta) => !!deck.expiresAt && new Date(deck.expiresAt) < new Date();
export const isOpenRequest = (request: DeckRequest) => request.state === "open";
export const isOpenFeedback = (item: Feedback) => item.status !== "completed";

const STATUS = { live: "Live", draft: "Draft", generating: "Being made", failed: "Failed" } as const;
const REACH = {
  public: ["Public", "Listed on the home page and open to anyone."],
  unlisted: ["Unlisted", "Not listed. Anyone with the link can open it."],
  private: ["Private", "Not listed. Opens only with its password."],
} as const;
const statusOf = (deck: PresentationMeta) => STATUS[deck.status ?? "live"];
const reachOf = (deck: PresentationMeta) => REACH[deck.visibility ?? "public"][0];
const formatOf = (deck: PresentationMeta) => (deck.type === "slides" ? "Slides" : "Scroll");
const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, "").replace(/[?#].*$/, "").replace(/^\//, "");

interface DeckData {
  requests: DeckRequest[];
  feedback: Feedback[];
  loading: boolean;
  /** Why requests and feedback could not be read. They are unknown then, not zero. */
  problem: string | null;
  /** Read them again, after something was sent. */
  reload: () => void;
}

interface DeckDetails extends DeckData {
  deck: (deck: PresentationMeta) => void;
  decks: (title: string, list: PresentationMeta[], sub?: string) => void;
  requestList: (title: string, list: DeckRequest[], sub?: string) => void;
  request: (request: DeckRequest) => void;
  feedbackList: (title: string, list: Feedback[], sub?: string) => void;
  feedbackItem: (item: Feedback) => void;
}

const Context = createContext<DeckData | null>(null);

/** Reads requests and feedback once for every admin page. It goes around the DetailProvider, so the panel can use it too. */
export function DeckDataProvider({ children }: { children: ReactNode }) {
  const [requests, setRequests] = useState<DeckRequest[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    let current = true;
    const read = async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`The server answered ${res.status}.`);
      return res.json();
    };
    Promise.all([read("/api/presentations/status"), read("/api/feedback")])
      .then(([status, items]) => {
        if (!current) return;
        setRequests(status.issues ?? []);
        setFeedback(Array.isArray(items) ? items : []);
        setProblem(status.error ?? null);
      })
      .catch((error: Error) => current && setProblem(error.message))
      .finally(() => current && setLoading(false));
    return () => { current = false; };
  }, [round]);

  const value = useMemo(() => ({ requests, feedback, loading, problem, reload }), [requests, feedback, loading, problem, reload]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The requests and feedback, and what opens the details behind each deck and number. */
export function useDeckDetails(): DeckDetails {
  const data = useContext(Context);
  if (!data) throw new Error("useDeckDetails needs a DeckDataProvider above it.");
  const { open } = useDetails();

  const deck = useCallback((d: PresentationMeta) => open({
    kicker: "Presentation", title: d.title, sub: d.subtitle, link: { label: "Open the presentation", href: `/${d.slug}` }, body: <DeckBody deck={d} />,
  }), [open]);
  const decks = useCallback((title: string, list: PresentationMeta[], sub?: string) => open({
    kicker: "Presentations", title, value: list.length, sub, body: <DeckRows decks={list} />,
  }), [open]);
  const request = useCallback((r: DeckRequest) => open({
    kicker: r.labels.includes("presentation-update") ? "Update request" : "Request", title: r.title,
    sub: `${isOpenRequest(r) ? "Waiting" : "Done"}, asked on ${day(r.createdAt)}`, link: { label: `Open #${r.issueNumber} on GitHub`, href: r.issueUrl }, body: <RequestBody request={r} />,
  }), [open]);
  const requestList = useCallback((title: string, list: DeckRequest[], sub?: string) => open({
    kicker: "Requests", title, value: list.length, sub, body: <RequestRows requests={list} />,
  }), [open]);
  const feedbackItem = useCallback((f: Feedback) => open({
    kicker: "Feedback", title: f.content, sub: `Sent on ${day(f.createdAt)}`, link: { label: `Open #${f.issueNumber} on GitHub`, href: f.issueUrl }, body: <FeedbackBody item={f} />,
  }), [open]);
  const feedbackList = useCallback((title: string, list: Feedback[], sub?: string) => open({
    kicker: "Feedback", title, value: list.length, sub, body: <FeedbackRows items={list} />,
  }), [open]);

  return useMemo(
    () => ({ ...data, deck, decks, request, requestList, feedbackItem, feedbackList }),
    [data, deck, decks, request, requestList, feedbackItem, feedbackList],
  );
}

/** Shown wherever a number depends on GitHub and GitHub could not be read. */
export function useProblemPanel() {
  const { open } = useDetails();
  const { problem } = useDeckDetails();
  return (title: string) => open({
    kicker: "Not available", title, sub: "Requests and feedback are GitHub issues, and they could not be read.",
    body: <Section title="What the server said"><p className="deck-note">{problem}</p></Section>,
  });
}

export function DeckRows({ decks, onPick }: { decks: PresentationMeta[]; onPick?: (deck: PresentationMeta) => void }) {
  const { deck: openDeck } = useDeckDetails();
  return <Rows
    empty="No presentations here."
    rows={decks.map((d): Row => ({
      key: d.slug, label: d.title, sub: `${formatOf(d)}, ${d.date}`, note: isLive(d) ? reachOf(d) : statusOf(d), onOpen: () => (onPick ?? openDeck)(d),
    }))}
  />;
}

export function RequestRows({ requests, empty = "No requests here." }: { requests: DeckRequest[]; empty?: string }) {
  const { request } = useDeckDetails();
  return <Rows empty={empty} rows={requests.map((r): Row => ({
    key: String(r.issueNumber), label: r.title, sub: `#${r.issueNumber}, ${day(r.createdAt)}`, note: isOpenRequest(r) ? "Waiting" : "Done", onOpen: () => request(r),
  }))} />;
}

const FEEDBACK_STATUS = { new: "New", reviewed: "Reviewed", completed: "Done" } as const;

export function FeedbackRows({ items, empty = "No feedback here." }: { items: Feedback[]; empty?: string }) {
  const { feedbackItem } = useDeckDetails();
  return <Rows empty={empty} rows={items.map((f): Row => ({
    key: f.id, label: f.content, sub: `${f.pageUrl}, ${day(f.createdAt)}`, note: FEEDBACK_STATUS[f.status], onOpen: () => feedbackItem(f),
  }))} />;
}

/** Everything an admin sets or learns about one deck; every fact opens the decks that share it. */
export function DeckBody({ deck: d, page = false }: { deck: PresentationMeta; page?: boolean }) {
  const { requests, feedback, loading, problem, decks, requestList, feedbackList } = useDeckDetails();
  const { leave } = useDetails();
  const router = useRouter();
  const asked = requests.filter((r) => r.slug === d.slug);
  const said = feedback.filter((f) => pathOf(f.pageUrl) === d.slug);
  const same = (title: string, test: (other: PresentationMeta) => boolean, sub?: string) => () => decks(title, presentations.filter(test), sub);
  const unknown = loading ? "…" : problem ? "Unknown" : null;
  return <>
    <Facts facts={[
      { label: "Status", value: statusOf(d), sub: isExpired(d) ? "Its end date has passed" : undefined, onOpen: same(statusOf(d), (o) => statusOf(o) === statusOf(d)) },
      { label: "Who can open it", value: reachOf(d), sub: d.protected ? "With a password" : "No password", onOpen: same(reachOf(d), (o) => reachOf(o) === reachOf(d), REACH[d.visibility ?? "public"][1]) },
      { label: "Format", value: formatOf(d), sub: d.slideCount ? plural(d.slideCount, "slide") : undefined, onOpen: same(formatOf(d), (o) => o.type === d.type) },
      { label: "Dated", value: d.date, onOpen: same(d.date, (o) => o.date === d.date) },
      { label: "Requests", value: unknown ?? asked.length, sub: unknown ? undefined : plural(asked.filter(isOpenRequest).length, "waiting", "waiting"), onOpen: unknown ? undefined : () => requestList("Requests", asked, d.title) },
      { label: "Feedback", value: unknown ?? said.length, sub: unknown ? undefined : plural(said.filter(isOpenFeedback).length, "open", "open"), onOpen: unknown ? undefined : () => feedbackList("Feedback", said, d.title) },
      ...(d.customer ? [{ label: "Customer", value: d.customer, onOpen: same(d.customer, (o) => o.customer === d.customer) }] : []),
      ...(d.author ? [{ label: "By", value: d.author, onOpen: same(d.author, (o) => o.author === d.author) }] : []),
      ...(d.expiresAt ? [{ label: isExpired(d) ? "Ended" : "Ends", value: day(d.expiresAt), onOpen: same("Decks with an end date", (o) => !!o.expiresAt) }] : []),
      ...(d.audience?.length ? [{ label: "For", value: d.audience.join(", "), onOpen: same("Decks for a named audience", (o) => !!o.audience?.length) }] : []),
    ]} />
    {!page && <>
      <Section title="About"><p className="deck-note">{d.description}</p></Section>
      <Rows rows={[
        { key: "manage", label: "Manage or ask for a change", sub: "Its page in the admin", onOpen: () => leave(() => router.push(`/admin/${d.slug}`)) },
      ]} />
    </>}
    <DeckSections slug={d.slug} />
  </>;
}

/** The named sections of the deck. Each opens the deck at that section. */
function DeckSections({ slug }: { slug: string }) {
  const [sections, setSections] = useState<string[] | null>(null);
  useEffect(() => {
    let current = true;
    fetch(`/api/presentations/sections?slug=${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => current && setSections(data?.sections ?? null), () => {});
    return () => { current = false; };
  }, [slug]);
  if (!sections?.length) return null;
  return <Section title="Sections" sub="Each opens the presentation there.">
    <Rows rows={sections.map((id) => ({ key: id, label: id, href: `/${slug}#${id}` }))} limit={12} />
  </Section>;
}

function RequestBody({ request: r }: { request: DeckRequest }) {
  const { deck, requests, requestList } = useDeckDetails();
  const [comments, setComments] = useState(r.comments?.length ? r.comments : null);
  const [failed, setFailed] = useState(false);
  const known = !!comments;
  useEffect(() => {
    if (known || !r.slug) return;
    let current = true;
    fetch(`/api/presentations/status?slug=${encodeURIComponent(r.slug)}`)
      .then((res) => res.json())
      .then((data: { issues?: DeckRequest[]; error?: string }) => {
        if (!current) return;
        if (data.error) setFailed(true);
        else setComments(data.issues?.find((i) => i.issueNumber === r.issueNumber)?.comments ?? []);
      })
      .catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [known, r.slug, r.issueNumber]);
  const about = presentations.find((p) => p.slug === r.slug);
  const siblings = requests.filter((o) => o.slug === r.slug);
  return <>
    <Facts facts={[
      { label: "Status", value: isOpenRequest(r) ? "Waiting" : "Done", onOpen: () => requestList(isOpenRequest(r) ? "Waiting requests" : "Finished requests", requests.filter((o) => o.state === r.state)) },
      { label: "Presentation", value: about?.title ?? (r.slug ? `/${r.slug}` : "Not named"), sub: about ? undefined : "Not made yet", onOpen: about ? () => deck(about) : siblings.length > 1 ? () => requestList("Requests", siblings, `/${r.slug}`) : undefined },
    ]} />
    <Section title="What happened since">
      {failed ? <p className="deck-note">The comments could not be read. They are on GitHub.</p>
        : !comments ? <p className="deck-note">{r.slug ? "Loading…" : "Open it on GitHub to read the comments."}</p>
        : comments.length === 0 ? <p className="deck-note">No comments yet.</p>
        : <ol className="deck-comments">{comments.map((c, i) => <li key={i}><small>{c.author}, {day(c.createdAt)}</small><p>{c.body}</p></li>)}</ol>}
    </Section>
  </>;
}

function FeedbackBody({ item: f }: { item: Feedback }) {
  const { feedback, feedbackList, deck } = useDeckDetails();
  const about = presentations.find((p) => p.slug === pathOf(f.pageUrl));
  const samePage = feedback.filter((o) => pathOf(o.pageUrl) === pathOf(f.pageUrl));
  return <>
    <Facts facts={[
      { label: "Status", value: FEEDBACK_STATUS[f.status], onOpen: () => feedbackList(FEEDBACK_STATUS[f.status], feedback.filter((o) => o.status === f.status)) },
      { label: "Page", value: about?.title ?? f.pageUrl, sub: `${samePage.length} on this page`, onOpen: () => (about ? deck(about) : feedbackList("Feedback", samePage, f.pageUrl)) },
      { label: "Wants a reply", value: f.wantsFollowUp ? "Yes" : "No", onOpen: () => feedbackList(f.wantsFollowUp ? "Wants a reply" : "No reply needed", feedback.filter((o) => o.wantsFollowUp === f.wantsFollowUp)) },
    ]} />
    {f.selectedText && <Section title="The words they marked"><p className="deck-note">{f.selectedText}</p></Section>}
    <Rows rows={[{ key: "page", label: "Open the page", sub: f.sectionId ? `At ${f.sectionId}` : f.pageUrl, href: f.sectionId ? `/${pathOf(f.pageUrl)}#${f.sectionId}` : `/${pathOf(f.pageUrl)}` }]} />
  </>;
}
