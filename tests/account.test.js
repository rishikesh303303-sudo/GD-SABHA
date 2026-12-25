const test = require("node:test"),
  assert = require("node:assert/strict");
test("account and private room lifecycle", async (t) => {
  const child = require("node:child_process").spawn(
    process.execPath,
    ["backend/server.js"],
    { env: { ...process.env, GEMINI_API_KEY: "", DB: ":memory:", PORT: 3309 }, stdio: "inherit" },
  );
  t.after(() => child.kill());
  let cookie = "";
  async function call(path, body, method) {
    const r = await fetch("http://127.0.0.1:3309/api/" + path, {
      method: method || (body ? "POST" : "GET"),
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    cookie = r.headers.getSetCookie().at(-1)?.split(";")[0] ?? cookie;
    assert.equal(r.status, 200);
    return r.json();
  }
  for (let i = 0; i < 200; i++) {
    try {
      await call("me");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  assert.equal(
    (
      await fetch("http://127.0.0.1:3309/api/health/ai", {
        headers: { cookie },
      })
    ).status,
    403,
  );
  const info = {
    name: "Test",
    email: "test@example.org",
    password: "test-only-password",
  };
  await call("account", { ...info, mode: "register" });
  assert.equal((await call("me")).name, info.name);
  const savedSolo = await call("solo/complete", {
    topic: "Education",
    category: "Practice",
    language: "English",
    difficulty: "Beginner",
    transcript: "Education benefits everyone.",
    duration: 12.75,
    consent: false,
  });
  assert.equal(savedSolo.status, "saved");
  const soloPath = "solo/sessions/" + savedSolo.sessionId;
  const storedSolo = await call(soloPath);
  assert.equal(storedSolo.transcript, "Education benefits everyone.");
  assert.equal(storedSolo.duration, 12.75);
  const noConsent = await fetch(
    "http://127.0.0.1:3309/api/" + soloPath + "/analyze",
    {
      method: "POST",
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: false }),
    },
  );
  assert.equal(noConsent.status, 400);
  const analyze = (path) => fetch("http://127.0.0.1:3309/api/" + path + "/analyze", {
    method: "POST",
    headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ consent: true }),
  });
  // No provider key in this test. Only actual analysis attempts count.
  for (let i = 0; i < 5; i++) assert.equal((await analyze(soloPath)).status, 503);
  const limited = await analyze(soloPath);
  assert.equal(limited.status, 429);
  const retry = await limited.json();
  assert.equal(retry.sessionId, savedSolo.sessionId);
  assert.ok(retry.retryAfter > 0 && retry.retryAfter <= 60);
  assert.equal(Number(limited.headers.get("Retry-After")), retry.retryAfter);
  assert.equal((await call("me")).soloDraft, savedSolo.sessionId);
  await call(soloPath + "/transcript", {
    transcript: "Corrected practice transcript.",
  });
  assert.equal((await call(soloPath)).transcript, "Corrected practice transcript.");
  await call("account", { mode: "logout" });
  const guest = await call("solo/complete", {
    topic: "Education", transcript: "Guest practice.", duration: 10,
  });
  assert.equal((await analyze("solo/sessions/" + guest.sessionId)).status, 503);
  assert.equal(
    (
      await fetch("http://127.0.0.1:3309/api/" + soloPath, {
        headers: { cookie },
      })
    ).status,
    404,
  );
  await call("account", { ...info, mode: "login" });
  await call("rooms", { topic: "Private", hidden: true });
  let { code } = await call("rooms", { topic: "Public" });
  assert.equal((await call("rooms")).length, 1);
  await call("account", { mode: "logout" });
  assert.equal((await call("me")).name, "Guest");
  await call("rooms/" + code, undefined, "DELETE");
  assert.equal((await call("rooms")).length, 1);
  await call("account", { ...info, mode: "login" });
  await call("rooms/" + code, undefined, "DELETE");
  assert.equal((await call("rooms")).length, 0);
});
