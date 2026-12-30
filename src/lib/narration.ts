"use client";

type NarrationRequest = { text: string; voice?: string; locale?: string; provider?: string };
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const cacheKey = (request: NarrationRequest) => JSON.stringify(["realtime-2.1-mini-literal-script-v2", request.text, request.voice ?? "nova", request.locale ?? "en", request.provider ?? "openai"]);
function remember(key: string, url: string) {
  if (cache.has(key)) return;
  cache.set(key, url);
  while (cache.size > 24) {
    const oldest = cache.keys().next().value!;
    const oldUrl = cache.get(oldest)!;
    if (oldUrl.startsWith("blob:")) URL.revokeObjectURL(oldUrl);
    cache.delete(oldest);
  }
}

export async function prefetchNarration(request: NarrationRequest): Promise<string> {
  const key = cacheKey(request);
  if (cache.has(key)) return cache.get(key)!;
  if (pending.has(key)) return pending.get(key)!;
  const task = fetch("/api/tts", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
  }).then(async (response) => {
    if (!response.ok) throw new Error("Narration request failed");
    const { audio } = await response.json();
    if (typeof audio !== "string") throw new Error("Missing narration audio");
    remember(key, audio);
    return audio;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

export interface NarrationAudio {
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  currentTime: number;
  readonly duration: number;
  readonly ended: boolean;
  onended: (() => void) | null;
  onerror: (() => void) | null;
}

function wav(chunks: Uint8Array[], length: number): Blob {
  const data = new ArrayBuffer(44 + length);
  const view = new DataView(data);
  const bytes = new Uint8Array(data);
  function tag(offset: number, value: string) { for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i); }
  tag(0, "RIFF"); view.setUint32(4, 36 + length, true); tag(8, "WAVE"); tag(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true); view.setUint32(28, 48000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, "data"); view.setUint32(40, length, true);
  let offset = 44; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return new Blob([data], { type: "audio/wav" });
}

export function createNarration(request: NarrationRequest): NarrationAudio {
  const key = cacheKey(request);
  const controller = new AbortController();
  let element: HTMLAudioElement | null = null;
  let context: AudioContext | null = null;
  let stopped = false;
  let finished = false;
  let streaming = false;
  let completed = false;
  let contextClosed = false;
  let scheduled = 0;
  let start = 0;
  let seconds = 0;
  let sources = 0;
  let task: Promise<void> | null = null;
  const closeContext = () => {
    if (!context || contextClosed) return Promise.resolve();
    contextClosed = true;
    return context.close();
  };
  const end = () => {
    if (completed || stopped) return;
    completed = true;
    void closeContext();
    audio.onended?.();
  };
  const audio: NarrationAudio = {
    onended: null, onerror: null,
    get currentTime() { return element?.currentTime ?? (completed ? seconds : context ? Math.max(0, context.currentTime - start) : 0); },
    set currentTime(value: number) { if (element) element.currentTime = value; else if (value === 0) audio.stop(); },
    get duration() { return element?.duration ?? (finished ? seconds : NaN); },
    get ended() { return element?.ended ?? completed; },
    pause() { element?.pause(); if (context?.state === "running") void context.suspend(); },
    stop() { stopped = true; controller.abort(); element?.pause(); void closeContext(); },
    async play() {
      if (stopped) throw new DOMException("Narration cancelled", "AbortError");
      if (element) return element.play();
      if (streaming && context) return context.resume();
      if (task) return task;
      task = (async () => {
        context = new AudioContext({ sampleRate: 24000 });
        await context.resume();
        return new Promise<void>((resolve, reject) => {
        let first = false;
        const ready = () => { if (!first) { first = true; resolve(); } };
        (async () => {
          const cached = cache.get(key) ?? (pending.has(key) ? await pending.get(key)! : null);
          if (stopped) throw new DOMException("Narration cancelled", "AbortError");
          if (cached) {
            await closeContext(); context = null;
            if (stopped) throw new DOMException("Narration cancelled", "AbortError");
            element = new Audio(cached); element.onended = () => audio.onended?.(); element.onerror = () => audio.onerror?.();
            await element.play(); ready(); return;
          }
          const response = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...request, stream: true }), signal: controller.signal });
          if (!response.ok) throw new Error("Narration request failed");
          if (!response.headers.get("content-type")?.includes("audio/pcm")) {
            const { audio: src } = await response.json();
            if (stopped) throw new DOMException("Narration cancelled", "AbortError");
            remember(key, src); await closeContext(); context = null;
            if (stopped) throw new DOMException("Narration cancelled", "AbortError");
            element = new Audio(src); element.onended = () => audio.onended?.(); element.onerror = () => audio.onerror?.();
            await element.play(); ready(); return;
          }
          streaming = true;
          const reader = response.body!.getReader();
          const chunks: Uint8Array[] = []; let length = 0; let carry = new Uint8Array(0);
          while (true) {
            const { value, done } = await reader.read(); if (done) break;
            if (stopped) throw new DOMException("Narration cancelled", "AbortError");
            chunks.push(value); length += value.length;
            const data = new Uint8Array(carry.length + value.length); data.set(carry); data.set(value, carry.length);
            const usable = data.length - data.length % 2; carry = data.slice(usable);
            if (!usable) continue;
            const buffer = context!.createBuffer(1, usable / 2, 24000); const floats = buffer.getChannelData(0); const view = new DataView(data.buffer);
            for (let i = 0; i < floats.length; i++) floats[i] = view.getInt16(i * 2, true) / 32768;
            const source = context!.createBufferSource(); source.buffer = buffer; source.connect(context!.destination);
            const at = Math.max(scheduled, context!.currentTime + 0.025); if (!first) start = at;
            scheduled = at + buffer.duration; seconds += buffer.duration; sources++;
            source.onended = () => { sources--; if (finished && !sources && !stopped) end(); };
            source.start(at); ready();
          }
          if (!length || carry.length) throw new Error("Incomplete narration audio");
          finished = true;
          remember(key, URL.createObjectURL(wav(chunks, length)));
          if (!sources && !stopped) end();
        })().catch((error) => {
          const cancelled = stopped || error?.name === "AbortError";
          audio.stop();
          if (!first) reject(error); else if (!cancelled) audio.onerror?.();
        });
        });
      })().catch((error) => { audio.stop(); throw error; });
      return task;
    },
  };
  return audio;
}
