const test = require("node:test");
const assert = require("node:assert/strict");

test("overlapping saves keep separate chunks and include the final recorder event", async t => {
  const { capture, micError } = await import("../frontend/src/microphone.mjs");
  const recorders = [];
  class Recorder {
    static isTypeSupported(type) { return type === "audio/mp4"; }
    constructor(stream, options) {
      this.mimeType = options.mimeType;
      recorders.push(this);
    }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; }
    push(text) { this.ondataavailable({ data: new Blob([text]) }); }
  }
  globalThis.MediaRecorder = Recorder;
  t.after(() => { delete globalThis.MediaRecorder; });
  const first = capture({});
  recorders[0].push("one");
  const done = first();
  const second = capture({});
  const later = second();
  recorders[1].push("two");
  recorders[1].onstop();
  recorders[0].push(" end");
  recorders[0].onstop();
  assert.equal(await (await done).blob.text(), "one end");
  assert.equal((await done).blob.type, "audio/mp4");
  assert.equal(await (await later).blob.text(), "two");
  assert.match(micError({ name: "NotAllowedError" }), /site settings/);
  assert.match(micError({ name: "NotFoundError" }), /No microphone/);
});

test("native mic rates preserve the room packet format across callbacks", async () => {
  const { roomPackets } = await import("../frontend/src/microphone.mjs");
  for (const rate of [16000, 44100, 48000]) {
    const packets = [];
    const send = roomPackets(rate, buffer => packets.push(buffer));
    for (let start = 0; start < rate; start += 2048)
      send(new Float32Array(Math.min(2048, rate - start)));
    assert.equal(packets.length, Math.floor(16000 / 2048));
    assert.ok(packets.every(packet => packet.byteLength === 8192));
  }
});
