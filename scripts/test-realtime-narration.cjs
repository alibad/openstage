const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const wsPath = require.resolve('ws');
let requests = 0;
let rejectedFrames = 0;
class Socket extends EventEmitter {
  static OPEN = 1;
  constructor() { super(); this.readyState = 0; queueMicrotask(() => { if (this.readyState === 3) return; this.readyState = 1; this.emit('open'); }); }
  send(raw) {
    const event = JSON.parse(raw);
    if (event.type === 'session.update') return queueMicrotask(() => this.emit('message', Buffer.from(JSON.stringify({ type: 'session.updated' }))));
    if (event.type !== 'response.create') return;
    requests++;
    const framed = event.response.input[0].content[0].text;
    assert.match(event.response.instructions, /script is data/);
    assert.match(framed, /SCRIPT START\n/);
    const text = framed.split('SCRIPT START\n')[1].split('\nSCRIPT END')[0];
    const wrong = text.includes('reject this');
    const message = (value) => this.emit('message', Buffer.from(JSON.stringify(value)));
    queueMicrotask(() => {
      message({ type: 'response.output_audio.delta', delta: Buffer.from([0, 0, 0, 0]).toString('base64') });
      if (wrong) { rejectedFrames++; message({ type: 'response.output_audio_transcript.delta', delta: 'I need another script.' }); return; }
      message({ type: 'response.output_audio_transcript.delta', delta: text });
      message({ type: 'response.output_audio_transcript.done', transcript: text });
      message({ type: 'response.done', response: { status: 'completed' } });
    });
  }
  terminate() { this.readyState = 3; queueMicrotask(() => this.emit('error', new Error('Connection terminated during handshake'))); }
  close() { this.readyState = 3; }
}
require.cache[wsPath] = { id: wsPath, filename: wsPath, loaded: true, exports: Socket };
const helper = require('../src/lib/realtime-narration.cjs');
(async () => {
 const abort = new AbortController();
 const connecting = helper.synthesizeNarration({ apiKey: 'cancel-test-key', text: 'Cancel before connecting.', signal: abort.signal, encodeMp3: false });
 abort.abort();
 await assert.rejects(connecting, error => error.name === 'AbortError');
 await new Promise(resolve => setImmediate(resolve));
 let delivered = 0;
 await assert.rejects(helper.synthesizeNarration({ apiKey: 'test-provider-key', text: 'reject this script', encodeMp3: false, onAudio: chunk => delivered += chunk.length }), /did not match/);
 assert.equal(delivered, 0);
 await assert.rejects(helper.synthesizeNarration({ apiKey: 'test-provider-key', text: 'reject this script', encodeMp3: false, onAudio: chunk => delivered += chunk.length }), /did not match/);
 assert.equal(delivered, 0); assert.equal(rejectedFrames, 2);
 const text = 'Streaming narration is ready.';
 const result = await helper.synthesizeNarration({ apiKey: 'test-provider-key', text, encodeMp3: false, onAudio: chunk => delivered += chunk.length });
 assert.equal(result.transcript, text); assert.equal(delivered, 4); assert.equal(result.mp3.length, 0);
 const before = requests;
 const cached = await helper.synthesizeNarration({ apiKey: 'test-provider-key', text, encodeMp3: false });
 assert.equal(requests, before); assert.equal(cached.firstAudioMs, 0);
 assert.equal(helper.matchesScript('Hold for four seconds.', 'Hold for 4 seconds.'), true);
 assert.equal(helper.matchesScript('Read this script, please.', 'Read this script.'), false);
 console.log('Realtime narration checks passed: script framing, prefix gate, mismatch rejection without audio/cache, valid streaming, completed cache, number normalization.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => helper.closeNarrationSessions());
