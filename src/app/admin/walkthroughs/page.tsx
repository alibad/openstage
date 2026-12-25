import { Suspense } from "react";
import { WalkthroughLibrary } from "@/components/admin/walkthrough-library";
import { CatalogDashboard } from "./catalog";
import { firstScreenshot, getAllIssues, getCatalog, getFixes, getRunVerdict } from "./_data";

// fs reads at request time — the JSON is written by a separate process and
// must never be baked in at build.
export const dynamic = "force-dynamic";

export default function WalkthroughsPage() {
  const catalog = getCatalog();
  const fixes = getFixes();
  const issues = getAllIssues();
  const features = catalog?.features ?? [];
  const thumbs = Object.fromEntries(features.map((f) => [f.featureId, firstScreenshot(f.featureId)]));
  // The catalog earns its place once something in it was captured. Until then its
  // features are a quiet list under the films.
  const captured = fixes.length > 0 || issues.length > 0 || Object.values(thumbs).some(Boolean);

  return (
    <div className="space-y-12">
      <WalkthroughLibrary
        waiting={captured ? undefined : features.map((f) => ({ id: f.featureId, title: f.featureName, guide: { href: `/admin/walkthroughs/${f.featureId}` } }))}
      />
      {captured && (
        <Suspense fallback={<div className="py-16 text-muted">Loading the feature guides…</div>}>
          <CatalogDashboard catalog={catalog} fixes={fixes} issues={issues} run={getRunVerdict()} thumbs={thumbs} />
        </Suspense>
      )}
    </div>
  );
}
