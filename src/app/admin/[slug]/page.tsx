"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getPresentationBySlug } from "@/content/registry";
import { AlertCircle, ArrowLeft, CheckCircle2, ExternalLink, Loader2, Send } from "lucide-react";
import { DeckBody, RequestRows, useDeckDetails } from "@/components/admin/deck-details";

export default function PresentationDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const meta = getPresentationBySlug(slug);
  const [updateBrief, setUpdateBrief] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    issueUrl?: string;
    error?: string;
  } | null>(null);
  const { requests, loading, problem, reload } = useDeckDetails();

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!meta || !updateBrief.trim()) return;

    setSubmitting(true);
    setResult(null);

    try {
      const res = await fetch("/api/presentations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: meta.slug,
          title: meta.title,
          brief: updateBrief,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setResult({ success: true, issueUrl: data.issueUrl });
        setUpdateBrief("");
        reload();
      } else {
        setResult({ success: false, error: data.error });
      }
    } catch {
      setResult({ success: false, error: "Network error" });
    } finally {
      setSubmitting(false);
    }
  }

  if (!meta) {
    return (
      <div className="py-12 text-center">
        <p className="text-muted">Presentation not found.</p>
        <Link
          href="/admin"
          className="text-accent hover:underline text-sm mt-2 inline-block"
        >
          Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <Link
        href="/admin"
        className="flex items-center gap-1.5 text-sm text-muted hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Dashboard
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{meta.title}</h1>
          {meta.subtitle && <p className="text-muted mt-1">{meta.subtitle}</p>}
        </div>
        <Link
          href={`/${meta.slug}`}
          target="_blank"
          className="flex items-center gap-1.5 px-3 py-2 text-sm border border-border bg-surface hover:border-accent rounded-lg transition-all shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Open the presentation
        </Link>
      </div>

      <div className="deck-panel deck-facts mb-6">
        <p className="deck-note mb-5">{meta.description}</p>
        <DeckBody deck={meta} page />
      </div>

      {/* Request Update */}
      <div className="deck-panel mb-6">
        <h2 className="mb-1">Ask for a change</h2>
        <p className="text-xs text-muted mb-4">
          Describe what you want to change. Claude Code will update the
          presentation and redeploy.
        </p>

        <form onSubmit={handleUpdate} className="space-y-4">
          <textarea
            value={updateBrief}
            onChange={(e) => setUpdateBrief(e.target.value)}
            placeholder='e.g. "Move the ROI section above the technical architecture section. Update the TAM number to $4.2B. Add a competitive comparison slide showing us vs. McKinsey approach."'
            rows={4}
            className="w-full px-4 py-3 rounded-xl border border-border bg-bg-light text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-all resize-y text-sm"
          />

          {result?.success && (
            <div className="flex items-center gap-2 p-3 rounded-lg border border-success/30 bg-success/5 text-sm text-success">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Update request submitted.{" "}
              {result.issueUrl && (
                <a
                  href={result.issueUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  View issue
                </a>
              )}
            </div>
          )}

          {result?.error && (
            <div className="flex items-center gap-2 p-3 rounded-lg border border-error/30 bg-error/5 text-sm text-error">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {result.error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !updateBrief.trim()}
              className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-accent hover:bg-accent/90 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Send request
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      <div className="deck-panel">
        <h2>Requests</h2>
        {loading ? (
          <p className="deck-note mt-2">Loading</p>
        ) : problem ? (
          <p className="deck-note mt-2">Not available: GitHub could not be read.</p>
        ) : (
          <RequestRows
            requests={requests.filter((r) => r.slug === meta.slug)}
            empty="Nobody has asked for a change to this presentation yet."
          />
        )}
      </div>
    </div>
  );
}
