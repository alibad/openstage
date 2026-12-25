"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ExternalLink, LayoutDashboard, MessageSquareText, Palette, Plus, Presentation, Sparkles, SquarePen } from "lucide-react";
import { AdminMenu, DetailProvider, useDetails, type Found, type MenuGroup } from "@/components/admin-kit/admin-kit";
import { presentations } from "@/content/registry";
import { DeckDataProvider, isOpenRequest, useDeckDetails } from "./deck-details";
import "./deck-admin.css";

interface ShellProps {
  children: ReactNode;
  /** The product's name, at the top of the menu. */
  name: string;
  /** More pages this site has, after the ones every deck site shares. */
  groups?: MenuGroup[];
  /** Pages that bring their own header and margins. */
  bare?: string[];
}

/** The menu, search and details panel around every admin page. */
export function DeckShell({ children, bare = [], ...menu }: ShellProps) {
  const pathname = usePathname();
  return (
    <DeckDataProvider>
      <DetailProvider>
        <div className="min-h-screen bg-bg-light text-foreground">
          <DeckMenu {...menu} />
          <main className="adm-main deck-admin">
            <div className={bare.includes(pathname) ? undefined : "deck-admin-page"}>{children}</div>
          </main>
        </div>
      </DetailProvider>
    </DeckDataProvider>
  );
}

function DeckMenu({ name, groups = [] }: Omit<ShellProps, "children" | "bare">) {
  const pathname = usePathname();
  const router = useRouter();
  const { leave } = useDetails();
  const { requests, feedback, deck, request, feedbackItem } = useDeckDetails();
  const waiting = requests.filter(isOpenRequest).length;

  const all: MenuGroup[] = [
    { items: [
      { key: "/admin", label: "Dashboard", icon: <LayoutDashboard />, hint: "Every presentation, request and note", keywords: "home decks requests feedback", count: waiting, alert: true },
      { key: "/admin/new", label: "New presentation", icon: <Plus />, hint: "Ask for one from a brief", keywords: "create request" },
      { key: "/admin/studio", label: "Studio", icon: <Sparkles />, hint: "Make or change one by chatting", keywords: "chat edit ai" },
    ] },
    ...groups,
    { label: "Site", items: [
      { key: "/settings", label: "Brand", icon: <Palette />, hint: "Colours, fonts and logo", keywords: "settings theme look", href: "/settings" },
      { key: "site", label: `Open ${name}`, icon: <ExternalLink />, hint: "The site as visitors see it", href: "/", external: true },
    ] },
  ];
  const keys = all.flatMap((g) => g.items).filter((i) => !i.href).map((i) => i.key);
  const active = keys.filter((key) => pathname === key || pathname.startsWith(`${key}/`)).sort((a, b) => b.length - a.length)[0] ?? "/admin";

  const find = (query: string): Found[] => {
    const words = query.toLowerCase().split(/\s+/);
    const has = (...text: (string | undefined)[]) => { const all = text.join(" ").toLowerCase(); return words.every((w) => all.includes(w)); };
    return [
      ...presentations.filter((p) => has(p.title, p.subtitle, p.slug, p.customer)).map((p) => ({ key: `deck-${p.slug}`, label: p.title, hint: `Presentation, /${p.slug}`, icon: <Presentation />, run: () => deck(p) })),
      ...requests.filter((r) => has(r.title, r.slug)).map((r) => ({ key: `request-${r.issueNumber}`, label: r.title, hint: `Request #${r.issueNumber}`, icon: <SquarePen />, run: () => request(r) })),
      ...feedback.filter((f) => has(f.content, f.pageUrl)).map((f) => ({ key: `feedback-${f.id}`, label: f.content, hint: `Feedback on ${f.pageUrl}`, icon: <MessageSquareText />, run: () => feedbackItem(f) })),
    ];
  };

  return <AdminMenu
    areas={[{ key: "admin", label: "Admin", icon: <LayoutDashboard />, groups: all }]}
    active={active}
    onSelect={(key) => leave(() => router.push(key))}
    phone={["/admin", "/admin/new", "/admin/studio"]}
    find={find}
    storageKey="deck-admin-menu-folded"
    brand={<><span className="deck-mark brand-gradient-bg" aria-hidden="true">{name[0]}</span><span>{name}</span></>}
  />;
}
