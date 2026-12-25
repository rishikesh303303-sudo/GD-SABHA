import React, { useState, useEffect } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Sparkles,
  Plus,
  Hash,
  Radio,
  Mic,
  Library,
  Bookmark,
  LogIn,
} from "lucide-react";
import { useApp, Form, Select, go, api, languages, notify } from "./shared";
import { topics, styles } from "./topics";
function Card({ topic, save }) {
  const [category, title, hint] = topic,
    i = topics.indexOf(topic),
    [img, bg, tag, fg] = styles[i % 3];
  const { me, refresh } = useApp(),
    saved = me.profile.bookmarks || [];
  async function toggle() {
    await api("profile", {
      ...me.profile,
      bookmarks: saved.includes(i)
        ? saved.filter((x) => x !== i)
        : [...saved, i],
    });
    await refresh();
  }
  return (
    <div className="stack">
      <button
        className="panel topic"
        style={{ "--bg": bg, "--tag": tag, "--fg": fg }}
        onClick={() => go("rooms/" + i)}
      >
        <span className="badge">{category}</span>
        <img alt="" src={"/assets/" + img + ".png"} />
        <h3>{title}</h3>
        <span className="row">
          Start discussion <ArrowUpRight />
        </span>
      </button>
      {save && (
        <div className="row between">
          <small>{hint}</small>
          <button aria-label="Bookmark" onClick={toggle}>
            <Bookmark fill={saved.includes(i) ? "currentColor" : "none"} />
          </button>
        </div>
      )}
    </div>
  );
}
export function Home() {
  return (
    <>
      <section className="hero panel">
        <img src="/assets/mic.png" alt="" />
        <span className="badge">
          <Sparkles /> AI-powered GD practice
        </span>
        <h1>
          Speak. Practice. <em>Grow.</em>
        </h1>
        <p>
          Join live group discussions, get personalized feedback and build
          confidence with every session.
        </p>
        <div className="row">
          <a href="#rooms" className="primary">
            Start practice <ArrowRight />
          </a>
          <a href="#topics" className="secondary">
            <Library /> Browse topics
          </a>
        </div>
      </section>
      <div className="row heading between">
        <h2>Popular topics</h2>
        <a className="link" href="#topics">
          View all topics <ArrowRight />
        </a>
      </div>
      <div className="grid">
        {topics.slice(0, 3).map((t) => (
          <Card key={t[1]} topic={t} />
        ))}
      </div>
      <h2 className="heading">How it works</h2>
      <div className="grid">
        {[
          [
            Radio,
            "Choose a room",
            "Host a discussion or join friends with a code.",
          ],
          [
            Mic,
            "Share your view",
            "Speak in English, Hindi or Hinglish and review your transcript.",
          ],
          [
            Sparkles,
            "Review your words",
            "Compare turns with suggested revisions and learn why they help.",
          ],
        ].map(([Icon, h, p]) => (
          <article className="panel stack" key={h}>
            <span className="badge">
              <Icon />
            </span>
            <h3>{h}</h3>
            <small>{p}</small>
          </article>
        ))}
      </div>
      <div className="panel heading row mobile between">
        <div>
          <h2>Practicing on your own?</h2>
          <p>
            Prepare for a placement interview or try a debate with the AI coach.
          </p>
        </div>
        <a className="primary" href="#practice">
          Solo practice <ArrowRight />
        </a>
      </div>
    </>
  );
}
export function Topics() {
  const { me } = useApp(),
    [query, set] = useState(""),
    [category, choose] = useState("All categories"),
    [saved, only] = useState(false);
  const list = topics.filter(
    ([c, t], i) =>
      (!saved || me.profile.bookmarks?.includes(i)) &&
      (category === "All categories" || category === c) &&
      t.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <h1>Topic library</h1>
      <div className="row filters heading">
        <input
          type="search"
          style={{ flex: 1 }}
          onChange={(e) => set(e.target.value)}
          placeholder={"Search " + topics.length + " topics"}
        />
        <Select
          items={["All categories", ...new Set(topics.map((t) => t[0]))]}
          onChange={(e) => choose(e.target.value)}
        />
        <label className="row">
          <input
            type="checkbox"
            checked={saved}
            onChange={(e) => only(!saved)}
          />
          Saved
        </label>
      </div>
      <div className="grid">
        {list.length ? (
          list.map((t) => <Card topic={t} key={t[1]} />)
        ) : (
          <p>No matching topics.</p>
        )}
      </div>
    </>
  );
}
export function Rooms() {
  const { me, page, id } = useApp(),
    solo = page === "practice-room",
    t = topics[Number(id)];
  const [mode, choose] = useState(solo || t ? "create" : ""),
    [rooms, set] = useState([]);
  useEffect(() => {
    if (solo) return;
    const load = () => api("rooms").then(set);
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);
  async function create(d) {
    const { code } = await api("rooms", {
      ...d,
      hidden: solo || !!d.hidden,
      solo,
      category: d.mode || t?.[0] || "General",
    });
    go("room/" + code);
  }
  async function join(d) {
    const code = d.code.trim().split("/").pop().toUpperCase();
    if (!/^[0-9A-F]{8}$/.test(code))
      throw Error("Enter an eight-character code or room link.");
    go("room/" + code);
  }
  return (
    <>
      <h1>{solo ? "AI practice" : "Discussion rooms"}</h1>
      <p>
        {solo
          ? "Practice privately and choose when to send a turn to Gemini."
          : "Practice solo or bring up to five other speakers."}
      </p>
      {!mode && (
        <div className="choices">
          {[
            [
              Plus,
              "Host",
              "Create room",
              "Choose a topic and decide who can join. Share the room code to invite friends.",
              "create",
            ],
            [
              Hash,
              "Participant",
              "Join room",
              "Enter your eight-character room code or paste an invitation link.",
              "join",
            ],
          ].map(([Icon, role, title, body, key]) => (
            <article key={key} className="panel stack">
              <span className="badge">
                <Icon />
                {role}
              </span>
              <h2>{title}</h2>
              <p>{body}</p>
              <button
                className={key === "create" ? "primary" : "secondary"}
                onClick={() => choose(key)}
              >
                <Icon />
                {title}
              </button>
            </article>
          ))}
        </div>
      )}
      {mode && (
        <section className="panel stack narrow">
          <div className="row between">
            <h2>
              {mode === "create"
                ? solo
                  ? "Set up your session"
                  : "Create room"
                : "Join room"}
            </h2>
            {!solo && <button onClick={() => choose("")}>Back</button>}
          </div>
          {mode === "join" ? (
            <Form label="Join room" submit={join}>
              <input
                name="code"
                required
                placeholder="Code or invitation link"
              />
            </Form>
          ) : (
            <Form label="Enter lobby" submit={create}>
              {solo && (
                <>
                  <Select
                    name="mode"
                    items={[
                      "Debate",
                      "Interview",
                      "Extempore",
                      "Vocabulary",
                      "Grammar",
                      "Presentation",
                      "Placement GD",
                    ]}
                  />
                  <small>
                    {me.ai
                      ? "Gemini is configured."
                      : "AI partner requires GEMINI_API_KEY. Solo recording and basic feedback still work."}
                  </small>
                </>
              )}
              <label>
                Topic
                <input
                  name="topic"
                  required
                  maxLength={150}
                  placeholder="What would you like to discuss?"
                  defaultValue={t?.[1] || (solo ? topics[0][1] : "")}
                />
              </label>
              {t && <small>{t[2]}</small>}
              <div className="fields">
                <label>
                  Language
                  <Select
                    name="lang"
                    items={languages}
                    defaultValue={me.profile.language}
                  />
                </label>
                <label>
                  Level
                  <Select
                    name="difficulty"
                    items={["Beginner", "Intermediate", "Advanced"]}
                  />
                </label>
                <label>
                  Minutes
                  <input
                    type="number"
                    min={1}
                    max={60}
                    name="minutes"
                    defaultValue={10}
                  />
                </label>
                <label>
                  Prep seconds
                  <input
                    type="number"
                    name="prep"
                    min={0}
                    max={120}
                    defaultValue={0}
                  />
                </label>
              </div>
              {!solo && (
                <>
                  <label className="row between">
                    Participant limit
                    <Select name="limit" items={[6, 5, 4, 3, 2]} />
                  </label>
                  <label className="row between">
                    Private room
                    <input type="checkbox" name="hidden" />
                  </label>
                </>
              )}
            </Form>
          )}
        </section>
      )}
      {!solo && (
        <>
          <h2 className="heading">Public rooms</h2>
          <section className="rooms">
            {rooms.map((r) => (
              <article className="panel row between" key={r.code}>
                <div>
                  <h3>{r.topic}</h3>
                  <small>
                    {r.count}/{r.limit} participants · {r.lang} · {r.difficulty}{" "}
                    · {r.minutes} min
                  </small>
                </div>
                {r.locked ? (
                  "Locked"
                ) : r.count >= r.limit ? (
                  "Full"
                ) : (
                  <a className="secondary" href={"#room/" + r.code}>
                    Join room <LogIn />
                  </a>
                )}
              </article>
            ))}
            {!rooms.length && (
              <article className="panel row">
                <Radio /> No public rooms yet. Start the first discussion.
              </article>
            )}
          </section>
        </>
      )}
    </>
  );
}
