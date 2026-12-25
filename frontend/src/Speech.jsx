import React, { useState, useEffect, useRef } from "react";
import { Mic, Square, Send } from "lucide-react";
import { api, useApp, notify } from "./shared";
export default function Speech({
  lang,
  send,
  speakerMode = false,
  active = false,
  recording = false,
  stream,
  onStop,
  onReviewStateChange,
  roomCode,
  topic,
}) {
  const { me } = useApp(),
    [text, set] = useState(""),
    [state, status] = useState(""),
    [review, reviewing] = useState(false),
    [turnToken, setTurnToken] = useState(""),
    [turnId, setTurnId] = useState(""),
    [savedText, setSavedText] = useState(""),
    [audioReady, setAudioReady] = useState(false),
    [feedback, coach] = useState(""),
    recognition = useRef(),
    recorder = useRef(),
    chunks = useRef([]),
    audio = useRef(),
    startedAt = useRef(0),
    transcribing = useRef(false),
    analysisStarted = useRef(false),
    record = useRef({}),
    textValue = useRef(""),
    groqConsent = useRef(false),
    alive = useRef(true);
  const [allow, consent] = useState(false),
    [aiConsent, allowAi] = useState(false);
  useEffect(
    () => () => {
      alive.current = false;
      recognition.current?.abort?.();
      recognition.current?.stop?.();
      recognition.current?.stream?.getTracks().forEach((t) => t.stop());
      if (recorder.current?.state === "recording") recorder.current.stop();
    },
    [],
  );
  function updateText(value) {
    textValue.current = value;
    set(value);
  }
  function received(t, seconds) {
    if (!alive.current) return;
    if (t.trim()) {
      record.current = { voice: true, duration: seconds };
      updateText((textValue.current + " " + t).trim());
    } else notify("No words detected. Try again.");
  }
  useEffect(() => {
    if (!speakerMode || !recording || !stream?.getAudioTracks().length) return;
    if (!window.MediaRecorder) {
      notify("This browser cannot record audio. You can still type your turn.");
      return;
    }
    const rec = (recorder.current = new MediaRecorder(
      new MediaStream(stream.getAudioTracks()),
      { audioBitsPerSecond: 32000 },
    )),
      parts = (chunks.current = []);
    startedAt.current = Date.now();
    rec.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    rec.start(1000);
    status("Recording");
    return () => {
      if (rec.state === "recording") rec.stop();
    };
  }, [speakerMode, recording, stream, lang]);
  async function analyzeTurn(transcript, id) {
    if (!aiConsent || !id || analysisStarted.current) return;
    analysisStarted.current = true;
    try {
      const { answer } = await api("turn-analysis", {
        consent: true,
        language: lang,
        topic,
        text: transcript,
        turnId: id,
      });
      if (alive.current) coach(answer);
    } catch (e) {
      analysisStarted.current = false;
      notify(e.message);
    }
  }
  useEffect(() => {
    if (
      !speakerMode ||
      !review ||
      !turnToken ||
      !audioReady ||
      !groqConsent.current ||
      !audio.current ||
      transcribing.current
    )
      return;
    transcribing.current = true;
    status("Converting speech into text…");
    api(
      "turns/transcribe?token=" +
        encodeURIComponent(turnToken) +
        "&room=" +
        encodeURIComponent(roomCode) +
        "&lang=" +
        ({ English: "en", Hindi: "hi" }[lang] || "auto"),
      audio.current,
    )
      .then(({ text }) => {
        if (!alive.current) return;
        updateText(text);
        setSavedText(text);
        onReviewStateChange?.(false);
        if (!text) notify("No words detected. Correct the transcript or retry.");
        else analyzeTurn(text, turnId);
      })
      .catch((e) => notify(e.message))
      .finally(() => {
        transcribing.current = false;
        status("");
      });
  }, [speakerMode, review, turnToken, audioReady, allow, lang, roomCode, turnId]);
  useEffect(() => {
    if (speakerMode && review && aiConsent && savedText && turnId)
      analyzeTurn(savedText, turnId);
  }, [speakerMode, review, aiConsent, savedText, turnId]);
  useEffect(() => {
    if (!speakerMode || !active || !review) return;
    reviewing(false);
    setTurnToken("");
    setTurnId("");
    setSavedText("");
    setAudioReady(false);
    audio.current = null;
    chunks.current = [];
    transcribing.current = false;
    analysisStarted.current = false;
    updateText("");
    coach("");
    onReviewStateChange?.(false);
  }, [speakerMode, active, review]);
  function startRecognition() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return notify("Browser recognition unavailable. Type or use Groq.");
    const rec = (recognition.current = new R()),
      started = Date.now();
    rec.lang = lang === "Hindi" ? "hi-IN" : "en-IN";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      const words = [];
      for (let i = e.resultIndex; i < e.results.length; i++)
        if (e.results[i].isFinal) words.push(e.results[i][0].transcript);
      if (words.length) received(words.join(" "), (Date.now() - started) / 1000);
    };
    rec.onend = () => status((x) => (x === "Browser speech" ? "" : x));
    rec.onerror = (e) => notify("Speech recognition " + e.error);
    rec.start();
    status("Browser speech");
  }
  async function stopTurn() {
    recognition.current?.stop?.();
    reviewing(true);
    onReviewStateChange?.(true);
    status("Releasing microphone…");
    const rec = recorder.current,
      stopped =
        rec?.state === "recording"
          ? new Promise((resolve) => rec.addEventListener("stop", resolve, { once: true }))
          : Promise.resolve();
    try {
      const result = await onStop?.();
      if (!result?.token) {
        reviewing(false);
        onReviewStateChange?.(false);
        status("");
        return;
      }
      setTurnToken(result.token);
      setTurnId(result.turnId);
      if (rec?.state === "recording") {
        rec.requestData();
        rec.stop();
      }
      await stopped;
      const parts = chunks.current,
        blob = new Blob(parts, { type: rec?.mimeType.split(";")[0] || "audio/webm" });
      audio.current = blob.size ? blob : null;
      setAudioReady(true);
      record.current = {
        voice: !!blob.size,
        duration: Math.max(0, (Date.now() - startedAt.current) / 1000),
      };
      if ((!groqConsent.current || !blob.size) && textValue.current.trim()) {
        const transcript = textValue.current.trim();
        await send({ text: transcript, ...record.current, turnToken: result.token });
        setSavedText(transcript);
        onReviewStateChange?.(false);
        analyzeTurn(transcript, result.turnId);
      } else if (!blob.size && !textValue.current.trim()) {
        notify("No recording was captured. Check microphone permission and retry.");
      }
      status("");
    } catch (e) {
      status("");
      notify(e.message || "Could not release and save this speaking turn.");
    }
  }
  async function saveGroupTranscript() {
    const transcript = text.trim();
    if (!transcript || !turnId) return;
    try {
      if (savedText) {
        await api("turns/" + encodeURIComponent(turnId) + "/correct", {
          text: transcript,
        });
      } else {
        await send({ text: transcript, ...record.current, turnToken });
      }
      setSavedText(transcript);
      onReviewStateChange?.(false);
      analyzeTurn(transcript, turnId);
      notify("Transcript saved");
    } catch (e) {
      notify(e.message);
    }
  }
  async function sendTurn(e) {
    e.preventDefault();
    const spoken = text.trim();
    if (!spoken) return;
    try {
      await send({
        text: spoken,
        ...record.current,
        ...(speakerMode ? { turnToken } : {}),
      });
    } catch (e) {
      notify(e.message);
      return;
    }
    updateText("");
    record.current = {};
    setTurnToken("");
    reviewing(false);
    onReviewStateChange?.(false);
    coach("");
    if (!speakerMode || !aiConsent) return;
    try {
      const { answer } = await api("turn-analysis", {
        consent: true,
        language: lang,
        topic,
        text: spoken,
      });
      if (alive.current) coach(answer);
    } catch (e) {
      notify(e.message);
    }
  }
  if (speakerMode && !active && !review)
    return <small>Start speaking to open your microphone and turn recorder.</small>;
  if (speakerMode)
    return (
      <div className="stack">
        {active && !review && (
          <div className="row controls">
            <button className="secondary" onClick={startRecognition}>
              <Mic />
              Browser speech
            </button>
            <button className="primary" onClick={stopTurn}>
              <Square />
              Stop &amp; Review
            </button>
          </div>
        )}
        {review && (
          <small>
            Your microphone is released and the room is available to the next
            speaker. This turn is saved automatically when transcription finishes.
          </small>
        )}
        {me.groq && (
          <label className="row">
            <input
              type="checkbox"
              checked={allow}
              onChange={(e) => {
                groqConsent.current = e.target.checked;
                consent(e.target.checked);
              }}
            />
            <small>
              Consent to send this completed recording to Groq for transcription
            </small>
          </label>
        )}
        {me.ai && (
          <label className="row">
            <input
              type="checkbox"
              checked={aiConsent}
              onChange={(e) => allowAi(e.target.checked)}
            />
            <small>
              Consent to send this completed turn to Gemini for individual feedback
            </small>
          </label>
        )}
        <small>
          {state ||
            (recording
              ? "Recording continuously in small chunks. Silence will not stop recording."
              : "")}
        </small>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveGroupTranscript();
          }}
        >
          <textarea
            rows="3"
            placeholder={
              review
                ? "Your transcript will appear here. You can correct it."
                : "Your transcript will appear here after Stop & Review."
            }
            maxLength={50000}
            value={text}
            onChange={(e) => {
              updateText(e.target.value);
              if (!e.target.value) record.current = {};
            }}
          />
          {review && text.trim() && text.trim() !== savedText && (
            <button
              className="secondary"
              disabled={!!state || !turnToken || text.length > 50000}
            >
              <Send />
              {savedText ? "Save transcript correction" : "Save transcript"}
            </button>
          )}
        </form>
        {review && audio.current && !savedText && !allow && (
          <small>
            Recording is retained in this page until you consent to Groq
            transcription or save a transcript.
          </small>
        )}
        {feedback && <div className="ai">{feedback}</div>}
      </div>
    );

  async function start(cloud) {
    let input;
    try {
      if (cloud) {
        status("Requesting microphone");
        input = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!alive.current) {
          input.getTracks().forEach((t) => t.stop());
          return;
        }
        const rec = (recognition.current = new MediaRecorder(input)),
          chunks = [],
          started = Date.now();
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        rec.onstop = async () => {
          input.getTracks().forEach((t) => t.stop());
          if (!alive.current) return;
          status("Transcribing…");
          const seconds = (Date.now() - started) / 1000;
          try {
            const data = await api(
              "transcribe?lang=" +
                ({ English: "en", Hindi: "hi" }[lang] || "auto"),
              new Blob(chunks, { type: rec.mimeType.split(";")[0] }),
            );
            received(data.text, seconds);
          } catch (e) {
            notify(e.message);
          } finally {
            status("");
          }
        };
        rec.start(1000);
        status("Recording");
      } else {
        startRecognition();
      }
    } catch {
      input?.getTracks().forEach((t) => t.stop());
      status("");
      notify("Microphone unavailable. Check permissions and HTTPS.");
    }
  }
  return (
    <div className="stack">
      <div className="row controls">
        {state ? (
          <button
            className="secondary"
            disabled={state !== "Recording"}
            onClick={() => recognition.current.stop()}
          >
            <Square />
            {state === "Recording" ? "Stop & review" : state}
          </button>
        ) : (
          <>
            <button className="secondary" onClick={() => start(false)}>
              <Mic />
              Browser speech
            </button>
            {me.groq && (
              <button
                className="secondary"
                disabled={!allow}
                onClick={() => start(true)}
              >
                Record with Groq
              </button>
            )}
          </>
        )}
      </div>
      {me.groq && (
        <label className="row">
          <input
            type="checkbox"
            checked={allow}
            onChange={(e) => {
              groqConsent.current = e.target.checked;
              consent(e.target.checked);
            }}
          />
          <small>Send selected recordings to Groq for transcription</small>
        </label>
      )}
      <small>
        Browser speech may use your browser provider. Review the draft before
        sending.
      </small>
      <form onSubmit={sendTurn}>
        <textarea
          rows="3"
          placeholder="Type or review your point…"
          maxLength={1500}
          value={text}
          onChange={(e) => {
            updateText(e.target.value);
            if (!e.target.value) record.current = {};
          }}
        />
        <button
          className="primary"
          disabled={!!state || !text.trim() || text.length > 1500}
        >
          <Send />
          Send turn
        </button>
      </form>
    </div>
  );
}
