import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/admin-session";
import { NARRATION_MODEL, NARRATION_PROTOCOL, synthesizeNarration } from "@/lib/realtime-narration.cjs";

export const runtime = "nodejs";
export const maxDuration = 60;

const EDGE_VOICE_MAP: Record<string, string> = {
  nova: "en-US-JennyNeural",
  alloy: "en-US-AriaNeural",
  echo: "en-US-GuyNeural",
  fable: "en-US-SaraNeural",
  onyx: "en-US-DavisNeural",
  shimmer: "en-US-AmberNeural",
};

async function generateWithEdgeTTS(text: string, voice: string): Promise<Buffer> {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
  const tts = new MsEdgeTTS();
  const edgeVoice = EDGE_VOICE_MAP[voice] || "en-US-JennyNeural";
  await tts.setMetadata(edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);

  const { audioStream } = tts.toStream(text);
  const chunks: Buffer[] = [];
  for await (const chunk of audioStream) {
    chunks.push(chunk);
  }
  tts.close();
  return Buffer.concat(chunks);
}

function streamNarration(text: string, voice: string, signal: AbortSignal) {
  const abort = new AbortController();
  const combined = AbortSignal.any([signal, abort.signal]);
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      void synthesizeNarration({
        apiKey: process.env.OPENAI_API_KEY!, text, voice, signal: combined, encodeMp3: false,
        onAudio: (chunk) => { if (!cancelled) controller.enqueue(new Uint8Array(chunk)); },
      }).then(() => { if (!cancelled) controller.close(); }).catch((error) => { if (!cancelled) controller.error(error); });
    },
    cancel() { cancelled = true; abort.abort(); },
  });
  return new Response(body, { headers: {
    "Content-Type": "audio/pcm; rate=24000; channels=1",
    "Cache-Control": "private, no-store",
    "X-Narration-Model": NARRATION_MODEL,
    "X-Narration-Protocol": NARRATION_PROTOCOL,
    "X-Content-Type-Options": "nosniff",
  } });
}

export async function POST(req: NextRequest) {
  const { text, voice = "nova", provider = "openai", stream } = await req.json();

  if (!text || typeof text !== "string" || !text.trim() || (voice !== undefined && typeof voice !== "string")) {
    return NextResponse.json({ error: "text is required" }, { status: 400 });
  }

  if (text.length > 12000) {
    return NextResponse.json({ error: "text must be 12000 characters or fewer" }, { status: 413 });
  }

  try {
    let audioBuffer: Buffer;

    // Narration stays open to everyone, but only a signed-in admin uses the paid
    // voice. Public visitors hear the free one.
    if (provider === "openai" && process.env.OPENAI_API_KEY && (await isAdminRequest(req))) {
      if (stream === true) return streamNarration(text, voice, req.signal);
      const result = await synthesizeNarration({ apiKey: process.env.OPENAI_API_KEY!, text, voice, signal: req.signal, encodeMp3: false });
      audioBuffer = result.wav;
    } else {
      audioBuffer = await generateWithEdgeTTS(text, voice);
    }

    const base64 = audioBuffer.toString("base64");
    return NextResponse.json({
      audio: `data:${audioBuffer.subarray(0, 4).toString() === "RIFF" ? "audio/wav" : "audio/mp3"};base64,${base64}`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("TTS generation failed");
    return NextResponse.json(
      { error: `TTS failed: ${message}` },
      { status: 500 },
    );
  }
}
