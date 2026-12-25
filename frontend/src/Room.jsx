import React, { useState, useEffect, useRef } from "react";
import { io } from "socket.io-client";
import {
  Mic,
  Video,
  Hand,
  Copy,
  MonitorUp,
  Maximize,
  Sparkles,
  MicOff,
  AudioLines,
} from "lucide-react";
import { api, useApp, useClock, notify, copy, go } from "./shared";
import { media } from "./media";
import Speech from "./Speech";
export default function Room() {
  const { me, id, refresh } = useApp(),
    [room, set] = useState(),
    [error, fail] = useState(""),
    [people, participants] = useState([]),
    [turns, append] = useState([]),
    [devices, update] = useState({}),
    [speaker, setSpeaker] = useState(null),
    [reviewPending, setReviewPending] = useState(false),
    [discussionEnded, setDiscussionEnded] = useState(false),
    [reportConsent, setReportConsent] = useState(false),
    [reportStatus, setReportStatus] = useState("not_requested"),
    [reportError, setReportError] = useState(""),
    [privateReportId, setPrivateReportId] = useState(null),
    [notes, write] = useState(""),
    [waiting, busy] = useState(false),
    [ending, finish] = useState(false);
  const [chat, messages] = useState([]);
  const grid = useRef(),
    socket = useRef(),
    speakerRef = useRef(null),
    reportConsentRef = useRef(false),
    av = useRef(),
    log = useRef(),
    now = useClock();
  useEffect(() => {
    const backend = import.meta.env.VITE_API_URL?.trim();
    let closed = false;
    const s = (socket.current = io(backend || location.origin, {
      autoConnect: false,
      reconnection: false,
      forceNew: true,
      ...(backend ? { transports: ["websocket"] } : {}),
    }));
    function close() {
      closed = true;
      av.current?.close();
      s.removeAllListeners();
      s.disconnect();
    }
    function lost() {
      close();
      fail("Connection ended. Rejoin to start a new transcript.");
    }
    s.on("connect_error", lost);
    s.on("disconnect", lost);
    s.on("connect", () =>
      s.emit("join", id, (r) => {
        if (r.error) {
          close();
          return fail(r.error);
        }
        participants(r.people);
        append(r.turns || []);
        set(r);
        speakerRef.current = r.speaker || null;
        setSpeaker(r.speaker || null);
        if (r.closed && !r.solo) {
          setDiscussionEnded(true);
          api("discussions/" + id + "/report")
            .then((status) => {
              setReportStatus(status.status);
              setPrivateReportId(status.result_id);
              setReportError(status.error || "");
              const consented = [
                "consented",
                "pending",
                "processing",
                "completed",
              ].includes(status.status);
              reportConsentRef.current = consented;
              setReportConsent(consented);
            })
            .catch((e) => setReportError(e.message));
        }
        av.current = media(s, r, grid.current, (k) =>
          update((d) => ({ ...d, [k]: false })),
        );
        showSpeaker(r.speaker);
      }),
    );
    s.on("peer", (p) => participants((xs) => [...xs, p]));
    s.on("gone", (id) => participants((xs) => xs.filter((p) => p.id !== id)));
    s.on("status", (p) =>
      participants((xs) => xs.map((x) => (x.id === p.id ? { ...x, ...p } : x))),
    );
    s.on("settings", (v) => set((x) => ({ ...x, ...v })));
    s.on("speaker", (p) => {
      speakerRef.current = p;
      setSpeaker(p);
      showSpeaker(p);
    });
    s.on("discussion:ended", () => {
      setDiscussionEnded(true);
      if (reportConsentRef.current) requestPrivateReport();
    });
    s.on("discussion:report", (report) => {
      setReportStatus(report.status);
      setPrivateReportId(report.id || null);
      setReportError(report.error || "");
      if (["pending", "processing", "completed"].includes(report.status)) {
        reportConsentRef.current = true;
        setReportConsent(true);
      }
      if (report.status === "completed") {
        refresh();
        notify("Your private discussion report is ready.");
      }
    });
    s.on("chat", (x) => messages((xs) => [...xs.slice(-99), x]));
    s.on("turn", (x) => append((xs) => [...xs, x]));
    if (backend) {
      api("socket-ticket", {}).then(({ ticket }) => {
        if (closed) return;
        s.auth = { ticket };
        s.connect();
      }).catch((error) => {
        if (!closed) fail(error.message);
      });
    } else {
      s.connect();
    }
    return close;
  }, []);
  useEffect(() => {
    if (!["pending", "processing"].includes(reportStatus)) return;
    const timer = setInterval(() => {
      api("discussions/" + id + "/report")
        .then((report) => {
          setReportStatus(report.status);
          setPrivateReportId(report.result_id);
          setReportError(report.error || "");
          if (report.status === "completed") refresh();
        })
        .catch((e) => setReportError(e.message));
    }, 3000);
    return () => clearInterval(timer);
  }, [reportStatus, id, refresh]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns]);
  const left = room?.started
    ? Math.ceil((room.started + room.minutes * 60000 - now) / 1000)
    : 0;
  const live = room?.started && room.started <= now && left > 0 && !room.closed;
  const over = room?.closed || (!!room?.started && left <= 0);
  useEffect(() => {
    if (over && !speaker) av.current?.close();
  }, [over, speaker]);
  if (error)
    return (
      <section className="panel stack">
        {error}
        <a href="#rooms">Back to rooms</a>
        <button onClick={() => location.reload()}>Retry</button>
      </section>
    );
  const s = socket.current,
    host = (action, p) => s.emit("host", action, p);
  const self = people.find((p) => p.id === s?.id);
  function showSpeaker(p) {
    grid.current?.querySelectorAll(".person").forEach((tile) => {
      const active = tile.id === "p" + p?.id;
      tile.classList.toggle("active-speaker", active);
      const waveform = tile.querySelector(".waveform");
      if (waveform) waveform.hidden = !active;
    });
  }
  async function requestPrivateReport() {
    await updateReportConsent(true);
  }
  async function updateReportConsent(consent) {
    setReportError("");
    try {
      const report = await api("discussions/" + id + "/report", {
        consent,
      });
      setReportStatus(report.status);
      setPrivateReportId(report.id || null);
      reportConsentRef.current = consent;
      setReportConsent(consent);
      if (report.id) refresh();
    } catch (e) {
      setReportError(e.message);
      if (!consent) {
        reportConsentRef.current = true;
        setReportConsent(true);
      }
    }
  }
  async function toggle(k, screen) {
    if (screen && devices.video)
      return notify("Turn off the camera before sharing your screen.");
    try {
      const active = await av.current.toggle(k, screen);
      update((x) => ({ ...x, [k]: active }));
    } catch {
      notify("Check device permissions and HTTPS.");
    }
  }
  async function startSpeaking() {
    if (!s) return;
    s.timeout(6000).emit("start-speaking", async (err, result) => {
      if (err || result?.error) {
        notify(result?.error || "Could not reach the room. Try again.");
        return;
      }
      try {
        await av.current.enableAudio();
        if (speakerRef.current?.id !== s.id) return;
        const active = await av.current.toggle("audio");
        if (speakerRef.current?.id !== s.id && active)
          await av.current.toggle("audio");
        else update((x) => ({ ...x, audio: active }));
      } catch {
        s.emit("stop-speaking");
        notify("Microphone unavailable. Check permissions and HTTPS.");
      }
    });
  }
  async function stopSpeaking() {
    if (!s || speakerRef.current?.id !== s.id) return;
    return new Promise((resolve) => {
      s.timeout(6000).emit("stop-speaking", (err, result) => {
        if (err || result?.error) {
          notify(result?.error || "Could not release the microphone. Try again.");
          return resolve(null);
        }
        if (devices.audio)
          av.current
            .toggle("audio")
            .then(() => update((x) => ({ ...x, audio: false })))
            .catch((e) => notify(e.message));
        resolve(result);
      });
    });
  }
  async function end() {
    if (speaker) return notify("Stop and review the active speaking turn first.");
    if (
      !turns.some((t) => t.id === s.id) &&
      !confirm("No sent turns to score. Leave without a report?")
    )
      return;
    finish(true);
    if (room.host && !room.solo) {
      s.timeout(6000).emit("end-discussion", (err, result) => {
        if (err || result?.error) {
          finish(false);
          return notify(
            result?.error || "Could not end the discussion. Check connection.",
          );
        }
        setDiscussionEnded(true);
        s.timeout(12000).emit("finish", notes, onFinished);
      });
      return;
    }
    s.timeout(12000).emit("finish", notes, onFinished);
  }
  async function onFinished(err, result) {
    if (err || result?.error) {
      finish(false);
      return notify(result?.error || "Could not save. Check connection.");
    }
    await refresh();
    go(result.id ? "report/" + result.id : "rooms");
  }
  async function ask() {
    busy(true);
    try {
      const { answer } = await api("practice", {
        consent: true,
        topic: room.topic,
        language: room.lang,
        mode: room.category,
        turns: turns.map((t) => ({
          role: t.bot ? "partner" : "student",
          text: t.text,
        })),
      });
      append((xs) => [
        ...xs,
        { bot: true, text: answer, name: "Gemini · AI partner" },
      ]);
    } catch (e) {
      notify(e.message);
    } finally {
      busy(false);
    }
  }
  return (
    <div className="stack">
      {room && (
        <>
          <div className="row between mobile">
            <span className="badge">
              {over
                ? "Session ended"
                : !room.started
                  ? "Waiting lobby"
                  : live
                    ? "Live · " +
                      Math.floor(left / 60) +
                      ":" +
                      String(left % 60).padStart(2, "0")
                    : "Prep · " + Math.ceil((room.started - now) / 1000) + "s"}
            </span>
            {!room.solo && (
              <div className="row">
                <button className="secondary" onClick={() => copy(id)}>
                  <Copy />
                  {id}
                </button>
                <button onClick={() => copy(location.href)}>Copy invite</button>
              </div>
            )}
          </div>
          <h2>{room.topic}</h2>
          <small>
            {room.category} · {room.lang} · {room.minutes} minutes ·{" "}
            {room.difficulty}
          </small>
          {!room.started && (
            <small>
              The camera may be shared in the lobby. In the discussion, only
              the active speaker&apos;s microphone audio is shared. Only turns
              sent during discussion appear in your report. Your last 40 turns
              and private notes are stored.
            </small>
          )}
        </>
      )}
      <div ref={grid} className="people" />
      {room && (
        <>
          {!room.solo && room.started && (
            <section className="panel stack">
              <label className="row">
                <input
                  type="checkbox"
                  checked={reportConsent}
                  disabled={["pending", "processing", "completed"].includes(
                    reportStatus,
                  )}
                  onChange={(event) => {
                    const consent = event.target.checked;
                    reportConsentRef.current = consent;
                    setReportConsent(consent);
                    if (consent)
                      discussionEnded
                        ? requestPrivateReport()
                        : updateReportConsent(true);
                    else if (reportStatus === "consented")
                      updateReportConsent(false);
                  }}
                />
                <small>
                  I consent to send my own speaking turns to Gemini for a
                  private discussion report. Other participants cannot see it.
                </small>
              </label>
              {["pending", "processing"].includes(reportStatus) && (
                <small>
                  {reportStatus === "pending"
                    ? "Waiting for your speaking turns to finish transcription."
                    : "Preparing your private report…"}
                </small>
              )}
              {reportStatus === "consented" && (
                <small>
                  Consent saved. Your report will start when the host ends the
                  discussion.
                </small>
              )}
              {reportStatus === "no_turns" && (
                <small>You have no speaking turns to include in a report.</small>
              )}
              {reportStatus === "completed" && privateReportId && (
                <a
                  className="primary"
                  href={"#report/" + privateReportId}
                >
                  Open your private AI report
                </a>
              )}
              {reportStatus === "failed" && (
                <button
                  className="secondary"
                  disabled={!reportConsent}
                  onClick={requestPrivateReport}
                >
                  <Sparkles />
                  Retry private AI report
                </button>
              )}
              {reportError && (
                <small className="error" role="alert">
                  {reportError}
                </small>
              )}
            </section>
          )}
          {!over && (
            <>
              <div className="row controls">
                {[
                  ...(room.solo ? [["audio", Mic, "Mic"]] : []),
                  ["video", Video, "Camera"],
                ].map(([k, Icon, label]) => (
                  <button
                    key={k}
                    className={devices[k] ? "primary" : "secondary"}
                    onClick={() => toggle(k)}
                  >
                    <Icon />
                    {label} {devices[k] ? "on" : "off"}
                  </button>
                ))}
                <button onClick={() => toggle("video", true)}>
                  <MonitorUp />
                  Share screen
                </button>
                <button
                  aria-label="Fullscreen"
                  onClick={() => grid.current.requestFullscreen()}
                >
                  <Maximize />
                </button>
                {!room.solo && (
                  <>
                    <button
                      onClick={() =>
                        s.emit("status", { ...self, hand: !self?.hand })
                      }
                    >
                      <Hand />
                      {self?.hand ? "Lower" : "Raise"}
                    </button>
                    <button
                      onClick={() =>
                        s.emit("status", {
                          ...self,
                          reaction: self?.reaction ? "" : "👏",
                        })
                      }
                    >
                      👏
                    </button>
                    <label className="row">
                      <input
                        type="checkbox"
                        onChange={(e) => av.current.relay(e.target.checked)}
                      />
                      Relay video
                    </label>
                    <button
                      className="secondary"
                      onClick={() =>
                        av.current.enableAudio().catch(() =>
                          notify("Could not enable live audio in this browser."),
                        )
                      }
                    >
                      <AudioLines />
                      Enable live audio
                    </button>
                  </>
                )}
              </div>
              {!room.solo && (
                <>
                  <small>
                    Live speaking audio is relayed through the room server.
                    Enable live audio once and use headphones.
                  </small>
                  <div className="speaker-roster">
                    {people.map((p) => {
                      const isSpeaker = speaker?.id === p.id,
                        mine = p.id === s?.id;
                      return (
                        <div className="speaker-card" key={p.id}>
                          <div className="row between">
                            <b>{p.name}</b>
                            <span>
                              {isSpeaker ? (
                                <AudioLines aria-label="Speaking" />
                              ) : speaker ? (
                                <MicOff aria-label="Microphone locked" />
                              ) : (
                                <Mic />
                              )}
                              {isSpeaker
                                ? "Speaking · " +
                                  Math.floor((now - speaker.startedAt) / 60000) +
                                  ":" +
                                  String(
                                    Math.floor(
                                      ((now - speaker.startedAt) % 60000) / 1000,
                                    ),
                                  ).padStart(2, "0")
                                : speaker
                                  ? "Mic locked"
                                  : p.ready
                                    ? "Ready"
                                    : ""}
                              {p.hand ? " · ✋" : ""}
                              {p.reaction ? " · " + p.reaction : ""}
                            </span>
                          </div>
                          <button
                            className={mine && !speaker ? "primary" : "secondary"}
                            disabled={
                              !live ||
                              !mine ||
                              !!speaker ||
                              (mine && reviewPending)
                            }
                            onClick={startSpeaking}
                          >
                            {isSpeaker ? "Speaking" : "Start Speaking"}
                          </button>
                          {room.host && !mine && (
                            <button onClick={() => host("remove", p.id)}>
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              <div className="row controls">
                {!room.started &&
                  (room.host ? (
                    <button className="primary" onClick={() => host("start")}>
                      Start discussion
                    </button>
                  ) : (
                    <button
                      className="secondary"
                      onClick={() =>
                        s.emit("status", { ...self, ready: !self?.ready })
                      }
                    >
                      {self?.ready ? "Ready ✓" : "Mark ready"}
                    </button>
                  ))}
                {room.host && !room.solo && (
                  <button onClick={() => host("lock")}>
                    {room.locked ? "Unlock" : "Lock room"}
                  </button>
                )}
              </div>
            </>
          )}
          <section className="split">
            <article className="panel stack">
              <h3>
                {live || over ? "Discussion transcript" : "Before you speak"}
              </h3>
              {room.started ? (
                <div ref={log} id="lines" aria-live="polite">
                  {turns.map((t, i) => (
                    <p key={i}>
                      <b>{t.name}</b> · {t.text}
                    </p>
                  ))}
                  {!turns.length && (
                    <small>Your sent turns will appear here.</small>
                  )}
                </div>
              ) : (
                <p>
                  Plan a position, a reason and an example. Give other
                  participants space to respond. The host starts the discussion.
                </p>
              )}
              {room.solo && me.ai && (
                <button
                  className="secondary"
                  disabled={waiting}
                  onClick={ask}
                >
                  <Sparkles />
                  {waiting
                    ? "Thinking…"
                    : "Send discussion to Gemini for next question"}
                </button>
              )}
              <Speech
                lang={room.lang}
                topic={room.topic}
                roomCode={id}
                send={(d) =>
                  new Promise((resolve, reject) => {
                    s.timeout(6000).emit("say", d, (err, result) => {
                      if (err || result?.error)
                        reject(
                          Error(
                            result?.error || "Could not send this turn.",
                          ),
                        );
                      else resolve(result);
                    });
                  })
                }
                speakerMode={!room.solo}
                recording={speaker?.id === s?.id && !!devices.audio}
                active={speaker?.id === s?.id}
                stream={av.current?.recordingStream}
                onStop={stopSpeaking}
                onReviewStateChange={setReviewPending}
              />
            </article>
            <article className="panel stack">
              {!room.solo && !over && (
                <details>
                  <summary>Room chat · {chat.length}</summary>
                  <div className="chat">
                    {chat.map((x, i) => (
                      <p key={i}>
                        <b>{x.name}</b> · {x.text}
                      </p>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      s.emit("chat", e.target.elements.chat.value);
                      e.target.reset();
                    }}
                  >
                    <input
                      name="chat"
                      required
                      maxLength={500}
                      placeholder="Chat is excluded from scoring"
                    />
                    <button className="secondary">Send message</button>
                  </form>
                </details>
              )}
              <h3>Private notes</h3>
              <small>
                One idea per line. Compare your plan with what you said after
                the session.
              </small>
              <textarea
                rows="6"
                value={notes}
                onChange={(e) => write(e.target.value)}
                maxLength={1500}
                placeholder="My key points…"
              />
              <button
                className="primary"
                disabled={ending || !!speaker || !room.started}
                onClick={end}
              >
                {ending
                  ? "Saving…"
                  : room.host && !room.solo
                    ? "End for all & review"
                    : "Finish & review"}
              </button>
              <a
                href="#rooms"
                onClick={(e) => {
                  if (!confirm("Leave without saving feedback?"))
                    e.preventDefault();
                }}
              >
                Leave without saving
              </a>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
