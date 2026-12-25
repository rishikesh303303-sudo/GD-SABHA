import React, { useState } from "react";
import { ArrowRight, Printer, Download, Sparkles } from "lucide-react";
import { useApp, api, download, languages, Select, notify } from "./shared";
const skills = [
  "Communication clarity",
  "Content relevance",
  "Logical reasoning",
  "Listening & response",
  "Participation & teamwork",
  "Speaking fluency",
];
export function Progress() {
  const { me } = useApp(),
    h = me.history,
    { streak, recent, average, xp, badge } = me.progress;
  return (
    <div className="stack">
      <h1>My progress</h1>
      <p>
        {me.email
          ? "Welcome back, " + me.name
          : "Guest history is tied to this session. Register to keep your progress."}
      </p>
      <div className="grid">
        {[
          [h.length, "Scored sessions"],
          [
            h.length
              ? average +
                "/100"
              : "—",
            "Average score",
          ],
          [streak + " days", "Practice streak"],
        ].map(([v, t]) => (
          <div key={t} className="panel">
            <h2>
              <em>{v}</em>
            </h2>
            <small>{t}</small>
          </div>
        ))}
      </div>
      <section className="panel stack">
        <h3>
          Last 7 days · {recent} of {me.profile.goal || 3} sessions
        </h3>
        <progress value={recent} max={me.profile.goal || 3} />
        <span>
          {xp} XP ·{" "}
          {badge || "Complete a discussion to earn 20 XP"}
        </span>
        {h.length > 0 && (
          <>
            <h3>Recent scores</h3>
            <div className="chart">
              {h
                .slice(0, 10)
                .reverse()
                .map((r) => (
                  <a
                    key={r.id}
                    title={r.topic}
                    href={"#report/" + r.id}
                    style={{ height: Math.max(15, r.total) + "%" }}
                  >
                    {r.total}
                  </a>
                ))}
            </div>
            <p>Next practice · {h[0].tip}</p>
          </>
        )}
        <a className="primary" href="#rooms">
          Start practice <ArrowRight />
        </a>
      </section>
      {h.map((r, i) => (
        <a className="row panel between" key={r.id} href={"#report/" + r.id}>
          <div>
            <h3>{r.topic}</h3>
            <small>
              {new Date(r.date).toLocaleString()} · {r.n} words
            </small>
          </div>
          <h2>
            <em>{r.total}/100</em>
          </h2>
        </a>
      ))}
    </div>
  );
}
function Coach({ r, index, language }) {
  const { me, refresh } = useApp(),
    [busy, set] = useState(false),
    [error, fail] = useState("");
  const answer = r.coaching?.[language + index];
  async function ask() {
    set(true);
    fail("");
    try {
      await api("coach", { consent: true, id: r.id, index, language });
      await refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <div className="stack">
      {answer ? (
        <div className="ai">
          <b>Gemini · {language}</b>
          <p>{answer}</p>
        </div>
      ) : !me.ai ? (
        <small>Add GEMINI_API_KEY on the server for contextual feedback.</small>
      ) : (
        <>
          <small>
            {index < 0
              ? "Sends your topic, personal transcript and planned ideas to Gemini."
              : "Sends this turn, your previous turn and the topic to Gemini."}{" "}
            AI can make mistakes.
          </small>
          <button className="primary" disabled={busy} onClick={ask}>
            <Sparkles />
            {busy
              ? "Analyzing…"
              : index < 0
                ? "Get Gemini review & 7-day plan"
                : "Explain with Gemini"}
          </button>
          {error && <small className="error">{error}</small>}
        </>
      )}
    </div>
  );
}
export function Report() {
  const { me, id } = useApp(),
    [lang, choose] = useState(me.profile.language || "English");
  const r = me.history.find((x) => x.id === Number(id));
  if (!r) return <a href="#progress">Go to my reports</a>;
  const low = r.low;
  return (
    <div className="stack">
      <div className="row between controls actionsBar">
        <a className="link" href="#progress">
          ← My progress
        </a>
        <button
          onClick={() => {
            document
              .querySelectorAll("details")
              .forEach((x) => (x.open = true));
            window.print();
          }}
        >
          <Printer />
          Print / Save PDF
        </button>
        <button
          onClick={() =>
            download("transcript.txt", r.lines.map((x) => x.text).join("\n"))
          }
        >
          <Download />
          Transcript
        </button>
      </div>
      <h2>{r.topic}</h2>
      <div className="panel row mobile metrics">
        <div className="ring" style={{ "--score": r.total + "%" }}>
          <b>{r.total}/100</b>
        </div>
        <div>
          <span className="badge">Practice goal · {skills[low]}</span>
          <p>{r.tip}</p>
          <small>
            {r.n} words · {r.turns} turns · {r.fillers} possible fillers{" "}
            {r.wpm
              ? " · " + r.seconds + "s recorded · ~" + r.wpm + " words/min"
              : ""}
          </small>
        </div>
      </div>
      {r.evaluation && (
        <section className="panel stack">
          <h2>Private AI evaluation</h2>
          <p>{r.evaluation.summary}</p>
          {r.evaluation.isGroup && (
            <small>
              This report evaluates only your turns; no other participant&apos;s
              transcript was shared for this analysis.
            </small>
          )}
          <div className="split">
            <div>
              <h3>Strengths</h3>
              <ul>
                {r.evaluation.strengths.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Areas to improve</h3>
              <ul>
                {r.evaluation.improvements.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
          <h3>Topic relevance · {r.evaluation.relevance.classification}</h3>
          {r.evaluation.relevance.evidence.map((item, i) => (
            <div className="sample" key={i}>
              <b>{item.statement}</b>
              <p>{item.why}</p>
              <small>{item.connection}</small>
              {item.improvedStatement && <p>{item.improvedStatement}</p>}
              {item.hypotheticalExample && (
                <small>Hypothetical example: {item.hypotheticalExample}</small>
              )}
            </div>
          ))}
          <h3>Argument and evidence</h3>
          <p>{r.evaluation.argumentAnalysis.conclusion}</p>
          {[
            ["Argument strengths", r.evaluation.argumentAnalysis.strengths],
            ["Potential gaps", r.evaluation.argumentAnalysis.weaknesses],
            ["Evidence to consider", r.evaluation.argumentAnalysis.missingEvidence],
            ["Possible counterarguments", r.evaluation.argumentAnalysis.counterarguments],
            ["Missing topic points", r.evaluation.relevance.missingPoints],
          ].map(([title, items]) =>
            items.length ? (
              <div key={title}>
                <b>{title}</b>
                <ul>
                  {items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          {!!r.evaluation.grammar.length && (
            <>
              <h3>Grammar and phrasing</h3>
              {r.evaluation.grammar.map((item, i) => (
                <div className="sample" key={i}>
                  <b>
                    {item.original} → {item.corrected}
                  </b>
                  <p>{item.explanation}</p>
                </div>
              ))}
            </>
          )}
          {!!r.evaluation.vocabulary.suggestions.length && (
            <>
              <h3>Vocabulary</h3>
              {r.evaluation.vocabulary.suggestions.map((item, i) => (
                <p key={i}>
                  {item.used} → {item.alternative}
                </p>
              ))}
            </>
          )}
          <div className="sample better">
            <b>Improved answer</b>
            <p>{r.evaluation.improvedAnswer}</p>
          </div>
          <h3>Seven-day practice plan</h3>
          <ul>
            {r.evaluation.improvementPlan.areas.map((area, i) => (
              <li key={i}>{area}</li>
            ))}
          </ul>
          <ol>
            {r.evaluation.improvementPlan.sevenDay.map((item, i) => (
              <li key={i}>
                Day {item.day}: {item.exercise}
              </li>
            ))}
          </ol>
          <small>AI feedback may be inaccurate; review it critically.</small>
        </section>
      )}
      <section className="panel stack review">
        <div className="row between mobile">
          <h2>Speaking coach</h2>
          <Select
            aria-label="Feedback language"
            items={languages}
            value={lang}
            onChange={(e) => choose(e.target.value)}
          />
        </div>
        <Coach r={r} index={-1} language={lang} />
        <small>
          Last {r.lines.length} personal turns. Instant suggestions use common
          grammar patterns. Check the transcript before practicing.
        </small>
        {r.lines.map((x, i) => (
          <details key={i} open={!!r.discussionCode || i === 0}>
            <summary>
              {r.discussionCode ? "Turn " + (i + 1) : x.voice ? "Spoken" : "Typed"} · {x.text.slice(0, 80)}
            </summary>
            <div className="stack">
              <div className="choices">
                <div className="sample">
                  <b>You said</b>
                  <p>{x.text}</p>
                </div>
                <div className="sample better">
                  <b>Try saying</b>
                  <p>{x.better || "Start with your position."}</p>
                </div>
              </div>
              {x.changes.map((c, j) => (
                <div key={j}>
                  <b>
                    {c.from} → {c.to || "Pause"}
                  </b>
                  <p>{c.why}</p>
                </div>
              ))}
              <p>{x.next}</p>
              <Coach r={r} index={i} language={lang} />
            </div>
          </details>
        ))}
      </section>
      <div className="split">
        <section className="panel stack">
          <h2>Skill breakdown</h2>
          <Radar scores={r.scores} />
          {skills.map((s, i) => (
            <div key={s}>
              <div className="row between">
                {s}
                <b>{r.scores[i] ?? "N/A"}</b>
              </div>
              {r.scores[i] != null && (
                <progress max={100} value={r.scores[i]} />
              )}
            </div>
          ))}
          <small>
            Rough estimates from word count, keywords, reasoning markers, turns,
            fillers and repetition. Missing dimensions are excluded. These
            scores cannot measure pronunciation or attention. English works
            best.
          </small>
        </section>
        <section className="panel stack">
          <h2>Idea expression</h2>
          {r.expressed.length ? (
            r.expressed.map((x, i) => (
              <div key={i}>
                {x.idea}
                <p>{x.covered ? "Keyword match" : "No keyword match"}</p>
              </div>
            ))
          ) : (
            <small>Add planned ideas before your next discussion.</small>
          )}
          <h3>Discussion signals</h3>
          <p>
            {r.counter
              ? "Contrast marker found."
              : "Try addressing an opposing argument."}{" "}
            {r.response
              ? "Your words overlapped with earlier participant points."
              : ""}
          </p>
          <a href="#practice" className="primary">
            Practice again
          </a>
        </section>
      </div>
    </div>
  );
}

function Radar({ scores }) {
  const point = (i, r) => [
    150 + Math.sin((i * Math.PI) / 3) * r,
    111 - Math.cos((i * Math.PI) / 3) * r,
  ];
  const polygon = (values) =>
    values.map((v, i) => point(i, v).join(",")).join(" ");
  return (
    <svg className="radar" viewBox="0 0 300 225" aria-label="Skill chart">
      {[20, 40, 60, 80].map((r) => (
        <polygon
          key={r}
          points={polygon(scores.map(() => r))}
          stroke="currentColor"
          opacity=".2"
          fill="none"
        />
      ))}
      {scores.every((x) => x !== null) && (
        <polygon
          points={polygon(scores.map((x) => x * 0.8))}
          fill="#7957ec44"
          stroke="var(--violet)"
        />
      )}
      {scores.map((x, i) => {
        const [a, b] = point(i, 96),
          [c, d] = point(i, x * 0.8);
        return (
          <g key={i}>
            <text
              x={a}
              y={b}
              fontSize="10"
              textAnchor="middle"
              fill="currentColor"
            >
              {
                [
                  "Clarity",
                  "Relevance",
                  "Reasoning",
                  "Listening",
                  "Teamwork",
                  "Fluency",
                ][i]
              }{" "}
              {x ?? "—"}
            </text>
            {x !== null && (
              <>
                <line
                  x1="150"
                  y1="111"
                  x2={c}
                  y2={d}
                  stroke="var(--violet)"
                  strokeWidth="2"
                />
                <circle cx={c} cy={d} r="4" fill="var(--violet)" />
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}
