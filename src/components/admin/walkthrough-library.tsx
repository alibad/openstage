"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Clapperboard, Loader2, MousePointerClick } from "lucide-react";
import { API, liveHref, type Lang, type Tour, type Walkthroughs } from "@/lib/walkthroughs/manifest";

type Mode = "film" | "live";

/** Ask again now and then, so a new recording appears without a reload. */
const RENEW_MS = 4 * 60 * 1000;

const LANGS: { value: Lang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "ar", label: "العربية" },
];

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** The films and live tours Hangar publishes. */
export function WalkthroughLibrary() {
  const [data, setData] = useState<Walkthroughs | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  const [mode, setMode] = useState<Mode>("film");
  const [picked, setPicked] = useState(0);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(API);
        const body = (await res.json().catch(() => ({}))) as {
          walkthroughs?: Walkthroughs | null;
          error?: string;
        };
        if (res.status === 401)
          throw new Error("Your sign-in has expired. Reload the page to sign in again.");
        if (!res.ok) throw new Error(body.error ?? `The walkthroughs could not be loaded (${res.status}).`);
        const next = body.walkthroughs ?? null;
        setError(null);
        // Keep the same object while nothing new was published, so a film that
        // is playing is not interrupted by the renewal.
        setData((now) => (now && now.publishedAt === next?.publishedAt ? now : next));
      } catch (e) {
        setError((e as Error).message);
      }
    };
    void load();
    const timer = setInterval(load, RENEW_MS);
    return () => clearInterval(timer);
  }, []);

  const tour = data?.tours.find((entry) => entry.tour === picked) ?? data?.tours[0];
  const showing: Mode = data?.start ? mode : "film";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted">
          {data && !data.start
            ? "Watch a short film of Openstage. Hangar plays the live tour, with sample data, on the recording computer."
            : "Watch a short film of Openstage, or play the live tour: it opens the app in a new tab, and you can take over at any point."}
        </p>
        <Choice label="Language" value={lang} onChange={setLang} options={LANGS} />
      </div>

      {error && <Message tone="error">{error}</Message>}
      {data === undefined && !error && (
        <div role="status" className="flex items-center gap-2 py-10 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Finding the walkthroughs
        </div>
      )}
      {data === null && (
        <Message>
          No walkthrough has been published yet. Films appear here once they are published from Hangar.
        </Message>
      )}

      {data && tour && (
        <>
          <ul
            className={`grid gap-3 ${data.tours.length % 3 === 1 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}
            aria-label="Tours"
          >
            {data.tours.map((entry) => (
              <li key={entry.tour}>
                <TourCard
                  tour={entry}
                  lang={lang}
                  active={entry.tour === tour.tour}
                  onPick={() => setPicked(entry.tour)}
                />
              </li>
            ))}
          </ul>

          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-foreground" lang={lang} dir="auto">
                {tour.title[lang]}
              </h2>
              {data.start && (
                <Choice
                  label="Film or live tour"
                  value={showing}
                  onChange={setMode}
                  options={[
                    {
                      value: "film",
                      label: "Film",
                      icon: <Clapperboard className="h-4 w-4" aria-hidden="true" />,
                    },
                    {
                      value: "live",
                      label: "Live tour",
                      icon: <MousePointerClick className="h-4 w-4" aria-hidden="true" />,
                    },
                  ]}
                />
              )}
            </div>
            {showing === "live" && data.start ? (
              <LiveTour start={data.start} tour={tour} lang={lang} />
            ) : (
              <FilmPlayer key={`${tour.tour}-${lang}`} tour={tour} lang={lang} />
            )}
          </section>

          <p className="text-xs text-muted">
            Published {new Date(data.publishedAt).toLocaleString()} ·{" "}
            {data.motion ? "recorded in the running app" : "cut from app screens"}
          </p>
        </>
      )}
    </div>
  );
}

function Message({ tone = "info", children }: { tone?: "info" | "error"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-lg border p-4 text-sm ${tone === "error" ? "border-error text-foreground" : "border-border bg-surface text-muted"}`}
    >
      {children}
    </p>
  );
}

/** A short, fixed choice. Every option stays visible, so there is no menu to open. */
function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg p-1 border border-border bg-surface"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm transition-colors ${FOCUS} ${
            option.value === value
              ? "bg-accent-light font-semibold text-foreground"
              : "text-muted hover:text-foreground"
          }`}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

function TourCard({
  tour,
  lang,
  active,
  onPick,
}: {
  tour: Tour;
  lang: Lang;
  active: boolean;
  onPick: () => void;
}) {
  const film = tour.films[lang];
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onPick}
      className={`flex h-full w-full items-center gap-3 p-3 text-start transition-colors sm:flex-col sm:items-stretch rounded-2xl border border-border bg-surface ${FOCUS} ${
        active ? "border-accent ring-1 ring-accent" : "hover:border-accent"
      }`}
    >
      {tour.poster && (
        // A plain img: the optimiser cannot fetch a file that needs this browser's cookie.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={tour.poster}
          alt=""
          className="aspect-[1360/820] w-28 shrink-0 rounded-lg object-cover object-top bg-accent-light sm:w-full"
        />
      )}
      <span className="min-w-0 sm:px-1 sm:pb-1">
        <span className="flex items-center gap-2 text-xs text-muted" lang={lang}>
          <span className="truncate">{tour.role[lang]}</span>
          {film && <span className="tabular-nums">{clock(film.seconds)}</span>}
        </span>
        <span className="mt-0.5 block text-sm font-medium text-foreground" lang={lang} dir="auto">
          {tour.title[lang]}
        </span>
      </span>
    </button>
  );
}

function FilmPlayer({ tour, lang }: { tour: Tour; lang: Lang }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [chapter, setChapter] = useState(0);
  const film = tour.films[lang];
  if (!film) return <Message>This film has not been recorded in this language yet.</Message>;

  const jump = (index: number) => {
    const node = video.current;
    if (!node) return;
    node.currentTime = film.starts[index] ?? 0;
    void node.play().catch(() => {});
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div>
        <video
          ref={video}
          src={film.src}
          poster={tour.poster ?? undefined}
          controls
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          onTimeUpdate={(event) => {
            const now = event.currentTarget.currentTime + 0.05;
            setChapter(Math.max(0, film.starts.filter((start) => start <= now).length - 1));
          }}
          className="aspect-[1360/820] w-full rounded-lg bg-black"
        >
          <track
            kind="captions"
            src={film.captions}
            srcLang={lang}
            label={LANGS.find((entry) => entry.value === lang)?.label}
            default
          />
        </video>
        {failed && (
          <div className="mt-3">
            <Message tone="error">
              The film could not be played. Reload the page to sign in again, then press play.
            </Message>
          </div>
        )}
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-foreground">Chapters</h3>
        <ol className="space-y-1">
          {tour.chapters.map((name, index) => (
            <li key={index}>
              <button
                type="button"
                onClick={() => jump(index)}
                aria-current={chapter === index ? "true" : undefined}
                className={`flex w-full items-baseline gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors ${FOCUS} ${
                  chapter === index
                    ? "bg-accent-light font-semibold text-foreground"
                    : "text-foreground hover:bg-accent-light"
                }`}
              >
                <span className="text-xs tabular-nums text-muted">{clock(film.starts[index] ?? 0)}</span>
                <span lang={lang} dir="auto">
                  {name[lang]}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function LiveTour({ start, tour, lang }: { start: string; tour: Tour; lang: Lang }) {
  return (
    <div className="grid items-center gap-5 md:grid-cols-[minmax(0,1fr)_18rem]">
      {tour.poster && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={tour.poster}
          alt=""
          className="aspect-[1360/820] w-full rounded-lg object-cover object-top bg-accent-light"
        />
      )}
      <div className="space-y-4">
        <a
          href={liveHref(start, tour.tour, lang)}
          target="_blank"
          rel="noopener"
          className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-5 text-sm font-semibold transition-colors bg-foreground text-background hover:opacity-90 ${FOCUS}`}
        >
          Start the live tour <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </a>
        <p className="text-sm text-muted">
          Opens Openstage in a new tab with the guide playing. Click anything to take over. The tour opens a
          sample deck; it saves nothing.
        </p>
        <ol className="list-decimal space-y-1 ps-5 text-sm text-foreground">
          {tour.chapters.map((name, index) => (
            <li key={index} lang={lang} dir="auto">
              {name[lang]}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
