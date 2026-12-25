const crypto = require("crypto");
module.exports = function (app, db, get, run, all, io) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS profile(uid PRIMARY KEY,value);CREATE TABLE IF NOT EXISTS recovery(token PRIMARY KEY,uid,expires);CREATE TABLE IF NOT EXISTS flags(id INTEGER PRIMARY KEY,uid,message);CREATE TABLE IF NOT EXISTS notices(value)",
  );
  const admin = (u) => !!u.email && String(u.id) === process.env.ADMIN_USER_ID;
  const profile = (u) =>
    JSON.parse(
      get("SELECT value FROM profile WHERE uid=?", u.id)?.value || "{}",
    );
  app.post("/api/profile", (q, r) => {
    const { name, bookmarks, language, college, level, goal } = q.body;
    if (typeof name === "string" && name.trim())
      run(
        "UPDATE users SET name=? WHERE id=?",
        name.trim().slice(0, 30),
        q.u.id,
      );
    run(
      "INSERT OR REPLACE INTO profile VALUES (?,?)",
      q.u.id,
      JSON.stringify({
        bookmarks: Array.isArray(bookmarks)
          ? bookmarks.filter(Number.isInteger).slice(0, 150)
          : [],
        language: String(language).slice(0, 10),
        college: String(college || "").slice(0, 100),
        level,
        goal: Number(goal) || 3,
      }),
    );
    r.json({});
  });
  app.delete("/api/me", (q, r) => {
    const id = q.u.id;
    for (const table of ["profile", "sessions", "results", "recovery", "flags"])
      run("DELETE FROM " + table + " WHERE uid=?", id);
    run("DELETE FROM rooms WHERE owner=?", id);
    run("DELETE FROM users WHERE id=?", id);
    for (const s of io.sockets.sockets.values())
      if (s.uid === id) s.disconnect();
    r.clearCookie("sid").json({});
  });
  app.post("/api/flag", (q, r) => {
    run(
      "INSERT INTO flags(uid,message) VALUES(?,?)",
      q.u.id,
      String(q.body.message).slice(0, 500),
    );
    r.json({});
  });
  app.all("/api/admin", (q, r) => {
    if (!admin(q.u))
      return r.status(403).json({ error: "Admin access required" });
    if (q.method === "POST") {
      const { code, notice, flag } = q.body;
      if (code) {
        run("DELETE FROM rooms WHERE code=?", code);
        io.in(code).disconnectSockets();
      }
      if (typeof notice === "string") {
        run("DELETE FROM notices");
        run("INSERT INTO notices VALUES(?)", notice.slice(0, 240));
      }
      if (flag) run("DELETE FROM flags WHERE id=?", flag);
    }
    r.json({
      users: get("SELECT count(*) n FROM users WHERE email IS NOT NULL").n,
      reports: get("SELECT count(*) n FROM results").n,
      rooms: all("SELECT code,topic FROM rooms WHERE hidden=0"),
      flags: all("SELECT * FROM flags"),
    });
  });
  const digest = (t) => crypto.createHash("sha256").update(t).digest("hex");
  app.post(
    "/api/recover",
    require("express-rate-limit").rateLimit({ windowMs: 600000, limit: 6 }),
    async (q, r) => {
      const { token, password, email } = q.body;
      if (typeof token === "string") {
        const row = get(
          "SELECT * FROM recovery WHERE token=? AND expires>?",
          digest(token),
          Date.now(),
        );
        if (!row || typeof password !== "string" || password.length < 8)
          return r.status(400).json({ error: "Invalid link or password." });
        const salt = crypto.randomBytes(16).toString("hex");
        run(
          "UPDATE users SET hash=? WHERE id=?",
          salt + "." + crypto.scryptSync(password, salt, 64).toString("hex"),
          row.uid,
        );
        run("DELETE FROM recovery WHERE uid=?", row.uid);
        run("DELETE FROM sessions WHERE uid=?", row.uid);
        return r.json({});
      }
      if (!process.env.SMTP_URL || !process.env.SMTP_FROM)
        return r
          .status(503)
          .json({ error: "Recovery requires SMTP configuration." });
      const u = get(
        "SELECT id,email FROM users WHERE email=?",
        String(email).toLowerCase(),
      );
      if (u) {
        const t = crypto.randomBytes(32).toString("hex");
        run(
          "INSERT INTO recovery VALUES(?,?,?)",
          digest(t),
          u.id,
          Date.now() + 900000,
        );
        try {
          await require("nodemailer")
            .createTransport(process.env.SMTP_URL)
            .sendMail({
              from: process.env.SMTP_FROM,
              to: u.email,
              subject: "Reset GD Sabha password",
              text:
                "Open within 15 minutes " +
                process.env.APP_URL +
                "/#reset/" +
                t,
            });
        } catch {
          return r.status(503).json({ error: "Mail delivery unavailable." });
        }
      }
      r.json({});
    },
  );
  return (u) => ({
    admin: admin(u),
    profile: profile(u),
    uid: u.id,
    notice: get("SELECT value FROM notices")?.value,
    groq: !!process.env.GROQ_API_KEY,
  });
};
