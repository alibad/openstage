"use client";

import { ChevronDown, Presentation } from "lucide-react";
import { useDetails } from "@/components/admin-kit/admin-kit";
import { DeckRows } from "@/components/admin/deck-details";
import { presentations } from "@/content/registry";

interface PresentationSelectorProps {
  value: string | null;
  onChange: (slug: string) => void;
}

/** The chosen presentation; clicking it lists all of them. */
export function PresentationSelector({ value, onChange }: PresentationSelectorProps) {
  const { open, leave } = useDetails();
  const selected = presentations.find((p) => p.slug === value);

  return (
    <button
      type="button"
      onClick={() => open({
        kicker: "Studio",
        title: "Choose a presentation",
        body: <DeckRows decks={presentations} onPick={(deck) => leave(() => onChange(deck.slug))} />,
      })}
      className="flex w-full items-center gap-3 rounded-xl border border-border bg-bg-light-surface px-4 py-2.5 text-left text-sm hover:border-accent transition-colors"
    >
      <Presentation className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        {selected ? <><b className="font-medium">{selected.title}</b> <span className="text-muted">/{selected.slug}</span></> : <span className="text-muted">Choose a presentation</span>}
      </span>
      <ChevronDown className="h-4 w-4 shrink-0 text-muted" aria-hidden />
    </button>
  );
}
