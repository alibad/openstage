const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const Module = require('node:module');
const contexts = [];
const sources = [];
class Context {
 constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; contexts.push(this); }
 async resume() { this.state = 'running'; }
 async suspend() { this.state = 'suspended'; }
 async close() { this.state = 'closed'; this.closes = (this.closes ?? 0) + 1; }
 createBuffer(channels, samples, rate) { return { duration: samples / rate, getChannelData: () => new Float32Array(samples) }; }
 createBufferSource() { const source = { connect() {}, start() {}, onended: null }; sources.push(source); return source; }
}
class Audio {
 constructor(src) { this.src = src; this.currentTime = 0; this.duration = 1; this.ended = false; }
 async play() {} pause() {}
}
global.AudioContext = Context; global.Audio = Audio;
const compiled = ts.transpileModule(fs.readFileSync('src/lib/narration.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = new Module('narration', module); mod._compile(compiled, 'narration.js');
const { createNarration, prefetchNarration } = mod.exports;
(async () => {
 let controller; let calls = 0; let signal;
 global.fetch = async (url, options) => { calls++; signal = options.signal; return new Response(new ReadableStream({ start(c) { controller = c; } }), { headers: { 'content-type': 'audio/pcm; rate=24000' } }); };
 const a = createNarration({ text: 'A streamed script.', voice: 'nova' });
 const firstAudio = a.play();
 const concurrentPlay = a.play();
 await new Promise(resolve => setImmediate(resolve));
 controller.enqueue(new Uint8Array([1, 0, 2]));
 await Promise.all([firstAudio, concurrentPlay]);
 assert.equal(contexts.length, 1); assert.equal(calls, 1);
 assert.equal(a.ended, false); assert.equal(Number.isNaN(a.duration), true);
 a.pause(); assert.equal(contexts[0].state, 'suspended'); await a.play(); assert.equal(contexts[0].state, 'running');
 controller.enqueue(new Uint8Array([0])); controller.close();
 await new Promise(resolve => setImmediate(resolve));
 assert.equal(a.duration, 2 / 24000);
 let endedCalls = 0; a.onended = () => endedCalls++;
 for (const source of sources) source.onended();
 assert.equal(a.ended, true); assert.equal(a.currentTime, a.duration);
 assert.equal(contexts[0].state, "closed"); assert.equal(contexts[0].closes, 1); assert.equal(endedCalls, 1);
 const cached = createNarration({ text: 'A streamed script.', voice: 'nova' }); await cached.play(); assert.equal(calls, 1);
 a.stop(); assert.equal(signal.aborted, true); assert.equal(contexts[0].state, 'closed'); cached.stop();
 global.fetch = async () => { calls++; await new Promise(resolve => setImmediate(resolve)); return Response.json({ audio: 'data:audio/wav;base64,audio' }); };
 const requests = [prefetchNarration({ text: 'The next section.' }), prefetchNarration({ text: 'The next section.' })];
 assert.equal((await Promise.all(requests))[0], 'data:audio/wav;base64,audio'); assert.equal(calls, 2);
 let abortedController;
 global.fetch = async () => new Response(new ReadableStream({ start(c) { abortedController = c; } }), { headers: { 'content-type': 'audio/pcm' } });
 const aborted = createNarration({ text: 'Interrupt this narration.' }); let errors = 0; aborted.onerror = () => errors++;
 const beginning = aborted.play(); await new Promise(resolve => setImmediate(resolve)); abortedController.enqueue(new Uint8Array([0, 0])); await beginning;
 aborted.stop(); abortedController.error(new DOMException('Cancelled', 'AbortError')); await new Promise(resolve => setImmediate(resolve)); assert.equal(errors, 0);
 global.fetch = async () => new Response('unavailable', { status: 503 });
 const failure = createNarration({ text: 'A failed request.' }); await assert.rejects(failure.play(), /Narration request failed/);
 assert.equal(contexts.at(-1).state, 'closed');
 console.log('Narration stream checks passed: first chunk before completion, sample boundaries, pause/resume, cancellation, completed cache, prefetch deduplication, errors.');
})().catch(error => { console.error(error); process.exitCode = 1; });
