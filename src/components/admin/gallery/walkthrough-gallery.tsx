"use client";

/**
 * The walkthrough and media gallery every admin uses. Copied from the admin-console
 * skill (assets/gallery). Fix it there first, then copy it back into the app, so the
 * apps do not drift apart. Colours come from the --wg-* variables the app sets on
 * `className`; see references/admin-ux-standard.md in the skill.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  MousePointerClick,
  Play,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import s from "./walkthrough-gallery.module.css";

export interface GalleryChapter {
  title: string;
  /** Seconds into the film. Leave out when the chapter has no film. */
  at?: number;
  /** A real picture of the chapter. Without one, a frame is taken from the film. */
  picture?: string | null;
}

export interface GalleryStep {
  title: string;
  text?: string;
  picture: string;
  /** Such as "Before", "After" or "Phone". */
  tag?: string;
}

export interface GalleryItem {
  /** Stable, and safe in an address: it is what ?film= holds. */
  id: string;
  title: string;
  /** One plain sentence. */
  summary?: string;
  /** Who it is for, or which part of the app it shows. */
  label?: string;
  /** A real 16:9 picture from the item itself. Null lists it under "Not captured yet". */
  picture: string | null;
  /** The same picture about 1280 wide, for the lead place. Cards use `picture`, about 640 wide. */
  pictureLarge?: string;
  /** Film: the video file, its captions (.vtt or .srt) and its length in seconds. */
  film?: { src: string; captions?: string; seconds: number };
  chapters?: GalleryChapter[];
  /** Step-by-step pictures, shown over the page. Use it when the guide has no page of its own. */
  steps?: GalleryStep[];
  /** Where to read more, such as the issue a fix answers. Shown beside the steps. */
  links?: { label: string; href: string }[];
  /** Step-by-step guide: the page that shows it, and how many steps it has. */
  guide?: { href: string; steps?: number };
  /** Interactive tour: the address that starts it. */
  live?: { href: string; note?: string };
  /** Short facts such as the date, shown small. */
  facts?: string[];
  /** Something wrong with this item only, such as "2 open issues". */
  flag?: string;
  /** Used for the filter when there are more than 12 items. */
  group?: string;
  /** True puts it in the "Earlier" section, which says once why. */
  older?: boolean;
}

export interface GalleryProps {
  /** Undefined while loading. */
  items: GalleryItem[] | undefined;
  /** Separates one app's watch history from another's in this browser. */
  storageKey: string;
  title?: string;
  intro?: ReactNode;
  headingLevel?: 1 | 2;
  /** False shows only cards. For a second gallery on a page whose first already has a lead. */
  lead?: boolean;
  /** The sentence that explains every older item at once. */
  olderNote?: string;
  error?: string | null;
  onRetry?: () => void;
  /** Shown when there is nothing yet: what will appear here, and how. */
  empty?: ReactNode;
  languages?: { value: string; label: string }[];
  language?: string;
  onLanguage?: (value: string) => void;
  /** Noun for the count and the search box. */
  noun?: { one: string; many: string };
  className?: string;
  footer?: ReactNode;
}

const PARAM = "film";
const SEARCH_FROM = 13;
const SPEEDS = [1, 1.25, 1.5, 2];
const RTL = /^(ar|he|fa|ur)/;

export const clock = (seconds: number) => {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
};

/* ---------- What was watched, kept in this browser ---------- */

type Watch = { at: number; done?: boolean };

function useWatched(storageKey: string) {
  const key = `walkthroughs:${storageKey}`;
  const [all, setAll] = useState<Record<string, Watch>>({});
  useEffect(() => {
    const read = () => {
      try {
        setAll(JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, Watch>);
      } catch {
        setAll({}); // blocked or damaged storage only loses the watch history
      }
    };
    read();
    window.addEventListener("storage", read); // the same gallery open in another tab
    return () => window.removeEventListener("storage", read);
  }, [key]);
  const save = useCallback(
    (id: string, next: Watch) =>
      setAll((now) => {
        const merged = { ...now, [id]: { ...next, done: next.done || now[id]?.done } };
        try {
          localStorage.setItem(key, JSON.stringify(merged));
        } catch {
          /* still remembered until the page closes */
        }
        return merged;
      }),
    [key],
  );
  return { all, save };
}

/* ---------- The open item lives in the address, so Back closes it ---------- */

function useOpenItem() {
  const [open, setOpen] = useState<string | null>(null);
  const pushed = useRef(false);
  useEffect(() => {
    const read = () => {
      const id = new URLSearchParams(window.location.search).get(PARAM);
      if (!id) pushed.current = false;
      setOpen(id);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const address = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set(PARAM, id);
    else url.searchParams.delete(PARAM);
    return url.toString();
  };
  const show = useCallback((id: string) => {
    const already = new URLSearchParams(window.location.search).has(PARAM);
    if (already) window.history.replaceState(window.history.state, "", address(id));
    else {
      window.history.pushState(null, "", address(id));
      pushed.current = true;
    }
    setOpen(id);
  }, []);
  const close = useCallback(() => {
    if (pushed.current) window.history.back();
    else {
      window.history.replaceState(window.history.state, "", address(null));
      setOpen(null);
    }
  }, []);
  return { open, show, close };
}

/* ---------- Chapter pictures, taken from the film when none were supplied ---------- */

function useFrames(item: GalleryItem | undefined): (string | null)[] {
  const src = item?.film?.src;
  const chapters = item?.chapters;
  const wanted = useMemo(() => {
    if (!src || !chapters?.length || chapters.some((c) => c.picture || c.at === undefined)) return null;
    return chapters.map((c, i) => {
      const end = chapters[i + 1]?.at ?? item?.film?.seconds ?? (c.at ?? 0) + 4;
      return (c.at ?? 0) + Math.min(3, Math.max(0.2, (end - (c.at ?? 0)) / 2));
    });
  }, [src, chapters, item?.film?.seconds]);
  const [taken, setTaken] = useState<{ src: string; frames: (string | null)[] } | null>(null);

  useEffect(() => {
    if (!src || !wanted) return;
    let stopped = false;
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    video.playsInline = true;
    video.crossOrigin = "anonymous";
    const frames: (string | null)[] = wanted.map(() => null);
    let index = 0;
    const next = () => {
      if (stopped || index >= wanted.length) return;
      video.currentTime = wanted[index];
    };
    video.onloadeddata = next;
    video.onseeked = () => {
      if (stopped || index >= wanted.length) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = 270;
        const scale = Math.max(480 / video.videoWidth, 270 / video.videoHeight);
        canvas
          .getContext("2d")
          ?.drawImage(video, (480 - video.videoWidth * scale) / 2, 0, video.videoWidth * scale, video.videoHeight * scale);
        frames[index] = canvas.toDataURL("image/jpeg", 0.8);
        setTaken({ src, frames: [...frames] });
      } catch {
        stopped = true; // a film from another address cannot be drawn; the titles are enough
        return;
      }
      index += 1;
      next();
    };
    video.src = src;
    return () => {
      stopped = true;
      video.removeAttribute("src");
      video.load();
    };
  }, [src, wanted]);

  return chapters?.map((c, i) => c.picture ?? (taken?.src === src ? taken?.frames[i] : null) ?? null) ?? [];
}

/* ---------- Captions, read as a transcript ---------- */

export interface Cue {
  at: number;
  end: number;
  text: string;
}

export function parseCaptions(source: string): Cue[] {
  const seconds = (stamp: string) =>
    stamp
      .replace(",", ".")
      .split(":")
      .reduce((total, part) => total * 60 + Number(part), 0);
  return source
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .flatMap((block) => {
      const lines = block.split("\n");
      const row = lines.findIndex((line) => line.includes("-->"));
      if (row < 0) return [];
      const [from, to] = lines[row].split("-->").map((part) => part.trim().split(/\s+/)[0]);
      const text = lines
        .slice(row + 1)
        .join(" ")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .trim();
      const at = seconds(from);
      const end = seconds(to);
      return text && Number.isFinite(at) && Number.isFinite(end) ? [{ at, end, text }] : [];
    });
}

function useTranscript(url?: string) {
  const [read, setRead] = useState<{ url: string; cues: Cue[]; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!url) return;
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
      .then((text) => setRead({ url, cues: parseCaptions(text) }))
      .catch(() => {
        if (!stop.signal.aborted) setRead({ url, cues: [], failed: true });
      });
    return () => stop.abort();
  }, [url]);
  return read && read.url === url ? read : null;
}

/* ---------- The gallery ---------- */

export function WalkthroughGallery({
  items,
  storageKey,
  title,
  intro,
  headingLevel = 1,
  lead: withLead = true,
  olderNote = "Made before the latest changes, so some screens look different now.",
  error,
  onRetry,
  empty,
  languages,
  language,
  onLanguage,
  noun = { one: "walkthrough", many: "walkthroughs" },
  className = "",
  footer,
}: GalleryProps) {
  const { all: watched, save } = useWatched(storageKey);
  const { open, show, close } = useOpenItem();
  const [startAt, setStartAt] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const H = `h${headingLevel}` as "h1" | "h2";
  const Sub = `h${headingLevel + 1}` as "h2" | "h3";
  const dir = language && RTL.test(language) ? "rtl" : "ltr";
  const watchId = useCallback((id: string) => (language ? `${id}:${language}` : id), [language]);

  const captured = useMemo(() => (items ?? []).filter((item) => item.picture), [items]);
  const waiting = useMemo(() => (items ?? []).filter((item) => !item.picture), [items]);
  const searchable = captured.length >= SEARCH_FROM;
  const groups = useMemo(() => [...new Set(captured.flatMap((item) => item.group ?? []))], [captured]);
  const filtering = searchable && (query.trim() !== "" || group !== null);
  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return captured.filter((item) => {
      if (group && item.group !== group) return false;
      const text = [item.title, item.summary, item.label, item.group, ...(item.facts ?? []), ...(item.chapters ?? []).map((c) => c.title)]
        .join(" ")
        .toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [captured, query, group]);

  const current = captured.filter((item) => !item.older);
  const lead = filtering || !withLead ? undefined : (current.find((item) => item.live) ?? current[0] ?? captured[0]);
  const rest = (filtering ? found : captured).filter((item) => item !== lead);
  const recent = rest.filter((item) => !item.older);
  const older = rest.filter((item) => item.older);
  const films = captured.filter((item) => item.film);
  const playing = films.find((item) => item.id === open);
  const guides = captured.filter((item) => !item.film && item.steps?.length);
  const reading = guides.find((item) => item.id === open);

  const start = (id: string, at: number | null = null) => {
    setStartAt(at);
    show(id);
  };
  const card = (item: GalleryItem) => (
    <li key={item.id}>
      <ItemCard item={item} watch={watched[watchId(item.id)]} onOpen={() => start(item.id)} dir={dir} heading={Sub === "h2" ? "h3" : "h4"} />
    </li>
  );

  return (
    <div className={`${s.root} ${className}`} data-walkthrough-gallery="">
      {(title || intro || languages) && (
        <header className={s.header}>
          <div className={s.headerText}>
            {title && <H className={s.title}>{title}</H>}
            {intro && <p className={s.intro}>{intro}</p>}
          </div>
          {languages && languages.length > 1 && onLanguage && (
            <div role="group" aria-label="Language" className={s.choice}>
              {languages.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  lang={option.value}
                  aria-pressed={option.value === language}
                  onClick={() => onLanguage(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </header>
      )}

      {error && (
        <div role="alert" className={s.panel} data-tone="error">
          <p className={s.panelTitle}>The {noun.many} did not load</p>
          <p>{error}</p>
          {onRetry && (
            <button type="button" className={s.secondary} onClick={onRetry}>
              <RotateCcw aria-hidden="true" /> Try again
            </button>
          )}
        </div>
      )}

      {items === undefined && !error && <Skeleton />}

      {items && captured.length === 0 && !error && (
        <div className={s.panel}>
          <p className={s.panelTitle}>Nothing here yet</p>
          <div>{empty ?? `New ${noun.many} appear here as soon as they are published.`}</div>
        </div>
      )}

      {lead && (
        <Lead
          item={lead}
          watch={watched[watchId(lead.id)]}
          onPlay={(at) => start(lead.id, at ?? null)}
          dir={dir}
          Heading={Sub}
        />
      )}

      {searchable && (
        <div className={s.tools}>
          <label className={s.search}>
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${captured.length} ${noun.many}`}
              aria-label={`Search ${noun.many}`}
            />
          </label>
          {groups.length > 1 && (
            <div role="group" aria-label="Filter" className={s.filters}>
              <button type="button" aria-pressed={group === null} onClick={() => setGroup(null)}>
                All <span>{captured.length}</span>
              </button>
              {groups.map((name) => (
                <button key={name} type="button" aria-pressed={group === name} onClick={() => setGroup(group === name ? null : name)}>
                  {name} <span>{captured.filter((item) => item.group === name).length}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {filtering && (
        <p role="status" className={s.count}>
          {found.length === 0 ? `No ${noun.many} match.` : `${found.length} ${found.length === 1 ? noun.one : noun.many}`}
          {found.length === 0 && (
            <button
              type="button"
              className={s.textButton}
              onClick={() => {
                setQuery("");
                setGroup(null);
              }}
            >
              Clear the search
            </button>
          )}
        </p>
      )}

      {recent.length > 0 && (
        <section>
          {!filtering && lead && <Sub className={s.sectionTitle}>More {noun.many}</Sub>}
          <ul className={s.grid}>{recent.map(card)}</ul>
        </section>
      )}

      {older.length > 0 && (
        <section>
          <Sub className={s.sectionTitle}>Earlier</Sub>
          <p className={s.sectionNote}>{olderNote}</p>
          <ul className={s.grid}>{older.map(card)}</ul>
        </section>
      )}

      {waiting.length > 0 && !filtering && (
        <details className={s.waiting}>
          <summary>
            Not captured yet <span>{waiting.length}</span>
          </summary>
          <ul>
            {waiting.map((item) => (
              <li key={item.id}>
                <span>{item.guide ? <a href={item.guide.href}>{item.title}</a> : item.title}</span>
                {item.summary && <small>{item.summary}</small>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {footer && items && items.length > 0 && <div className={s.footer}>{footer}</div>}

      {playing && (
        <Player
          key={`${playing.id}:${playing.film?.src}`}
          item={playing}
          list={films}
          dir={dir}
          language={language}
          startAt={startAt}
          watch={watched[watchId(playing.id)]}
          onWatch={(next) => save(watchId(playing.id), next)}
          onShow={(id) => start(id)}
          onClose={close}
        />
      )}
      {reading && <StepViewer key={reading.id} item={reading} list={guides} dir={dir} onShow={(id) => start(id)} onClose={close} />}
    </div>
  );
}

/* ---------- Pieces ---------- */

const resumeAt = (watch: Watch | undefined, seconds: number) =>
  watch && watch.at > 8 && watch.at < seconds - 8 ? watch.at : null;

const stepCount = (item: GalleryItem) => {
  const count = item.steps?.length || item.guide?.steps;
  return count ? `${count} ${count === 1 ? "step" : "steps"}` : null;
};

function Picture({ item, watch, large }: { item: GalleryItem; watch?: Watch; large?: boolean }) {
  const src = (large && item.pictureLarge) || item.picture;
  const [broken, setBroken] = useState<string | null>(null);
  const length = item.film ? clock(item.film.seconds) : stepCount(item) ?? (item.live && !item.guide ? "Live tour" : null);
  const part = item.film && watch ? Math.min(100, (watch.at / item.film.seconds) * 100) : 0;
  return (
    <span className={s.picture}>
      {src && broken !== src ? (
        // A plain img: an image optimiser cannot fetch a file that needs this browser's sign-in.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading={large ? "eager" : "lazy"} onError={() => setBroken(src)} />
      ) : (
        <span className={s.noPicture}>The picture did not load</span>
      )}
      {item.film && (
        <span className={s.playMark} aria-hidden="true">
          <Play />
        </span>
      )}
      {watch?.done && (
        <span className={s.watched}>
          <Check aria-hidden="true" /> Watched
        </span>
      )}
      {length && <span className={s.length}>{length}</span>}
      {part > 0 && !watch?.done && <span className={s.progress} style={{ "--part": `${part}%` } as CSSProperties} />}
    </span>
  );
}

function ItemCard({
  item,
  watch,
  onOpen,
  dir,
  heading: Heading,
}: {
  item: GalleryItem;
  watch?: Watch;
  onOpen: () => void;
  dir: string;
  heading: "h3" | "h4";
}) {
  const body = (
    <>
      <Picture item={item} watch={watch} />
      <span className={s.cardText} dir={dir}>
        {item.label && <span className={s.label}>{item.label}</span>}
        <span className={s.cardTitle}>{item.title}</span>
        {item.summary && <span className={s.cardSummary}>{item.summary}</span>}
        {(item.facts?.length || item.flag) && (
          <span className={s.facts}>
            {item.flag && <span className={s.flag}>{item.flag}</span>}
            {item.facts?.map((fact) => <span key={fact}>{fact}</span>)}
          </span>
        )}
      </span>
    </>
  );
  // The heading wraps the control so a screen reader can move from item to item.
  return (
    <Heading className={s.cardHeading}>
      {item.film || item.steps?.length ? (
        <button type="button" className={s.card} onClick={onOpen}>
          {body}
        </button>
      ) : (
        <a
          className={s.card}
          href={item.guide?.href ?? item.live?.href}
          {...(item.guide ? {} : { target: "_blank", rel: "noopener" })}
        >
          {body}
        </a>
      )}
    </Heading>
  );
}

function Lead({
  item,
  watch,
  onPlay,
  dir,
  Heading,
}: {
  item: GalleryItem;
  watch?: Watch;
  onPlay: (at?: number) => void;
  dir: string;
  Heading: "h2" | "h3";
}) {
  const frames = useFrames(item);
  const resume = item.film ? resumeAt(watch, item.film.seconds) : null;
  const chapters = item.chapters ?? [];
  const pictured = frames.some(Boolean);
  const href = item.live?.href ?? item.guide?.href;
  return (
    <section className={s.lead}>
      <div className={s.leadTop}>
        {item.film || item.steps?.length ? (
          <button
            type="button"
            className={s.leadPicture}
            onClick={() => onPlay()}
            aria-label={`${item.film ? "Play" : "Open"} ${item.title}`}
          >
            <Picture item={item} watch={watch} large />
          </button>
        ) : (
          <a className={s.leadPicture} href={href} aria-label={`Open ${item.title}`}>
            <Picture item={item} watch={watch} large />
          </a>
        )}
        <div className={s.leadText} dir={dir}>
          <p className={s.label}>{item.live ? `Interactive tour${item.label ? ` · ${item.label}` : ""}` : item.label}</p>
          <Heading className={s.leadTitle}>{item.title}</Heading>
          {/* The chapters are pictured below, so a summary that only lists them would repeat them. */}
          {item.summary && item.summary.replace(/،/g, ",") !== chapters.map((c) => c.title).join(", ") && (
            <p className={s.leadSummary}>{item.summary}</p>
          )}
          <div className={s.actions}>
            {item.live && (
              <a className={s.primary} href={item.live.href} target="_blank" rel="noopener">
                <MousePointerClick aria-hidden="true" /> Take the tour
              </a>
            )}
            {item.film && (
              <button type="button" className={item.live ? s.secondary : s.primary} onClick={() => onPlay()}>
                <Play aria-hidden="true" />
                {resume ? `Resume at ${clock(resume)}` : watch?.done ? "Watch again" : "Watch the film"}
              </button>
            )}
            {!item.film && Boolean(item.steps?.length) && (
              <button type="button" className={item.live ? s.secondary : s.primary} onClick={() => onPlay()}>
                Open the guide
              </button>
            )}
            {!item.live && !item.film && !item.steps?.length && item.guide && (
              <a className={s.primary} href={item.guide.href}>
                Open the guide <ArrowUpRight aria-hidden="true" />
              </a>
            )}
          </div>
          {(item.live?.note || item.facts?.length) && (
            <p className={s.leadNote}>
              <bdi>{item.live?.note ?? item.facts?.join(" · ")}</bdi>
            </p>
          )}
        </div>
      </div>
      {item.film && chapters.length > 1 && (
        <ol className={s.chapterStrip} aria-label="Chapters" dir={dir} data-pictured={pictured || undefined}>
          {chapters.map((chapter, index) => (
            <li key={index}>
              <button type="button" onClick={() => onPlay(chapter.at ?? 0)}>
                {pictured && (
                  <span className={s.chapterPicture}>
                    {frames[index] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={frames[index]} alt="" />
                    ) : (
                      <span className={s.shimmer} />
                    )}
                    <span className={s.length}>{clock(chapter.at ?? 0)}</span>
                  </span>
                )}
                <span className={s.chapterTitle}>
                  {!pictured && <span className={s.time}>{clock(chapter.at ?? 0)}</span>}
                  {chapter.title}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Skeleton() {
  return (
    <div role="status" aria-label="Loading" className={s.skeleton}>
      <div className={s.lead}>
        <div className={s.leadTop}>
          <span className={`${s.picture} ${s.shimmer}`} />
          <div className={s.leadText}>
            <span className={s.bar} style={{ width: "30%" }} />
            <span className={s.bar} style={{ width: "80%", height: 28 }} />
            <span className={s.bar} style={{ width: "95%" }} />
            <span className={s.bar} style={{ width: 160, height: 44 }} />
          </div>
        </div>
      </div>
      <div className={s.grid}>
        {[0, 1, 2].map((n) => (
          <div key={n} className={s.card}>
            <span className={`${s.picture} ${s.shimmer}`} />
            <span className={s.cardText}>
              <span className={s.bar} style={{ width: "70%" }} />
              <span className={s.bar} style={{ width: "90%" }} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function useDialog(dialog: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!node.open) node.showModal();
    const page = document.documentElement;
    const was = page.style.overflow;
    page.style.overflow = "hidden";
    return () => {
      page.style.overflow = was;
    };
  }, [dialog]);
}

/** Pictures of a guide or a fix, one step at a time. */
function StepViewer({
  item,
  list,
  dir,
  onShow,
  onClose,
}: {
  item: GalleryItem;
  list: GalleryItem[];
  dir: string;
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const side = useRef<HTMLOListElement>(null);
  const [at, setAt] = useState(0);
  const heading = useId();
  const steps = item.steps ?? [];
  const step = steps[at];
  const after = list[list.indexOf(item) + 1];
  useDialog(dialog);
  useEffect(() => {
    side.current?.querySelector('[data-now="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at]);
  const go = (next: number) => setAt(Math.min(steps.length - 1, Math.max(0, next)));

  return (
    <dialog
      ref={dialog}
      className={s.player}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      onKeyDown={(event) => {
        const forward = dir === "rtl" ? "ArrowLeft" : "ArrowRight";
        if (event.key === forward) go(at + 1);
        else if (event.key === "ArrowLeft" || event.key === "ArrowRight") go(at - 1);
      }}
    >
      <div className={s.playerBox}>
        <header className={s.playerHead}>
          <div dir={dir}>
            {item.label && <p className={s.label}>{item.label}</p>}
            <h2 id={heading}>{item.title}</h2>
          </div>
          <button type="button" className={s.icon} onClick={onClose} aria-label="Close">
            <X aria-hidden="true" />
          </button>
        </header>
        <div className={s.stepStage}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={step.picture} alt={step.text ?? step.title} />
          {step.tag && <span className={s.watched}>{step.tag}</span>}
        </div>
        <div className={s.controls}>
          <button type="button" className={s.secondary} disabled={at === 0} onClick={() => go(at - 1)}>
            Back
          </button>
          {at < steps.length - 1 ? (
            <button type="button" className={s.primary} onClick={() => go(at + 1)}>
              Next
            </button>
          ) : (
            after && (
              <button type="button" className={s.primary} onClick={() => onShow(after.id)}>
                <span className={s.ellipsis}>Next: {after.title}</span>
              </button>
            )
          )}
          <span className={s.stepCount} role="status">
            {at + 1} of {steps.length}
          </span>
        </div>
        <aside className={s.aside}>
          <ol ref={side} className={s.scroll}>
            {steps.map((one, index) => (
              <li key={index}>
                <button type="button" className={s.row} data-now={index === at} aria-current={index === at} onClick={() => go(index)}>
                  <span className={s.time}>{index + 1}</span>
                  <span>
                    {one.title}
                    {one.text && one.text !== one.title && <span className={s.stepText}>{one.text}</span>}
                  </span>
                </button>
              </li>
            ))}
            {item.links?.map((link) => (
              <li key={link.href}>
                <a className={s.row} href={link.href} target="_blank" rel="noopener">
                  <ArrowUpRight aria-hidden="true" />
                  <span>{link.label}</span>
                </a>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </dialog>
  );
}

function Player({
  item,
  list,
  dir,
  language,
  startAt,
  watch,
  onWatch,
  onShow,
  onClose,
}: {
  item: GalleryItem;
  list: GalleryItem[];
  dir: string;
  language?: string;
  startAt: number | null;
  watch?: Watch;
  onWatch: (next: Watch) => void;
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const saved = useRef(0);
  const handsOff = useRef(0);
  const [begin] = useState(() => startAt ?? resumeAt(watch, item.film?.seconds ?? 0) ?? 0);
  const [now, setNow] = useState(begin);
  const [failed, setFailed] = useState(false);
  const [ended, setEnded] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [copied, setCopied] = useState(false);
  const chapters = (item.chapters ?? []).filter((c) => c.at !== undefined);
  const [tab, setTab] = useState<"chapters" | "transcript">(chapters.length ? "chapters" : "transcript");
  const transcript = useTranscript(item.film?.captions);
  const heading = useId();

  const place = list.indexOf(item);
  const before = list[place - 1];
  const after = list[place + 1];
  const chapter = chapters.filter((c) => (c.at ?? 0) <= now + 0.05).length - 1;
  const cues = transcript?.cues ?? [];
  const line = cues.filter((cue) => cue.at <= now + 0.05).length - 1;

  useDialog(dialog);

  // Keep the line being spoken in view, unless the reader is scrolling.
  useEffect(() => {
    if (tab !== "transcript" || Date.now() - handsOff.current < 4000) return;
    const box = side.current;
    const row = box?.querySelector<HTMLElement>('[data-now="true"]');
    if (!box || !row) return;
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({
      top: top - box.clientHeight / 3,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [line, tab]);

  const jump = (at: number) => {
    const node = video.current;
    if (!node) return;
    setEnded(false);
    node.currentTime = at;
    setNow(at);
    void node.play().catch(() => {});
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the address bar holds the same link */
    }
  };

  return (
    <dialog
      ref={dialog}
      className={s.player}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className={s.playerBox}>
        <header className={s.playerHead}>
          <div dir={dir}>
            {item.label && <p className={s.label}>{item.label}</p>}
            <h2 id={heading}>{item.title}</h2>
          </div>
          <button type="button" className={s.icon} onClick={() => void copy()} aria-label="Copy a link to this film">
            {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
          </button>
          <button type="button" className={s.icon} onClick={onClose} aria-label="Close">
            <X aria-hidden="true" />
          </button>
          <span role="status" className={s.srOnly}>
            {copied ? "Link copied" : ""}
          </span>
        </header>

        <div className={s.stage}>
          <video
            ref={video}
            src={item.film?.src}
            poster={item.picture ?? undefined}
            controls
            playsInline
            preload="metadata"
            crossOrigin="anonymous"
            onLoadedMetadata={(event) => {
              const { videoWidth, videoHeight } = event.currentTarget;
              if (videoWidth && videoHeight) event.currentTarget.style.aspectRatio = `${videoWidth} / ${videoHeight}`;
              event.currentTarget.currentTime = begin;
              void event.currentTarget.play().catch(() => {});
            }}
            onPlay={() => setEnded(false)}
            onTimeUpdate={(event) => {
              const at = event.currentTarget.currentTime;
              setNow(at);
              if (Math.abs(at - saved.current) > 3) {
                saved.current = at;
                onWatch({ at });
              }
            }}
            onPause={(event) => onWatch({ at: event.currentTarget.currentTime })}
            onEnded={() => {
              onWatch({ at: 0, done: true });
              setEnded(true);
            }}
            onError={() => setFailed(true)}
          >
            {item.film?.captions && !/\.srt(\?|$)/.test(item.film.captions) && (
              <track kind="captions" src={item.film.captions} srcLang={language ?? "en"} label="Captions" default />
            )}
          </video>
          {failed && (
            <div role="alert" className={s.overlay}>
              <p>This film did not load.</p>
              <button
                type="button"
                className={s.primary}
                onClick={() => {
                  setFailed(false);
                  video.current?.load();
                }}
              >
                <RotateCcw aria-hidden="true" /> Try again
              </button>
            </div>
          )}
          {ended && !failed && (
            <div className={s.overlay}>
              {after && (
                <button type="button" className={s.primary} onClick={() => onShow(after.id)}>
                  <Play aria-hidden="true" /> Next: {after.title}
                </button>
              )}
              <button type="button" className={after ? s.onDark : s.primary} onClick={() => jump(0)}>
                <RotateCcw aria-hidden="true" /> Watch again
              </button>
            </div>
          )}
        </div>

        <div className={s.controls}>
          <div role="group" aria-label="Speed" className={s.choice}>
            {SPEEDS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={speed === value}
                onClick={() => {
                  setSpeed(value);
                  if (video.current) video.current.playbackRate = value;
                }}
              >
                {value}×
              </button>
            ))}
          </div>
          {item.live && (
            <a className={s.secondary} href={item.live.href} target="_blank" rel="noopener">
              <MousePointerClick aria-hidden="true" /> <span className={s.wide}>Try it yourself</span>
              <span className={s.narrow}>Try it</span>
            </a>
          )}
          {list.length > 1 && (
            <span className={s.steps}>
              <button
                type="button"
                className={s.icon}
                disabled={!before}
                onClick={() => before && onShow(before.id)}
                aria-label={before ? `Previous: ${before.title}` : "No previous film"}
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <button
                type="button"
                className={s.icon}
                disabled={!after}
                onClick={() => after && onShow(after.id)}
                aria-label={after ? `Next: ${after.title}` : "No next film"}
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </span>
          )}
        </div>

        <aside className={s.aside}>
          {chapters.length > 0 && item.film?.captions && (
            <div role="group" aria-label="Show" className={s.tabs}>
              <button type="button" aria-pressed={tab === "chapters"} onClick={() => setTab("chapters")}>
                Chapters
              </button>
              <button type="button" aria-pressed={tab === "transcript"} onClick={() => setTab("transcript")}>
                Transcript
              </button>
            </div>
          )}
          <div
            ref={side}
            className={s.scroll}
            dir={dir}
            lang={language}
            onWheel={() => (handsOff.current = Date.now())}
            onTouchMove={() => (handsOff.current = Date.now())}
          >
            {tab === "chapters" &&
              chapters.map((c, index) => (
                <button
                  key={index}
                  type="button"
                  className={s.row}
                  data-now={index === chapter}
                  aria-current={index === chapter ? "true" : undefined}
                  onClick={() => jump(c.at ?? 0)}
                >
                  <span className={s.time}>{clock(c.at ?? 0)}</span>
                  <span>{c.title}</span>
                </button>
              ))}
            {tab === "transcript" &&
              cues.map((cue, index) => (
                <button
                  key={index}
                  type="button"
                  className={s.row}
                  data-now={index === line}
                  aria-current={index === line ? "true" : undefined}
                  onClick={() => jump(cue.at)}
                >
                  <span className={s.time}>{clock(cue.at)}</span>
                  <span>{cue.text}</span>
                </button>
              ))}
            {tab === "transcript" && cues.length === 0 && (
              <p className={s.sideNote}>
                {!item.film?.captions || transcript
                  ? "This film has no transcript."
                  : "Loading the transcript"}
              </p>
            )}
          </div>
        </aside>
      </div>
    </dialog>
  );
}
