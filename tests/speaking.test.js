const test = require("node:test"),
  assert = require("node:assert/strict"),
  { spawn } = require("node:child_process"),
  net = require("node:net"),
  { io } = require("socket.io-client");

test("room speaker lock serializes requests and authorizes only the active speaker", async (t) => {
  const origin = "https://gd-test.vercel.app";
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const child = spawn(process.execPath, ["tests/room-server.cjs"], {
    env: {
      ...process.env,
      DB: ":memory:",
      APP_URL: origin,
      RENDER: "true",
      PORT: String(port),
      GEMINI_API_KEY: "",
      GROQ_API_KEY: "",
    },
    stdio: "ignore",
  });
  let host, guest;
  t.after(() => {
    host?.disconnect();
    guest?.disconnect();
    child.kill();
  });

  async function api(path, cookie, body) {
    const response = await fetch(`http://127.0.0.1:${port}/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: origin,
        ...(cookie ? { cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const nextCookie =
      response.headers.getSetCookie().at(-1)?.split(";")[0] || cookie;
    return { data: await response.json(), cookie: nextCookie };
  }

  async function guestCookie() {
    for (let attempt = 0; attempt < 200; attempt++) {
      try {
        const result = await api("me");
        if (result.cookie) return result.cookie;
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw Error("Server did not start.");
  }

  function connect(cookie, code, ticket, site = origin) {
    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ["websocket"],
      extraHeaders: { Origin: site, ...(cookie ? { Cookie: cookie } : {}) },
      auth: ticket ? { ticket } : {},
      reconnection: false,
    });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Socket connection timed out.")), 4000);
      socket.once("connect", () => {
        clearTimeout(timer);
        socket.emit("join", code, (room) =>
          room.error ? reject(Error(room.error)) : resolve(socket),
        );
      });
      socket.once("connect_error", (err) => {
        clearTimeout(timer);
        socket.disconnect();
        reject(err);
      });
    });
  }

  function ack(socket, event, ...args) {
    return new Promise((resolve, reject) => {
      socket.timeout(3000).emit(event, ...args, (error, result) =>
        error ? reject(error) : resolve(result),
      );
    });
  }

  function next(socket, event, match = () => true) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off(event, listener);
        reject(Error(`Timed out waiting for ${event}.`));
      }, 3000);
      function listener(...args) {
        if (!match(...args)) return;
        clearTimeout(timer);
        socket.off(event, listener);
        resolve(args);
      }
      socket.on(event, listener);
    });
  }

  const hostCookie = await guestCookie();
  const { data: room } = await api("rooms", hostCookie, {
    topic: "Speaker lock test",
    minutes: 10,
  });
  const guestCookieValue = await guestCookie();
  const base = "http://127.0.0.1:" + port;
  const health = await fetch(base + "/healthz");
  assert.equal(health.status, 200);
  assert.equal(health.headers.has("set-cookie"), false);
  const me = await fetch(base + "/api/me");
  assert.match(me.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/i);
  const denied = await fetch(base + "/api/me", { headers: { Origin: "https://other.example" } });
  assert.equal(denied.status, 403);
  const { data: { ticket } } = await api("socket-ticket", hostCookie, {});
  assert.ok(ticket);
  await assert.rejects(connect(null, room.code, ticket, "https://other.example"), /websocket error/i);
  host = await connect(null, room.code, ticket);
  await assert.rejects(connect(null, room.code, ticket), /Session expired/);
  guest = await connect(guestCookieValue, room.code);
  assert.match((await ack(host, "end-discussion")).error, /Start the discussion/);
  const started = next(host, "settings", (value) => !!value.started);
  host.emit("host", "start");
  await started;
  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.equal((await ack(host, "start-speaking")).ok, true);
  const cancelled = next(guest, "speaker", value => value === null);
  host.emit("cancel-speaking");
  await cancelled;
  const requests = await Promise.all([
    ack(host, "start-speaking"),
    ack(guest, "start-speaking"),
  ]);
  assert.equal(requests.filter((result) => result.ok).length, 1);
  assert.equal(requests.filter((result) => result.error).length, 1);
  const winner = requests[0].ok ? host : guest;
  const blocked = winner === host ? guest : host;
  const receiver = winner === host ? guest : host;

  let unauthorizedTurn = false,
    unauthorizedAudio = false;
  const onTurn = () => (unauthorizedTurn = true),
    onPcm = () => (unauthorizedAudio = true);
  receiver.on("turn", onTurn);
  receiver.on("pcm", onPcm);
  const unauthorized = await ack(blocked, "say", { text: "unauthorized" });
  assert.ok(unauthorized.error);
  const premature = await ack(winner, "say", { text: "not reviewed yet" });
  assert.ok(premature.error);
  blocked.emit("pcm", Buffer.alloc(8192));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(unauthorizedTurn, false);
  assert.equal(unauthorizedAudio, false);

  const validAudio = next(receiver, "pcm", (id) => id === winner.id);
  winner.emit("pcm", Buffer.alloc(8192));
  assert.equal((await validAudio)[0], winner.id);

  const unlocked = [
    next(host, "speaker", (speaker) => speaker === null),
    next(guest, "speaker", (speaker) => speaker === null),
  ];
  const released = await ack(winner, "stop-speaking");
  assert.equal(released.ok, true);
  assert.ok(released.token);
  await Promise.all(unlocked);
  const nextSpeaker = await ack(blocked, "start-speaking");
  assert.equal(nextSpeaker.ok, true);
  const validTurn = next(receiver, "turn", (turn) => turn.text === "authorized");
  assert.deepEqual(
    await ack(winner, "say", {
      text: "authorized",
      turnToken: released.token,
    }),
    { ok: true },
  );
  const receivedTurn = (await validTurn)[0];
  assert.equal(receivedTurn.id, winner.id);
  const winnerCookie = winner === host ? hostCookie : guestCookieValue;
  const persisted = await api("turns/" + released.turnId, winnerCookie);
  assert.equal(persisted.data.sequence, 1);
  assert.equal(persisted.data.transcript, "authorized");
  assert.equal(persisted.data.transcription_status, "completed");
  const survivor = blocked === host ? guest : host;
  const disconnected = next(survivor, "speaker", (speaker) => speaker === null);
  blocked.disconnect();
  await disconnected;
  host.disconnect();
  guest.disconnect();
  host = await connect(hostCookie, room.code);
  guest = await connect(guestCookieValue, room.code);
  const finalStart = await ack(host, "start-speaking");
  assert.equal(finalStart.ok, true);
  const finalRelease = await ack(host, "stop-speaking");
  assert.equal(finalRelease.ok, true);
  assert.deepEqual(
    await ack(host, "say", {
      text: "My private report test turn.",
      turnToken: finalRelease.token,
    }),
    { ok: true },
  );
  // Simulate two audio uploads finishing out of order after the lock is released.
  const uploads = [];
  for (const words of ["First recording", "Second recording"]) {
    assert.equal((await ack(host, "start-speaking")).ok, true);
    const turn = await ack(host, "stop-speaking");
    uploads.push(async () => {
      const res = await fetch(base + "/api/turns/transcribe?room=" + room.code + "&token=" + turn.token, {
        method: "POST",
        headers: { cookie: hostCookie, Origin: origin, "Content-Type": "audio/webm", "X-Consent": "groq" },
        body: words,
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).text, words);
    });
  }
  await uploads[1]();
  await uploads[0]();
  const consentPath = "discussions/" + room.code + "/report";
  const consentSaved = await fetch(
    `http://127.0.0.1:${port}/api/${consentPath}`,
    {
      method: "POST",
      headers: {
        cookie: hostCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ consent: true }),
    },
  );
  assert.equal(consentSaved.status, 409);
  let privateEventLeaked = false;
  const onOtherReport = () => (privateEventLeaked = true);
  guest.on("discussion:report", onOtherReport);
  const reportFailedNotice = next(
    host,
    "discussion:report",
    (report) => report.status === "failed",
  );
  const nonHostEnd = await ack(guest, "end-discussion");
  assert.match(nonHostEnd.error, /Only the host/);
  const endedNotice = next(guest, "discussion:ended");
  assert.deepEqual(await ack(host, "end-discussion"), { ok: true });
  await endedNotice;
  assert.equal((await api(consentPath, hostCookie)).data.status, "not_requested");
  assert.equal((await api(consentPath, hostCookie, { consent: true })).data.status, "pending");
  await reportFailedNotice;
  await new Promise((resolve) => setTimeout(resolve, 50));
  guest.off("discussion:report", onOtherReport);
  assert.equal(privateEventLeaked, false);
  assert.ok((await ack(guest, "start-speaking")).error);

  const otherGuestCookie = await guestCookie();
  const otherGuest = await api("me", otherGuestCookie);
  const consentDenied = await fetch(
      `http://127.0.0.1:${port}/api/${consentPath}`,
      {
        method: "POST",
        headers: {
          cookie: hostCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ consent: "yes" }),
      },
    );
  assert.equal(consentDenied.status, 400);
  const notParticipant = await fetch(
    `http://127.0.0.1:${port}/api/${consentPath}`,
    { headers: { cookie: otherGuest.cookie } },
  );
  assert.equal(notParticipant.status, 404);
  let privateReport;
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/${consentPath}`,
      { headers: { cookie: hostCookie } },
    );
    privateReport = await response.json();
    if (privateReport.status === "failed") break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(privateReport.status, "failed");
  const ready = next(host, "discussion:report", report => report.status === "completed");
  await api(consentPath, hostCookie, { consent: true });
  const [notice] = await ready;
  const saved = (await api("me", hostCookie)).data.history.find(r => r.id === notice.id);
  assert.deepEqual(saved.lines.slice(-3).map(line => line.text), [
    "My private report test turn.", "First recording", "Second recording",
  ]);
  assert.equal(saved.evaluation.summary, saved.lines.map(line => line.text).join("|"));
  assert.equal((await api(consentPath, hostCookie, { consent: true })).data.id, notice.id);
  host.disconnect();
  guest.disconnect();
  host = await connect(hostCookie, room.code);
  guest = await connect(guestCookieValue, room.code);
});
