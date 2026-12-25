import { useGroupMic } from "./useGroupMic";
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
    [reviewBusy, setReviewBusy] = useState(false),
    [discussionEnded, setDiscussionEnded] = useState(false),
    [reportStatus, setReportStatus] = useState("not_requested"),
    [reportError, setReportError] = useState(""),
    [privateReportId, setPrivateReportId] = useState(null),
    [notes, write] = useState(""),
    [waiting, busy] = useState(false),
    [ending, finish] = useState(false);
  const [chat, messages] = useState([]);
  const grid = useRef(),
    socket = useRef(),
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
      fail("Connection ended. Rejoin to see saved turns.");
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
        setSpeaker(r.speaker || null);
        if (r.closed && !r.solo) {
          setDiscussionEnded(true);
          api("discussions/" + id + "/report")
            .then((status) => {
              setReportStatus(status.status);
              setPrivateReportId(status.result_id);
              setReportError(status.error || "");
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
      setSpeaker(p);
      showSpeaker(p);
    });
    s.on("discussion:ended", () => {
      setDiscussionEnded(true);
    });
    s.on("discussion:report", (report) => {
      setReportStatus(report.status);
      setPrivateReportId(report.id || null);
      setReportError(report.error || "");
      if (report.status === "completed") {
        refresh();
        notify("Your private discussion report is ready.");
      }
    });
    s.on("chat", (x) => messages((xs) => [...xs.slice(-99), x]));
    s.on("turn", (x) => append(xs => x.turnId
      ? [...xs.filter(t => t.turnId !== x.turnId), x].sort((a,b) => a.sequence - b.sequence)
      : [...xs, x]));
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
  const mic = useGroupMic(socket, av, room, id, over);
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
    setReviewBusy(true);
    setReportError("");
    try {
      const report = await api("discussions/" + id + "/report", { consent: true });
      setReportStatus(report.status);
      setPrivateReportId(report.id || null);
      if (report.id) await refresh();
    } catch (e) {
      setReportError(e.message);
    } finally {
      setReviewBusy(false);
    }
  }
  function listen() {
    av.current?.enableAudio().catch(() => notify("Use Enable live audio to hear speakers."));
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
  function end() {
    if (speaker || mic.phase) return notify("Wait for the current speaker to stop.");
    finish(true);
    if (room.host && !room.solo && !discussionEnded) {
      s.timeout(8000).emit("end-discussion", (err, result) => {
        finish(false);
        if (err || result?.error)
          return notify(result?.error || "Could not end the discussion. Check connection.");
        setDiscussionEnded(true);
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
              sent during discussion appear in your report. Request your combined review after the discussion.
            </small>
          )}
        </>
      )}
      <div ref={grid} className="people" />
      {room && (
        <>
          {!room.solo && room.started && (
            <section className="panel stack">
              {mic.error && <small role="alert" className="error">{mic.error}</small>}
              {mic.jobs.map(job => job.error ? (
                <form className="stack" key={job.id} onSubmit={e => {
                  e.preventDefault();
                  const text = e.currentTarget.elements.words.value.trim();
                  if (text) mic.save(job, text);
                }}>
                  <small role="alert">Turn {job.sequence} could not be saved. {job.error}</small>
                  {!!job.blob.size && <button type="button" onClick={() => mic.save(job)}>Retry transcription</button>}
                  <textarea name="words" required maxLength={50000} placeholder="Or type the missing words" />
                  <button>Save missing words</button>
                </form>
              ) : <small key={job.id} role="status">Saving turn {job.sequence} in the background...</small>)}
              {!discussionEnded ? (
                <small>{room.host ? "End the discussion to unlock Start All Review." : "Start All Review will be available after the host ends the discussion."}</small>
              ) : reportStatus === "completed" && privateReportId ? (
                <a className="primary" href={"#report/" + privateReportId}>Open your private AI report</a>
              ) : ["pending", "processing"].includes(reportStatus) ? (
                <small role="status">Preparing one report for all your turns...</small>
              ) : (
                <>
                  <small>Start All Review sends all your saved turns to Gemini together for one private report. Other speakers' turns stay out of your report.</small>
                  <button className="primary" disabled={reviewBusy || !!mic.jobs.length || !!mic.phase || !me.ai} onClick={requestPrivateReport}>
                    <Sparkles /> Start All Review
                  </button>
                  {!me.ai && <small>Gemini is not configured on the server.</small>}
                </>
              )}
              {reportError && <small role="alert" className="error">{reportError}</small>}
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
                    By pressing Start Speaking you agree to share live audio with the room and send this turn to Groq for transcription. Stop saves the transcript for the room without AI feedback.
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
                          {mine && (
                            <>
                              <button
                                className={isSpeaker ? "danger primary" : "primary"}
                                disabled={mic.phase !== "recording" && (!live || !!speaker || !!mic.phase)}
                                onClick={mic.phase === "recording" ? mic.stop : mic.start}
                              >
                                {mic.phase === "recording" ? "Stop" : mic.phase === "opening" ? "Opening mic..." : mic.phase === "stopping" ? "Stopping..." : "Start Speaking"}
                              </button>
                              {mic.quiet && <small role="status">No voice detected yet. Check mute and your selected microphone.</small>}
                              {mic.phase === "recording" && <meter aria-label="Microphone input" max="100" value={mic.level} />}
                            </>
                          )}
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
                    <button className="primary" onClick={() => { listen(); host("start"); }}>
                      Start discussion
                    </button>
                  ) : (
                    <button
                      className="secondary"
                      onClick={() => {
                        listen();
                        s.emit("status", { ...self, ready: !self?.ready });
                      }}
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
              {room.solo && <Speech
                lang={room.lang}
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
              />}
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
              {(room.solo || (room.host && !discussionEnded)) && (
                <button className="primary" disabled={ending || !!speaker || !!mic.phase || !room.started} onClick={end}>
                  {ending ? "Saving..." : room.solo ? "Finish & review" : "End discussion for everyone"}
                </button>
              )}
              {!room.solo && discussionEnded && (
                <button className="secondary" disabled={ending || !!mic.jobs.length} onClick={end}>Save notes & get local score</button>
              )}
              <a
                href="#rooms"
                onClick={(e) => {
                  if (!confirm("Leave the room? Unfinished uploads and unsaved notes may be lost."))
                    e.preventDefault();
                }}
              >
                Leave room
              </a>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
