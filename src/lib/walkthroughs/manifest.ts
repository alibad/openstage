/**
 * The app's own guided tours: a narrated film of each, and a live version that
 * drives Openstage itself. Hangar records them and publishes them to a private
 * store with `publish.cjs`, which writes the manifest read here. Recording a
 * tour again needs no change or deploy in this repo.
 */

export type Lang = "en" | "ar";
type Words = Record<Lang, string>;

interface StoredFilm {
  file: string;
  captions: string;
  seconds: number;
  /** Where each chapter begins, in seconds. */
  starts: number[];
}

export interface StoredManifest {
  id: string;
  /** True when the film records real movement, false when it cuts between screens. */
  motion: boolean;
  /** The page a live tour starts on, or null when there is only a film. */
  inApp: string | null;
  publishedAt: string;
  tours: {
    tour: number;
    role: Words;
    title: Words;
    chapters: Words[];
    poster: string | null;
    films: Partial<Record<Lang, StoredFilm>>;
  }[];
  files: Record<string, string>;
}

export interface Tour {
  tour: number;
  role: Words;
  title: Words;
  chapters: Words[];
  poster: string | null;
  films: Partial<Record<Lang, { src: string; captions: string; seconds: number; starts: number[] }>>;
}

export interface Walkthroughs {
  publishedAt: string;
  motion: boolean;
  start: string | null;
  tours: Tour[];
}

/** This app's folder in the store, and its name in the guide. */
export const TOUR_ID = "openstage";

/** Lists the tours for a signed-in admin. */
export const API = "/api/admin/walkthroughs";

/** Every file is read through this address, which checks for an admin first. */
export const FILES = `${API}/files/${TOUR_ID}`;

/** The live tour's player. Only an admin can load it, so only an admin can start a tour. */
export const PLAYER = `${FILES}/tour.js`;

export function toWalkthroughs(manifest: StoredManifest): Walkthroughs {
  // The content hash in the address lets a browser keep a film for as long as
  // it is the current one, and fetch the new one the moment it is published.
  const address = (name: string) => {
    const hash = manifest.files[name];
    return `${FILES}/${name}${hash ? `?v=${hash}` : ""}`;
  };
  return {
    publishedAt: manifest.publishedAt,
    motion: manifest.motion,
    start: manifest.inApp,
    tours: manifest.tours.map(({ tour, role, title, chapters, poster, films }) => ({
      tour,
      role,
      title,
      chapters,
      poster: poster && address(poster),
      films: Object.fromEntries(
        Object.entries(films).map(([lang, film]) => [
          lang,
          { ...film, src: address(film.file), captions: address(film.captions) },
        ]),
      ),
    })),
  };
}

/** The address that opens Openstage with a live tour playing. */
export function liveHref(start: string, tour: number, lang: Lang): string {
  return `${start}?${new URLSearchParams({ walkthrough: TOUR_ID, tour: String(tour), lang, play: "live" })}`;
}

/**
 * The stored file a request may read, or null. Only this app's folder is
 * reachable: the store is shared with the other products' films.
 */
export function storedPath(segments: string[]): string | null {
  const [folder, ...rest] = segments;
  if (folder !== TOUR_ID || rest.length !== 1) return null;
  return /^[\w-][\w.-]*$/.test(rest[0]) ? `${folder}/${rest[0]}` : null;
}
