const test = require("node:test"),
  assert = require("node:assert/strict"),
  express = require("express");
test("cloud service consent, private report ownership, server auth headers and model responses", async (t) => {
  const httpFetch = global.fetch;
  process.env.GEMINI_API_KEY = "test-gemini";
  process.env.GROQ_API_KEY = "test-groq";
  const cloud = require("../backend/coach/cloud");
  const report = JSON.stringify({
    topic: "Education",
    lines: [{ text: "I am agree" }],
    expressed: [],
  });
  const feedback = {
    summary: "Clear main point with a relevant example.",
    strengths: ["Uses a clear position."],
    improvements: ["Develop the counterargument."],
    scores: {
      clarity: 82,
      relevance: 78,
      reasoning: 75,
      fluency: 80,
      listening: 74,
      teamwork: 79,
    },
    grammar: [],
    relevance: { classification: "Relevant", evidence: [], missingPoints: [] },
    argumentAnalysis: {
      strengths: [],
      weaknesses: [],
      missingEvidence: [],
      counterarguments: [],
      conclusion: "Restate the position.",
    },
    vocabulary: { repeatedWords: [], suggestions: [] },
    improvedAnswer: "A concise improved answer.",
    improvementPlan: { areas: [], sevenDay: [] },
  };
  let malformedReport = false,
    lastStructuredInput;
  let calls = 0,
    providerFailures = {};
  t.mock.method(global, "fetch", async (url, options) => {
    calls++;
    if (providerFailures[url.includes("groq.com") ? "groq" : "gemini"])
      return new Response(null, {
        status: providerFailures[url.includes("groq.com") ? "groq" : "gemini"],
      });
    if (url.includes("groq.com")) {
      assert.equal(options.headers.Authorization, "Bearer test-groq");
      const file = options.body.get("file");
      if (file.name === "health-check.wav") {
        assert.equal(file.type, "audio/wav");
        assert.ok(file.size > 44);
        return Response.json({ text: "" });
      }
      assert.equal(file.size, 4);
      return Response.json({ text: "voice test" });
    }
    assert.ok(url.startsWith("https://generativelanguage.googleapis.com/"));
    assert.equal(options.headers["x-goog-api-key"], "test-gemini");
    assert.ok(!url.includes("test-gemini"));
    const request = JSON.parse(options.body);
    if (request.generationConfig.responseMimeType === "application/json") {
      lastStructuredInput = JSON.parse(request.contents[0].parts[0].text);
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: malformedReport
                    ? "{ malformed"
                    : JSON.stringify(feedback),
                },
              ],
            },
          },
        ],
      });
    }
    return Response.json({
      candidates: [{ content: { parts: [{ text: "I agree." }] } }],
    });
  });
  const app = express();
  app.use(express.json(), (q, r, next) => {
    q.u = { id: 1 };
    next();
  });
  cloud.mount(
    app,
    (sql, id, uid) => (id === 2 && uid === 1 ? { report } : null),
    () => {},
    express,
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const post = (path, data, audio) =>
    httpFetch("http://127.0.0.1:" + server.address().port + "/api/" + path, {
      method: "POST",
      headers: audio
        ? { "Content-Type": "audio/webm", "X-Consent": "groq" }
        : { "Content-Type": "application/json" },
      body: audio ? data : JSON.stringify(data),
    });
  assert.equal((await post("coach", { id: 2, index: 0 })).status, 400);
  assert.equal(
    (await post("coach", { id: 3, index: 0, consent: true })).status,
    404,
  );
  assert.equal(calls, 0);
  assert.deepEqual(
    await (await post("coach", { id: 2, index: 0, consent: true })).json(),
    { answer: "I agree." },
  );
  assert.equal(
    (
      await post("turn-analysis", {
        topic: "Education",
        text: "I am agree",
      })
    ).status,
    400,
  );
  assert.deepEqual(
    await (
      await post("turn-analysis", {
        consent: true,
        language: "English",
        topic: "Education",
        text: "I am agree",
      })
    ).json(),
    { answer: "I agree." },
  );
  const soloFeedback = await cloud.evaluateTranscript({
    topic: "Education",
    category: "Debate",
    language: "English",
    transcript: "I agree because education matters.",
  });
  assert.equal(soloFeedback.scores.clarity, 82);
  assert.equal(soloFeedback.isGroup, false);
  const groupFeedback = await cloud.evaluateTranscript({
    topic: "Education",
    category: "Group discussion",
    language: "English",
    participantName: "Speaker A",
    isGroup: true,
    turns: [
      { sequence: 1, name: "Speaker A", duration: 4, text: "Education matters." },
      { sequence: 2, name: "Speaker B", duration: 3, text: "I agree." },
    ],
  });
  assert.equal(groupFeedback.isGroup, true);
  feedback.scores.listening = null;
  feedback.scores.teamwork = null;
  const privateGroupFeedback = await cloud.evaluateTranscript({
    topic: "Education",
    category: "Group discussion",
    language: "English",
    participantName: "Speaker A",
    isGroup: true,
    privateTurnsOnly: true,
    turns: [
      { sequence: 1, name: "Speaker A", duration: 4, text: "Education matters." },
    ],
  });
  assert.equal(privateGroupFeedback.scores.listening, null);
  assert.equal(privateGroupFeedback.scores.teamwork, null);
  assert.doesNotMatch(lastStructuredInput.transcript, /Speaker B|I agree/);
  assert.doesNotMatch(lastStructuredInput.participantTurns, /Speaker B|I agree/);
  malformedReport = true;
  await assert.rejects(
    cloud.evaluateTranscript({
      topic: "Education",
      language: "English",
      transcript: "Education matters.",
    }),
    /malformed structured feedback/,
  );
  assert.deepEqual(
    await (await post("transcribe", Buffer.alloc(4), true)).json(),
    { text: "voice test" },
  );
  const health = await cloud.checkProviders();
  assert.equal(health.gemini.status, "connected");
  assert.equal(health.gemini.model, "gemini-3.1-flash-lite");
  assert.equal(health.groq.status, "connected");
  assert.equal(health.groq.model, "whisper-large-v3-turbo");
  assert.equal(JSON.stringify(health).includes("test-gemini"), false);
  assert.equal(JSON.stringify(health).includes("test-groq"), false);
  providerFailures = { gemini: 401, groq: 429 };
  const failedHealth = await cloud.checkProviders();
  assert.equal(failedHealth.gemini.status, "failed");
  assert.match(failedHealth.gemini.error, /authentication failed/);
  assert.equal(failedHealth.groq.status, "failed");
  assert.match(failedHealth.groq.error, /rate limit or quota exceeded/);
  assert.equal(calls, 11);
});
