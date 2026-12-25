import { Clapperboard } from "lucide-react";
import { DeckShell } from "@/components/admin/deck-shell";

export const metadata = {
  title: "Admin — Openstage",
};

const GROUPS = [
  { label: "Library", items: [
    { key: "/admin/walkthroughs", label: "Walkthroughs", icon: <Clapperboard />, hint: "Films and live tours of Openstage", keywords: "tours guides features issues" },
  ] },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <DeckShell name="Openstage" groups={GROUPS}>{children}</DeckShell>;
}
