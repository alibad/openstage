"use client";

/**
 * The gallery, filled from the films and live tours Hangar publishes to the private
 * walkthrough store. Copied from the admin-console skill (assets/gallery).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WalkthroughGallery, type GalleryItem } from "./walkthrough-gallery";

type Lang = "en" | "ar";
type Words = Record<Lang, string>;

export interface HangarTour {
  tour: number;
  role: Words;
  title: Words;
  chapters: Words[];
  poster: string | null;
  films: Partial<Record<Lang, { src: string; captions: string; seconds: number; starts: number[] }>>;
}
export interface HangarWalkthroughsData {
  publishedAt: string;
  motion: boolean;
  start: string | null;
  tours: HangarTour[];
}

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "ar", label: "العربية" },
];

export function toItems(
  data: HangarWalkthroughsData,
  lang: Lang,
  liveHref: ((start: string, tour: number, lang: Lang) => string) | null,
  liveNote?: string,
): GalleryItem[] {
  return data.tours.map((tour) => {
    const film = tour.films[lang];
    const names = tour.chapters.map((chapter) => chapter[lang]);
    return {
      id: `tour-${tour.tour}`,
      title: tour.title[lang],
      label: tour.role[lang],
      summary: names.length > 1 ? names.join(lang === "ar" ? "، " : ", ") : undefined,
      picture: film || (data.start && liveHref) ? tour.poster : null,
      film: film && { src: film.src, captions: film.captions, seconds: film.seconds },
      chapters: names.map((title, index) => ({ title, at: film?.starts[index] })),
      live: data.start && liveHref ? { href: liveHref(data.start, tour.tour, lang), note: liveNote } : undefined,
    };
  });
}

export function HangarWalkthroughs({
  load,
  liveHref,
  liveNote = "Opens the app in a new tab. Click anything to take over.",
  every,
  waiting,
  appName,
  storageKey,
  title = "Walkthroughs",
  headingLevel,
  className,
}: {
  /** Reads the published tours, or null when none are published. Throws a sentence the owner can act on. */
  load: () => Promise<HangarWalkthroughsData | null>;
  liveHref: ((start: string, tour: number, lang: Lang) => string) | null;
  liveNote?: string;
  /** Repeats `load` so access to the files outlasts a sign-in token. Returns its own stop. */
  every: (again: () => void) => () => void;
  /** Parts of the app nobody has captured yet, listed quietly at the end. */
  waiting?: { id: string; title: string; summary?: string; guide?: { href: string } }[];
  appName: string;
  storageKey: string;
  title?: string;
  headingLevel?: 1 | 2;
  className?: string;
}) {
  const [data, setData] = useState<HangarWalkthroughsData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  const calls = useRef({ load, every });
  useEffect(() => {
    calls.current = { load, every };
  });

  const read = useCallback(async () => {
    try {
      const next = await calls.current.load();
      setError(null);
      // Keep the same object while nothing new was published, so a film that is
      // playing is not interrupted by the renewal.
      setData((now) => (now && now.publishedAt === next?.publishedAt ? now : next));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Check the connection, then try again.");
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(() => void read(), 0);
    const stop = calls.current.every(() => void read());
    return () => {
      clearTimeout(first);
      stop();
    };
  }, [read]);

  const items = useMemo(
    () =>
      data === undefined
        ? undefined
        : [
            ...(data ? toItems(data, lang, liveHref, liveNote) : []),
            ...(waiting ?? []).map((item) => ({ ...item, picture: null })),
          ],
    [data, lang, liveHref, liveNote, waiting],
  );
  return (
    <WalkthroughGallery
      className={className}
      storageKey={storageKey}
      title={title}
      headingLevel={headingLevel}
      intro={
        data?.start && liveHref
          ? `Watch ${appName} in a short film, or take the tour inside the real app.`
          : `Watch ${appName} in a short film.`
      }
      items={items}
      // A renewal that fails must not cover films that are already on the page.
      error={data ? null : error}
      onRetry={() => void read()}
      noun={{ one: "film", many: "films" }}
      languages={LANGUAGES}
      language={lang}
      onLanguage={(value) => setLang(value as Lang)}
      empty="Films appear here once they are published from Hangar."
      footer={data && `Published ${new Date(data.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`}
    />
  );
}
