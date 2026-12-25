const appUrl = process.env.APP_URL?.trim();
if (process.env.RENDER && !appUrl)
  throw Error("Set APP_URL to the public HTTPS frontend origin.");
if (appUrl) {
  const url = new URL(appUrl);
  if (url.origin !== appUrl.replace(/\/$/, "") ||
      !(process.env.RENDER ? ["https:"] : ["http:", "https:"]).includes(url.protocol))
    throw Error("APP_URL must be an origin without a path.");
  process.env.APP_URL = url.origin;
}
function allowedOrigin(req) {
  const { origin, host } = req.headers;
  if (!origin) return req.headers["sec-fetch-site"] !== "cross-site";
  if (origin === process.env.APP_URL) return true;
  return !process.env.RENDER && (origin === "https://" + host || origin === "http://" + host);
}
const express = require("express"),
  app = express(),
  http = require("http").createServer(app),
  io = require("socket.io")(http, {
    maxHttpBufferSize: 100000,
    allowRequest: (req, cb) => cb(null, allowedOrigin(req)),
  }),
  crypto = require("crypto");
if (process.env.RENDER) app.set("trust proxy", 1);
const db = new (require("node:sqlite").DatabaseSync)(
  process.env.DB || "sabha.db",
);
db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,name,email UNIQUE,hash);
CREATE TABLE IF NOT EXISTS sessions(token PRIMARY KEY,uid,expires);
CREATE TABLE IF NOT EXISTS results(id INTEGER PRIMARY KEY,uid,report);
CREATE TABLE IF NOT EXISTS rooms(code PRIMARY KEY,topic,category,owner,created,hidden);
CREATE TABLE IF NOT EXISTS discussions(room_code TEXT PRIMARY KEY,topic TEXT,category TEXT,host_uid INTEGER,language TEXT,difficulty TEXT,created INTEGER,started INTEGER,ended INTEGER,status TEXT NOT NULL DEFAULT 'lobby');
CREATE TABLE IF NOT EXISTS discussion_turns(turn_id TEXT PRIMARY KEY,room_code TEXT NOT NULL,sequence INTEGER NOT NULL,participant_id INTEGER NOT NULL,participant_name TEXT NOT NULL,socket_id TEXT NOT NULL,started_at INTEGER NOT NULL,ended_at INTEGER NOT NULL,duration REAL NOT NULL,transcript TEXT,corrected_transcript TEXT,language TEXT,transcription_status TEXT NOT NULL,processing_status TEXT NOT NULL,analysis TEXT,analysis_status TEXT NOT NULL DEFAULT 'not_requested',error TEXT,UNIQUE(room_code,sequence));
CREATE INDEX IF NOT EXISTS discussion_turns_room_sequence ON discussion_turns(room_code,sequence);
CREATE TABLE IF NOT EXISTS discussion_participants(room_code TEXT NOT NULL,uid INTEGER NOT NULL,name TEXT NOT NULL,joined INTEGER NOT NULL,left_at INTEGER,PRIMARY KEY(room_code,uid));
CREATE TABLE IF NOT EXISTS discussion_reports(room_code TEXT NOT NULL,uid INTEGER NOT NULL,status TEXT NOT NULL,result_id INTEGER,error TEXT,updated INTEGER NOT NULL,PRIMARY KEY(room_code,uid));
CREATE TABLE IF NOT EXISTS solo_sessions(id TEXT PRIMARY KEY,uid INTEGER NOT NULL,topic TEXT NOT NULL,category TEXT,language TEXT,difficulty TEXT,transcript TEXT NOT NULL,duration REAL NOT NULL,created INTEGER NOT NULL,status TEXT NOT NULL,report_id INTEGER,error TEXT);`);
const run = (q, ...a) => db.prepare(q).run(...a),
  get = (q, ...a) => db.prepare(q).get(...a),
  all = (q, ...a) => db.prepare(q).all(...a);
const sessionId = (req) => req.headers.cookie?.match(/(?:^|; *)sid=(\w+)/)?.[1] || "";
const sessionUser = (sid) =>
  get(
    "SELECT id,name,email FROM users JOIN sessions ON uid=id WHERE token=? AND expires>?",
    sid,
    Date.now(),
  );
const user = (req) => sessionUser(sessionId(req));
const session = (res, id) => {
  let token = crypto.randomBytes(32).toString("hex");
  run("INSERT INTO sessions VALUES(?,?,?)", token, id, Date.now() + 2592000000);
  res.cookie("sid", token, {
    httpOnly: true,
    secure: process.env.APP_URL?.startsWith("https://"),
    sameSite: "lax",
    maxAge: 2592000000,
  });
};
app.use(
  require("helmet")({
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": null,
        "media-src": ["'self'", "blob:"],
        "connect-src": ["'self'", "ws:", "wss:"],
      },
    },
    crossOriginOpenerPolicy: false,
  }),
);
app.use(
  express.static(require("node:path").resolve(__dirname, "../frontend/dist")),
  express.json({ limit: "2mb" }),
);
app.get("/healthz", (req, res) => {
  get("SELECT 1");
  res.json({ ok: true });
});
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!allowedOrigin(req))
    return res.sendStatus(403);
  if (
    req.path !== "/transcribe" &&
    req.path !== "/turns/transcribe" &&
    req.path !== "/solo/transcribe" &&
    req.method === "POST" &&
    !req.is("application/json")
  )
    return res.sendStatus(415);
  req.u = user(req);
  if (!req.u) {
    let id = run("INSERT INTO users(name) VALUES('Guest')").lastInsertRowid;
    session(res, id);
    req.u = get("SELECT * FROM users WHERE id=?", id);
  }
  next();
});
const extra = require("./profile")(app, db, get, run, all, io);
const progress = require("./progress");
app.get("/api/me", (q, r) =>
  r.json({
    name: q.u.name,
    ...extra(q.u),
    email: q.u.email,
    ...progress(all(
      "SELECT id,report FROM results WHERE uid=? ORDER BY id DESC LIMIT 100",
      q.u.id,
    ).map((x) => ({ ...JSON.parse(x.report), id: x.id })), q.query.tz),
    soloDraft: get(
      "SELECT id FROM solo_sessions WHERE uid=? AND status IN ('saved','failed') ORDER BY created DESC LIMIT 1",
      q.u.id,
    )?.id,
    ai: coach.ready(),
  }),
);
const attempts = new Map();
setInterval(() => {
  attempts.clear();
  for (const [token, review] of reviewTokens)
    if (review.expires < Date.now()) reviewTokens.delete(token);
  run("DELETE FROM sessions WHERE expires<?", Date.now());
  run("DELETE FROM recovery WHERE expires<?", Date.now());
}, 60000).unref();

app.post("/api/account", (q, r) => {
  let { mode, name, email, password } = q.body;
  if (mode === "logout") {
    run(
      "DELETE FROM sessions WHERE token=?",
      q.headers.cookie?.match(/sid=(\w+)/)?.[1] || "",
    );
    return r.clearCookie("sid").json({});
  }
  if (
    typeof email != "string" ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    typeof password != "string" ||
    password.length < 8
  )
    return r
      .status(400)
      .json({ error: "Use a valid email and at least 8 password characters." });
  let key = q.ip + Math.floor(Date.now() / 60000);
  attempts.set(key, (attempts.get(key) || 0) + 1);
  if (attempts.get(key) > 25)
    return r.status(429).json({ error: "Try again in a minute." });
  email = email.toLowerCase();
  let u = get("SELECT * FROM users WHERE email=?", email),
    salt = u?.hash.split(".")[0] || crypto.randomBytes(16).toString("hex");
  crypto.scrypt(password, salt, 64, (err, k) => {
    if (err) return r.sendStatus(500);
    let hash = salt + "." + k.toString("hex");
    if (mode === "register") {
      if (
        !String(name || "").trim() ||
        get("SELECT email FROM users WHERE id=?", q.u.id)?.email ||
        get("SELECT id FROM users WHERE email=?", email)
      )
        return r
          .status(400)
          .json({ error: "Check your name or try signing in." });
      run(
        "UPDATE users SET name=?,email=?,hash=? WHERE id=?",
        String(name).trim().slice(0, 30),
        email,
        hash,
        q.u.id,
      );
      run("DELETE FROM sessions WHERE uid=?", q.u.id);
      session(r, q.u.id);
    } else {
      if (!u || u.hash !== hash)
        return r.status(401).json({ error: "Email or password is incorrect." });
      run(
        "DELETE FROM sessions WHERE token=?",
        q.headers.cookie?.match(/sid=(\w+)/)?.[1] || "",
      );
      session(r, u.id);
    }
    r.json({});
  });
});
db.exec("CREATE TABLE IF NOT EXISTS settings(code PRIMARY KEY,value)");
const opts = (code) =>
  JSON.parse(
    get("SELECT value FROM settings WHERE code=?", code)?.value || "{}",
  );
const update = (code, changes) =>
  run(
    "INSERT OR REPLACE INTO settings VALUES(?,?)",
    code,
    JSON.stringify({ ...opts(code), ...changes }),
  );
const members = (code) =>
  [...(io.sockets.adapter.rooms.get(code) || [])]
    .map((id) => io.sockets.sockets.get(id))
    .filter(Boolean);
const speakers = new Map(),
  reviewTokens = new Map();
function persistSpeakingTurn(code, speaker, status, error) {
  const sequence =
      get(
        "SELECT COALESCE(MAX(sequence),0)+1 AS next FROM discussion_turns WHERE room_code=?",
        code,
      )?.next || 1,
    turnId = crypto.randomUUID(),
    endedAt = Date.now(),
    settings = opts(code);
  run(
    "INSERT INTO discussion_turns(turn_id,room_code,sequence,participant_id,participant_name,socket_id,started_at,ended_at,duration,language,transcription_status,processing_status,error) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    turnId,
    code,
    sequence,
    speaker.uid,
    speaker.name,
    speaker.id,
    speaker.startedAt,
    endedAt,
    (endedAt - speaker.startedAt) / 1000,
    settings.lang || "English",
    status,
    status === "failed" ? "incomplete" : "pending",
    error || null,
  );
  const turn = get("SELECT * FROM discussion_turns WHERE turn_id=?", turnId);
  io.to(code).emit("recording:saved", {
    turnId,
    sequence,
    participantId: speaker.uid,
    participantName: speaker.name,
    duration: turn.duration,
    transcriptionStatus: status,
  });
  return turn;
}
function releaseSpeaker(code, id, disconnected = false) {
  const speaker = speakers.get(code);
  if (speaker?.id !== id) return;
  if (disconnected)
    persistSpeakingTurn(
      code,
      speaker,
      "failed",
      "Speaker disconnected before the recording was uploaded.",
    );
  speakers.delete(code);
  io.to(code).emit("speaker", null);
}
const roomInfo = (x) => ({
  ...x,
  ...opts(x.code),
  count: members(x.code).length,
  owner: undefined,
});
app.get("/api/rooms", (q, r) =>
  r.json(
    all(
      "SELECT * FROM rooms WHERE hidden=0 ORDER BY created DESC LIMIT 100",
    ).map(roomInfo),
  ),
);
app.post("/api/rooms", (q, r) => {
  const topic = String(q.body.topic || "")
    .trim()
    .slice(0, 150);
  if (!topic) return r.status(400).json({ error: "Enter a topic." });
  let code = crypto.randomBytes(4).toString("hex").toUpperCase();
  run(
    "INSERT INTO rooms VALUES(?,?,?,?,?,?)",
    code,
    topic,
    String(q.body.category || "General").slice(0, 30),
    q.u.id,
    Date.now(),
    +!!q.body.hidden,
  );
  const { minutes, limit, lang, difficulty, prep, solo } = q.body;
  update(code, {
    minutes: Math.min(60, Math.max(1, Number(minutes) || 10)),
    limit: Math.min(6, Math.max(2, Number(limit) || 6)),
    lang,
    difficulty,
    prep: Math.min(120, Math.max(0, Number(prep) || 0)),
    solo: !!solo,
  });
  run(
    "INSERT INTO discussions(room_code,topic,category,host_uid,language,difficulty,created,status) VALUES(?,?,?,?,?,?,?,'lobby')",
    code,
    topic,
    String(q.body.category || "General").slice(0, 30),
    q.u.id,
    String(lang || "English").slice(0, 20),
    String(difficulty || "Beginner").slice(0, 30),
    Date.now(),
  );
  r.json({ code });
});
const analyze = require("./coach/scoring");
const coach = require("./coach/cloud");
coach.mount(app, get, run, express);
function aiReport(session, evaluation) {
  const weights = [20, 20, 20, 15, 15, 10],
    scores = [
      evaluation.scores.clarity,
      evaluation.scores.relevance,
      evaluation.scores.reasoning,
      null,
      null,
      evaluation.scores.fluency,
    ],
    eligible = scores.reduce(
      (total, score, index) => total + (score === null ? 0 : weights[index]),
      0,
    ),
    total = Math.round(
      scores.reduce(
        (sum, score, index) =>
          sum + (score === null ? 0 : score * weights[index]),
        0,
      ) / eligible,
    ),
    tokens = session.transcript.toLowerCase().match(/[\p{L}\p{M}\d]+/gu) || [],
    seconds = session.duration,
    line = require("./coach/corrections")({
      text: session.transcript.slice(0, 50000),
      voice: true,
    });
  return {
    topic: session.topic,
    category: session.category,
    date: Date.now(),
    scores,
    total,
    seconds: Math.round(seconds),
    wpm: seconds ? Math.round((tokens.length * 60) / seconds) : null,
    n: tokens.length,
    fillers: tokens.filter((word) =>
      ["um", "uh", "umm", "like", "basically", "मतलब"].includes(word),
    ).length,
    counter: false,
    response: null,
    expressed: [],
    turns: 1,
    lines: [line],
    evaluation,
    feedbackLanguage: session.language,
    difficulty: session.difficulty,
    soloSessionId: session.id,
    complete: true,
  };
}
async function analyzeSoloSession(session) {
  if (session.status === "completed" && session.report_id)
    return { id: session.report_id };
  if (session.status === "analyzing")
    throw Error("This report is already being analyzed.");
  run(
    "UPDATE solo_sessions SET status='analyzing',error=NULL WHERE id=? AND uid=?",
    session.id,
    session.uid,
  );
  try {
    const evaluation = await coach.evaluateTranscript({
      topic: session.topic,
      category: session.category,
      language: session.language,
      transcript: session.transcript,
    });
    const report = aiReport(session, evaluation),
      resultId = run(
        "INSERT INTO results(uid,report) VALUES(?,?)",
        session.uid,
        JSON.stringify(report),
      ).lastInsertRowid;
    run(
      "UPDATE solo_sessions SET status='completed',report_id=?,error=NULL WHERE id=? AND uid=?",
      resultId,
      session.id,
      session.uid,
    );
    return { id: resultId };
  } catch (e) {
    run(
      "UPDATE solo_sessions SET status='failed',error=? WHERE id=? AND uid=?",
      e.message.slice(0, 500),
      session.id,
      session.uid,
    );
    throw e;
  }
}
function emitPrivateReportStatus(code, uid, payload) {
  for (const peer of members(code))
    if (peer.uid === uid) peer.emit("discussion:report", payload);
}
function processDiscussionReport(code, uid) {
  const request = get(
      "SELECT status FROM discussion_reports WHERE room_code=? AND uid=?",
      code,
      uid,
    ),
    discussion = get(
      "SELECT * FROM discussions WHERE room_code=? AND status='ended'",
      code,
    );
  if (!discussion || request?.status !== "pending") return;
  const turns = all(
    "SELECT * FROM discussion_turns WHERE room_code=? AND participant_id=? ORDER BY sequence",
    code,
    uid,
  );
  if (
    !turns.length ||
    turns.some(
      (turn) =>
        !(turn.corrected_transcript || turn.transcript || "").trim(),
    )
  )
    return;
  run(
    "UPDATE discussion_reports SET status='processing',error=NULL,updated=? WHERE room_code=? AND uid=? AND status='pending'",
    Date.now(),
    code,
    uid,
  );
  const transcript = turns
      .map((turn) => turn.corrected_transcript || turn.transcript)
      .join("\n\n"),
    duration = turns.reduce((total, turn) => total + turn.duration, 0);
  void (async () => {
    try {
      const evaluation = await coach.evaluateTranscript({
          topic: discussion.topic,
          category: discussion.category,
          language: discussion.language,
          participantName: turns[0].participant_name,
          isGroup: true,
          privateTurnsOnly: true,
          turns: turns.map((turn) => ({
            sequence: turn.sequence,
            name: turn.participant_name,
            duration: turn.duration,
            text: turn.corrected_transcript || turn.transcript,
          })),
        }),
        scores = [
          evaluation.scores.clarity,
          evaluation.scores.relevance,
          evaluation.scores.reasoning,
          evaluation.scores.listening,
          evaluation.scores.teamwork,
          evaluation.scores.fluency,
        ],
        weights = [20, 20, 20, 15, 15, 10],
        eligible = scores.reduce(
          (total, score, index) =>
            total + (score === null ? 0 : weights[index]),
          0,
        ),
        words = transcript.toLowerCase().match(/[\p{L}\p{M}\d]+/gu) || [],
        lines = turns.map((turn) =>
          require("./coach/corrections")({
            text: turn.corrected_transcript || turn.transcript,
            voice: true,
          }),
        ),
        report = {
          topic: discussion.topic,
          category: discussion.category,
          date: Date.now(),
          scores,
          total: eligible
            ? Math.round(
                scores.reduce(
                  (sum, score, index) =>
                    sum + (score === null ? 0 : score * weights[index]),
                  0,
                ) / eligible,
              )
            : null,
          seconds: Math.round(duration),
          wpm: duration ? Math.round((words.length * 60) / duration) : null,
          n: words.length,
          fillers: words.filter((word) =>
            ["um", "uh", "umm", "like", "basically", "मतलब"].includes(word),
          ).length,
          counter: false,
          response: null,
          expressed: [],
          turns: turns.length,
          lines,
          evaluation,
          feedbackLanguage: discussion.language,
          difficulty: discussion.difficulty,
          discussionCode: code,
          complete: true,
        },
        resultId = run(
          "INSERT INTO results(uid,report) VALUES(?,?)",
          uid,
          JSON.stringify(report),
        ).lastInsertRowid;
      run(
        "UPDATE discussion_reports SET status='completed',result_id=?,error=NULL,updated=? WHERE room_code=? AND uid=?",
        resultId,
        Date.now(),
        code,
        uid,
      );
      emitPrivateReportStatus(code, uid, {
        status: "completed",
        id: resultId,
      });
    } catch (e) {
      run(
        "UPDATE discussion_reports SET status='failed',error=?,updated=? WHERE room_code=? AND uid=?",
        e.message.slice(0, 500),
        Date.now(),
        code,
        uid,
      );
      emitPrivateReportStatus(code, uid, {
        status: "failed",
        error: e.message,
      });
    }
  })();
}
const soloAnalysisLimit = require("express-rate-limit").rateLimit({
  windowMs: 60000,
  limit: 5,
  keyGenerator: (q) => String(q.u.id),
  handler(q, r) {
    const retryAfter = Math.max(1, Math.ceil((q.rateLimit.resetTime - Date.now()) / 1000));
    r.set("Retry-After", String(retryAfter)).status(429).json({
      error: "Analysis limit reached. Your transcript is saved.",
      sessionId: q.params.id || r.locals.sessionId,
      retryAfter,
    });
  },
});
const discussionAnalysisLimit = require("express-rate-limit").rateLimit({
  windowMs: 600000,
  limit: 5,
  message: { error: "Wait before retrying AI analysis." },
});
app.post(
  "/api/solo/transcribe",
  require("express-rate-limit").rateLimit({
    windowMs: 60000,
    limit: 5,
    message: { error: "Wait before retrying transcription." },
  }),
  express.raw({ type: "audio/*", limit: "24mb" }),
  async (q, r) => {
    if (q.get("X-Consent") !== "groq" || !Buffer.isBuffer(q.body))
      return r.status(400).json({ error: "Explicit Groq consent and audio are required." });
    try {
      const text = await coach.transcribeAudio(
        q.body,
        q.get("Content-Type")?.split(";")[0],
        q.query.lang,
      );
      if (!text.trim())
        return r.status(422).json({ error: "No words detected in this recording." });
      r.json({ text });
    } catch (e) {
      r.status(503).json({ error: e.message });
    }
  },
);
app.post("/api/solo/complete", (q, r) => {
  const { topic, category, language, difficulty, transcript, duration } =
    q.body || {};
  if (
    typeof topic !== "string" ||
    !topic.trim() ||
    topic.length > 150 ||
    typeof transcript !== "string" ||
    !transcript.trim() ||
    transcript.length > 1000000 ||
    !Number.isFinite(duration) ||
    duration < 0 ||
    duration > 7200
  )
    return r.status(400).json({ error: "A valid topic, transcript, and recording duration are required." });
  const id = crypto.randomUUID(),
    session = {
      id,
      uid: q.u.id,
      topic: topic.trim(),
      category: String(category || "Speaking practice").slice(0, 60),
      language: ["English", "Hindi", "Hinglish"].includes(language)
        ? language
        : "English",
      difficulty: String(difficulty || "Beginner").slice(0, 30),
      transcript: transcript.trim(),
      duration,
      status: "saved",
      report_id: null,
    };
  run(
    "INSERT INTO solo_sessions(id,uid,topic,category,language,difficulty,transcript,duration,created,status) VALUES(?,?,?,?,?,?,?,?,?,'saved')",
    id,
    session.uid,
    session.topic,
    session.category,
    session.language,
    session.difficulty,
    session.transcript,
    session.duration,
    Date.now(),
  );
  if (q.body.consent !== true)
    return r.json({ sessionId: id, status: "saved", needsConsent: true });
  r.locals.sessionId = id;
  soloAnalysisLimit(q, r, (err) => {
    if (err) return;
    analyzeSoloSession(session)
      .then((result) => r.json(result))
      .catch((e) => r.status(503).json({ error: e.message, sessionId: id }));
  });
});
app.post("/api/solo/sessions/:id/transcript", (q, r) => {
  const text = q.body?.transcript;
  if (typeof text !== "string" || !text.trim() || text.length > 1000000)
    return r.status(400).json({ error: "Enter a transcript under 1,000,000 characters." });
  const session = get(
    "SELECT status FROM solo_sessions WHERE id=? AND uid=?",
    q.params.id,
    q.u.id,
  );
  if (!session) return r.status(404).json({ error: "Practice session unavailable." });
  if (session.status === "analyzing" || session.status === "completed")
    return r.status(409).json({ error: "This session can no longer be edited." });
  run(
    "UPDATE solo_sessions SET transcript=?,status='saved',error=NULL WHERE id=? AND uid=?",
    text.trim(),
    q.params.id,
    q.u.id,
  );
  r.json({ ok: true });
});
app.post(
  "/api/solo/sessions/:id/analyze",
  (q, r, next) => {
    if (q.body?.consent !== true)
      return r.status(400).json({ error: "Consent is required for Gemini analysis." });
    const session = get(
      "SELECT * FROM solo_sessions WHERE id=? AND uid=?",
      q.params.id,
      q.u.id,
    );
    if (!session) return r.status(404).json({ error: "Practice session unavailable." });
    if (session.status === "completed") return r.json({ id: session.report_id });
    if (session.status === "analyzing")
      return r.status(409).json({ error: "Analysis is already in progress." });
    next();
  },
  soloAnalysisLimit,
  async (q, r) => {
    const session = get("SELECT * FROM solo_sessions WHERE id=? AND uid=?", q.params.id, q.u.id);
    if (!session) return r.sendStatus(404);
    try {
      r.json(await analyzeSoloSession(session));
    } catch (e) {
      r.status(503).json({ error: e.message, sessionId: session.id });
    }
  },
);
app.get("/api/solo/sessions/:id", (q, r) => {
  const session = get(
    "SELECT id,topic,category,language,difficulty,transcript,duration,created,status,report_id,error FROM solo_sessions WHERE id=? AND uid=?",
    q.params.id,
    q.u.id,
  );
  if (!session) return r.status(404).json({ error: "Practice session unavailable." });
  r.json(session);
});
app.post(
  "/api/discussions/:code/report",
  discussionAnalysisLimit,
  (q, r) => {
    if (typeof q.body?.consent !== "boolean")
      return r.status(400).json({
        error: "Choose whether to consent to Gemini discussion analysis.",
      });
    const discussion = get(
        "SELECT status FROM discussions WHERE room_code=?",
        q.params.code,
      ),
      participant = get(
        "SELECT 1 AS joined FROM discussion_participants WHERE room_code=? AND uid=?",
        q.params.code,
        q.u.id,
      ),
      turns = get(
        "SELECT COUNT(*) AS count FROM discussion_turns WHERE room_code=? AND participant_id=?",
        q.params.code,
        q.u.id,
      )?.count;
    if (!discussion || !participant)
      return r.status(404).json({ error: "Discussion report unavailable." });
    const current = get(
      "SELECT status,result_id FROM discussion_reports WHERE room_code=? AND uid=?",
      q.params.code,
      q.u.id,
    );
    if (!q.body.consent) {
      if (
        discussion.status === "ended" &&
        ["pending", "processing", "completed"].includes(current?.status)
      )
        return r.status(409).json({
          error: "Report processing has started; consent can no longer be withdrawn.",
        });
      run(
        "INSERT INTO discussion_reports(room_code,uid,status,result_id,error,updated) VALUES(?,?,'declined',NULL,NULL,?) ON CONFLICT(room_code,uid) DO UPDATE SET status='declined',result_id=NULL,error=NULL,updated=excluded.updated",
        q.params.code,
        q.u.id,
        Date.now(),
      );
      return r.json({ status: "declined" });
    }
    if (discussion.status !== "ended") {
      run(
        "INSERT INTO discussion_reports(room_code,uid,status,result_id,error,updated) VALUES(?,?,'consented',NULL,NULL,?) ON CONFLICT(room_code,uid) DO UPDATE SET status='consented',result_id=NULL,error=NULL,updated=excluded.updated",
        q.params.code,
        q.u.id,
        Date.now(),
      );
      return r.json({ status: "consented" });
    }
    if (!turns)
      return r.status(409).json({ error: "You have no speaking turns to review." });
    if (current?.status === "completed" || current?.status === "processing")
      return r.json({ status: current.status, id: current.result_id });
    if (current?.status !== "pending")
      run(
        "INSERT INTO discussion_reports(room_code,uid,status,result_id,error,updated) VALUES(?,?,'pending',NULL,NULL,?) ON CONFLICT(room_code,uid) DO UPDATE SET status='pending',result_id=NULL,error=NULL,updated=excluded.updated",
        q.params.code,
        q.u.id,
        Date.now(),
      );
    processDiscussionReport(q.params.code, q.u.id);
    r.status(202).json({ status: "pending" });
  },
);
app.get("/api/discussions/:code/report", (q, r) => {
  const participant = get(
      "SELECT 1 AS joined FROM discussion_participants WHERE room_code=? AND uid=?",
      q.params.code,
      q.u.id,
    ),
    report = get(
      "SELECT status,result_id,error FROM discussion_reports WHERE room_code=? AND uid=?",
      q.params.code,
      q.u.id,
    );
  if (!participant)
    return r.status(404).json({ error: "Discussion report unavailable." });
  r.json(
    report || {
      status: "not_requested",
      result_id: null,
      error: null,
    },
  );
});
app.get(
  "/api/health/ai",
  require("express-rate-limit").rateLimit({
    windowMs: 60000,
    limit: 3,
    message: { error: "Wait a minute before checking AI services again." },
  }),
  async (q, r) => {
    if (!extra(q.u).admin)
      return r.status(403).json({ error: "Admin access required." });
    let database = { status: "connected" };
    try {
      get("SELECT 1 AS connected");
    } catch {
      database = { status: "failed" };
    }
    const ai = await coach.checkProviders();
    r.json({
      checkedAt: ai.checkedAt,
      backend: { status: "running" },
      database,
      socketIo: {
        status: http.listening ? "connected" : "disconnected",
        clients: io.engine?.clientsCount || 0,
      },
      gemini: ai.gemini,
      groq: ai.groq,
    });
  },
);
// Keep the HttpOnly cookie on the web origin. Only this short-lived
// credential crosses to the separate WebSocket origin.
const tickets = new Map();
const ticketLimit = require("express-rate-limit").rateLimit({
  windowMs: 60000,
  limit: 30,
  keyGenerator: (req) => String(req.u.id),
  message: { error: "Too many room connections. Please wait a minute." },
});
app.post("/api/socket-ticket", ticketLimit, (req, res) => {
  const sid = sessionId(req);
  if (!sid) return res.status(401).json({ error: "Refresh to restore your session." });
  const ticket = crypto.randomBytes(32).toString("hex");
  tickets.set(ticket, { sid, until: Date.now() + 30000 });
  setTimeout(() => tickets.delete(ticket), 30000).unref();
  res.json({ ticket });
});
io.use((socket, next) => {
  const ticket = socket.handshake.auth?.ticket;
  let account;
  if (ticket !== undefined) {
    const entry = tickets.get(ticket);
    tickets.delete(ticket);
    if (entry && entry.until > Date.now())
      account = sessionUser(entry.sid);
  } else {
    account = user(socket.request);
  }
  if (!account) return next(Error("Session expired. Refresh and rejoin."));
  socket.data.account = account;
  next();
});
io.on("connection", (s) => {
  const u = s.data.account;
  s.uid = u.id;
  let room,
    turns = [],
    done = false;
  s.on("join", (code, cb) => {
    if (room || typeof code != "string" || typeof cb != "function") return;
    let x = get("SELECT * FROM rooms WHERE code=?", code);
    const cfg = opts(code);
    const priorParticipant =
      x &&
      get(
        "SELECT 1 AS joined FROM discussion_participants WHERE room_code=? AND uid=?",
        code,
        u.id,
      );
    if (
      !x ||
      (cfg.closed && !priorParticipant) ||
      (!cfg.closed &&
        x.owner !== u.id &&
        (cfg.locked || cfg.solo)) ||
      members(code).length >= (cfg.limit || 6)
    )
      return cb({ error: "Room unavailable or full." });
    room = x;
    s.join(code);
    s.status = {};
    s.name = u.name === "Guest" ? "Guest " + s.id.slice(0, 3) : u.name;
    run(
      "INSERT OR IGNORE INTO discussion_participants(room_code,uid,name,joined) VALUES(?,?,?,?)",
      code,
      u.id,
      s.name,
      Date.now(),
    );
    cb({
      ...roomInfo(x),
      host: x.owner === u.id,
      turn: process.env.TURN_URL
        ? {
            urls: process.env.TURN_URL,
            username: process.env.TURN_USERNAME,
            credential: process.env.TURN_PASSWORD,
          }
        : null,
      people: members(code).map((p) => ({
        id: p.id,
        name: p.name,
        ...p.status,
      })),
      speaker: speakers.get(code) || null,
      turns: all(
        "SELECT * FROM discussion_turns WHERE room_code=? ORDER BY sequence",
        code,
      ).map((turn) => ({
        turnId: turn.turn_id,
        sequence: turn.sequence,
        duration: turn.duration,
        name: turn.participant_name,
        id: turn.socket_id,
        participantId: turn.participant_id,
        time: turn.ended_at,
        startedAt: turn.started_at,
        text:
          turn.corrected_transcript ||
          turn.transcript ||
          "[Transcription pending]",
        transcriptionStatus: turn.transcription_status,
        voice: true,
      })),
    });
    s.to(code).emit("peer", { id: s.id, name: s.name });
  });
  s.on("start-speaking", (cb) => {
    if (!room || done || typeof cb !== "function")
      return cb?.({ error: "Unable to start speaking." });
    const cfg = opts(room.code);
    if (
      !cfg.started ||
      cfg.closed ||
      Date.now() < cfg.started ||
      Date.now() > cfg.started + cfg.minutes * 60000
    )
      return cb({ error: "The discussion is not live." });
    if (room.solo) return cb({ ok: true, speaker: null });
    if (speakers.has(room.code))
      return cb({ error: "Another participant is speaking." });
    const speaker = {
      id: s.id,
      uid: u.id,
      name: s.name,
      startedAt: Date.now(),
    };
    speakers.set(room.code, speaker);
    io.to(room.code).emit("speaker", speaker);
    io.to(room.code).emit("recording:started", {
      participantId: u.id,
      participantName: s.name,
      startedAt: speaker.startedAt,
    });
    cb({ ok: true, speaker });
  });
  s.on("stop-speaking", (cb) => {
    if (!room || speakers.get(room.code)?.id !== s.id)
      return cb?.({ error: "You do not hold the speaking turn." });
    const token = crypto.randomBytes(18).toString("hex"),
      saved = persistSpeakingTurn(
        room.code,
        speakers.get(room.code),
        "pending",
      );
    reviewTokens.set(token, {
      id: s.id,
      code: room.code,
      uid: u.id,
      turnId: saved.turn_id,
      expires: Date.now() + 86400000,
    });
    releaseSpeaker(room.code, s.id);
    io.to(room.code).emit("recording:stopped", {
      turnId: saved.turn_id,
      participantId: u.id,
      endedAt: saved.ended_at,
    });
    cb?.({
      ok: true,
      token,
      turnId: saved.turn_id,
      sequence: saved.sequence,
    });
  });
  s.on("end-discussion", (cb) => {
    if (!room || typeof cb !== "function")
      return cb?.({ error: "Unable to end this discussion." });
    if (room.owner !== u.id)
      return cb({ error: "Only the host can end this discussion." });
    if (speakers.has(room.code))
      return cb({ error: "The active speaker must stop and review first." });
    const cfg = opts(room.code);
    if (!cfg.closed && !cfg.started)
      return cb({ error: "Start the discussion before ending it." });
    if (!cfg.closed) {
      update(room.code, { closed: true });
      run(
        "UPDATE discussions SET ended=?,status='ended' WHERE room_code=?",
        Date.now(),
        room.code,
      );
      for (const request of all(
        "SELECT uid FROM discussion_reports WHERE room_code=? AND status='consented'",
        room.code,
      )) {
        const count = get(
          "SELECT COUNT(*) AS count FROM discussion_turns WHERE room_code=? AND participant_id=?",
          room.code,
          request.uid,
        ).count;
        run(
          "UPDATE discussion_reports SET status=?,error=?,updated=? WHERE room_code=? AND uid=? AND status='consented'",
          count ? "pending" : "no_turns",
          count ? null : "No speaking turns are available for a report.",
          Date.now(),
          room.code,
          request.uid,
        );
        if (count) processDiscussionReport(room.code, request.uid);
      }
      io.to(room.code).emit("settings", opts(room.code));
      io.to(room.code).emit("discussion:ended");
    }
    cb({ ok: true });
  });
  s.on("chat", (text) => {
    if (
      room &&
      !done &&
      !opts(room.code).closed &&
      typeof text === "string" &&
      text.trim()
    )
      io.to(room.code).emit("chat", {
        name: s.name,
        text: text.trim().slice(0, 500),
      });
  });
  s.on("status", (data) => {
    if (!room || opts(room.code).closed || !data) return;
    s.status = {
      ready: !!data.ready,
      hand: !!data.hand,
      reaction: String(data.reaction || "").slice(0, 6),
    };
    io.to(room.code).emit("status", { id: s.id, ...s.status });
  });
  s.on("host", (action, id) => {
    if (!room || room.owner !== u.id) return;
    const cfg = opts(room.code);
    if (cfg.closed) return;
    if (action === "remove" && id !== s.id)
      members(room.code)
        .find((p) => p.id === id)
        ?.disconnect();
    if (action === "lock") update(room.code, { locked: !cfg.locked });
    if (action === "start" && !cfg.started) {
      update(room.code, { started: Date.now() + cfg.prep * 1000 });
      run(
        "UPDATE discussions SET started=?,status='live' WHERE room_code=?",
        Date.now() + cfg.prep * 1000,
        room.code,
      );
    }
    io.to(room.code).emit("settings", opts(room.code));
  });
  s.on("signal", (payload) => {
    const { id, data } = payload || {};
    if (/\r?\nm=audio\s/.test(data?.description?.sdp || "")) return;
    if (room && members(room.code).some((p) => p.id === id))
      io.to(id).emit("signal", { id: s.id, data });
  });
  for (const event of ["frame", "pcm"])
    s.on(event, (data) => {
      if (!room || done || opts(room.code).closed) return;
      if (
        event === "pcm"
          ? !room.solo &&
            speakers.get(room.code)?.id === s.id &&
            Buffer.isBuffer(data) &&
            data.length === 8192
          : typeof data === "string" &&
            data.startsWith("data:image/jpeg;base64,") &&
            data.length < 90000
      )
        io.to(room.code).emit(event, s.id, data);
    });
  s.on("say", (data, cb) => {
    if (!room || done || !data || typeof data.text != "string" || !data.text.trim())
      return cb?.({ error: "A completed speaking turn is required." });
    const cfg = opts(room.code);
    if (
      !cfg.started ||
      cfg.closed ||
      Date.now() < cfg.started ||
      Date.now() > cfg.started + cfg.minutes * 60000
    )
      return cb?.({ error: "The discussion is not live." });
    let review = reviewTokens.get(data.turnToken);
    if (review?.expires < Date.now()) {
      reviewTokens.delete(data.turnToken);
      review = null;
    }
    if (
      !room.solo &&
      (!review ||
        review.id !== s.id ||
        review.code !== room.code ||
        review.uid !== u.id ||
        review.expires < Date.now())
    )
      return cb?.({ error: "Stop and review your speaking turn first." });
    let turn;
    if (review) {
      const saved = get(
        "SELECT * FROM discussion_turns WHERE turn_id=? AND participant_id=? AND room_code=?",
        review.turnId,
        u.id,
        room.code,
      );
      if (!saved || saved.transcription_status === "completed")
        return cb?.({ error: "This speaking turn has already been submitted." });
      const text = data.text.trim().slice(0, 1500);
      run(
        "UPDATE discussion_turns SET transcript=?,transcription_status='completed',processing_status='ready',error=NULL WHERE turn_id=? AND participant_id=?",
        text,
        review.turnId,
        u.id,
      );
      turn = {
        turnId: review.turnId,
        sequence: saved.sequence,
        duration: saved.duration,
        name: saved.participant_name,
        id: saved.socket_id,
        participantId: u.id,
        time: saved.ended_at,
        startedAt: saved.started_at,
        text,
        voice: !!data.voice,
      };
      reviewTokens.delete(data.turnToken);
      processDiscussionReport(room.code, u.id);
    } else {
      turn = {
        duration: Math.max(0, Math.min(3600, Number(data.duration) || 0)),
        name: s.name,
        id: s.id,
        participantId: u.id,
        time: Date.now(),
        text: data.text.trim().slice(0, 50000),
        voice: !!data.voice,
      };
    }
    for (let p of members(room.code)) p.emit("turn", turn);
    cb?.({ ok: true });
  });
  s.onAnyOutgoing((event, data) => {
    if (event === "turn" && turns.length < 1000) turns.push(data);
  });
  s.on("finish", (ideas, cb) => {
    if (!room || done || typeof cb != "function") return;
    if (speakers.get(room.code)?.id === s.id)
      return cb({ error: "Stop and review your speaking turn first." });
    done = true;
    let result = analyze(room, turns, s.id, String(ideas).slice(0, 1500));
    if (result.n)
      result.id = run(
        "INSERT INTO results(uid,report) VALUES(?,?)",
        u.id,
        JSON.stringify(result),
      ).lastInsertRowid;
    cb(result);
  });
  s.on("disconnect", () => {
    if (room) {
      run(
        "UPDATE discussion_participants SET left_at=? WHERE room_code=? AND uid=?",
        Date.now(),
        room.code,
        u.id,
      );
      for (const [token, review] of reviewTokens)
        if (review.id === s.id) reviewTokens.delete(token);
      releaseSpeaker(room.code, s.id, true);
      s.to(room.code).emit("gone", s.id);
      const code = room.code;
      setTimeout(() => {
        if (!members(code).length) {
          run("DELETE FROM rooms WHERE code=?", code);
          run("DELETE FROM settings WHERE code=?", code);
        }
      }, 600000).unref();
    }
  });
});
const turnUploadLimit = require("express-rate-limit").rateLimit({
  windowMs: 60000,
  limit: 5,
  message: { error: "Please wait before retrying this recording." },
});
app.post(
  "/api/turns/transcribe",
  turnUploadLimit,
  express.raw({ type: "audio/*", limit: "24mb" }),
  async (q, r) => {
    const review = reviewTokens.get(q.query.token),
      contentType = q.get("Content-Type")?.split(";")[0];
    if (
      q.get("X-Consent") !== "groq" ||
      !Buffer.isBuffer(q.body) ||
      !review ||
      review.expires < Date.now() ||
      review.uid !== q.u.id ||
      review.code !== q.query.room
    )
      return r.status(403).json({
        error: "Valid speaking permission and explicit Groq consent are required.",
      });
    const turn = get(
      "SELECT * FROM discussion_turns WHERE turn_id=? AND participant_id=? AND room_code=?",
      review.turnId,
      q.u.id,
      review.code,
    );
    if (!turn)
      return r.status(404).json({ error: "Speaking turn is unavailable." });
    if (turn.transcription_status === "completed")
      return r.status(409).json({ error: "This turn was already transcribed." });
    run(
      "UPDATE discussion_turns SET transcription_status='processing',processing_status='transcribing',error=NULL WHERE turn_id=?",
      review.turnId,
    );
    io.to(review.code).emit("transcription:pending", {
      turnId: review.turnId,
      participantId: q.u.id,
    });
    try {
      const text = await coach.transcribeAudio(
        q.body,
        contentType,
        q.query.lang,
      );
      if (!text.trim()) {
        run(
          "UPDATE discussion_turns SET transcription_status='failed',processing_status='incomplete',error=? WHERE turn_id=?",
          "No words detected. Add or correct the transcript to preserve this turn.",
          review.turnId,
        );
        io.to(review.code).emit("transcription:failed", {
          turnId: review.turnId,
          participantId: q.u.id,
          error: "No words detected.",
        });
        return r.status(422).json({ error: "No words detected in this recording." });
      }
      run(
        "UPDATE discussion_turns SET transcript=?,transcription_status='completed',processing_status='ready',error=NULL WHERE turn_id=?",
        text.slice(0, 50000),
        review.turnId,
      );
      processDiscussionReport(review.code, q.u.id);
      const completed = {
        turnId: turn.turn_id,
        sequence: turn.sequence,
        duration: turn.duration,
        name: turn.participant_name,
        id: turn.socket_id,
        participantId: q.u.id,
        time: turn.ended_at,
        startedAt: turn.started_at,
        text: text.slice(0, 50000),
        transcriptionStatus: "completed",
        voice: true,
      };
      io.to(review.code).emit("turn", completed);
      io.to(review.code).emit("transcription:completed", {
        turnId: review.turnId,
        participantId: q.u.id,
      });
      r.json({ text, turnId: review.turnId });
    } catch (e) {
      run(
        "UPDATE discussion_turns SET transcription_status='failed',processing_status='incomplete',error=? WHERE turn_id=?",
        e.message.slice(0, 300),
        review.turnId,
      );
      io.to(review.code).emit("transcription:failed", {
        turnId: review.turnId,
        participantId: q.u.id,
        error: e.message,
      });
      r.status(503).json({ error: e.message, turnId: review.turnId });
    }
  },
);
app.post("/api/turns/:id/correct", (q, r) => {
  const text = q.body?.text;
  if (typeof text !== "string" || !text.trim() || text.length > 50000)
    return r.status(400).json({ error: "Enter a transcript under 50,000 characters." });
  const turn = get(
    "SELECT * FROM discussion_turns WHERE turn_id=? AND participant_id=?",
    q.params.id,
    q.u.id,
  );
  if (!turn) return r.status(404).json({ error: "Speaking turn unavailable." });
  run(
    "UPDATE discussion_turns SET corrected_transcript=?,processing_status='ready',error=NULL WHERE turn_id=? AND participant_id=?",
    text.trim(),
    q.params.id,
    q.u.id,
  );
  processDiscussionReport(turn.room_code, q.u.id);
  const updated = {
    turnId: turn.turn_id,
    sequence: turn.sequence,
    duration: turn.duration,
    name: turn.participant_name,
    id: turn.socket_id,
    participantId: q.u.id,
    time: turn.ended_at,
    startedAt: turn.started_at,
    text: text.trim(),
    transcriptionStatus: turn.transcription_status,
    voice: true,
  };
  io.to(turn.room_code).emit("turn", updated);
  r.json({ ok: true });
});
app.get("/api/turns/:id", (q, r) => {
  const turn = get(
    "SELECT turn_id,room_code,sequence,participant_id,participant_name,started_at,ended_at,duration,transcript,corrected_transcript,language,transcription_status,processing_status,analysis,analysis_status,error FROM discussion_turns WHERE turn_id=? AND participant_id=?",
    q.params.id,
    q.u.id,
  );
  if (!turn) return r.status(404).json({ error: "Speaking turn unavailable." });
  r.json(turn);
});
app.delete("/api/rooms/:code", (q, r) => {
  run("DELETE FROM rooms WHERE owner=? AND code=?", q.u.id, q.params.code);
  r.json({});
});
app.use((err, q, r, next) =>
  r
    .status(err.status || 500)
    .json({ error: "Request failed. Check input and try again." }),
);
const PORT = process.env.PORT || 3000;

http.listen(PORT, "0.0.0.0", () => {
  console.log("GD SABHA SERVER STARTED");
  console.log(`Website: http://localhost:${PORT}`);
  console.log("Backend: Running");
  console.log("Database: Connected");
  console.log("Socket.IO: Ready");
  console.log("Gemini API: " + (process.env.GEMINI_API_KEY ? "Configured" : "Missing"));
  console.log("Groq API: " + (process.env.GROQ_API_KEY ? "Configured" : "Missing"));
});
