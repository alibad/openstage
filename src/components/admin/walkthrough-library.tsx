"use client";

import { HangarWalkthroughs, type HangarWalkthroughsData } from "@/components/admin/gallery/hangar-walkthroughs";
import theme from "@/components/admin/gallery/theme.module.css";
import { API, liveHref } from "@/lib/walkthroughs/manifest";

/** Ask again now and then, so a new recording appears without a reload. */
const RENEW_MS = 4 * 60 * 1000;

async function load(): Promise<HangarWalkthroughsData | null> {
  const res = await fetch(API);
  const body = (await res.json().catch(() => ({}))) as {
    walkthroughs?: HangarWalkthroughsData | null;
    error?: string;
  };
  if (res.status === 401) throw new Error("Your sign-in has expired. Reload the page to sign in again.");
  if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}.`);
  return body.walkthroughs ?? null;
}

function every(again: () => void) {
  const timer = setInterval(again, RENEW_MS);
  return () => clearInterval(timer);
}

/** The films and live tours Hangar publishes. */
export function WalkthroughLibrary({ waiting }: { waiting?: { id: string; title: string; summary?: string; guide?: { href: string } }[] }) {
  return (
    <HangarWalkthroughs
      className={theme.theme}
      load={load}
      every={every}
      waiting={waiting}
      liveHref={liveHref}
      liveNote="Opens Openstage in a new tab on a sample deck. Click anything to take over; it saves nothing."
      appName="Openstage"
      storageKey="openstage"
    />
  );
}
