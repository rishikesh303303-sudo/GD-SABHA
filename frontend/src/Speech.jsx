import React, { useState, useEffect, useRef } from "react";
import { Mic, Square, Send } from "lucide-react";
import { api, useApp, notify } from "./shared";
import { microphone, audioRecorder, micError } from "./microphone.mjs";
export default function Speech({ lang, send }) {
  const { me } = useApp(),
    [text, set] = useState(""),
    [state, status] = useState(""),
    [allow, consent] = useState(false),
    recognition = useRef(),
    record = useRef({}),
    textValue = useRef(""),
    alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
      recognition.current?.abort?.();
      recognition.current?.stop?.();
      recognition.current?.stream?.getTracks().forEach((t) => t.stop());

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
  async function sendTurn(e) {
    e.preventDefault();
    const spoken = text.trim();
    if (!spoken) return;
    try {
      await send({
        text: spoken,
        ...record.current,

      });
    } catch (e) {
      notify(e.message);
      return;
    }
    updateText("");
    record.current = {};
  }
  async function start(cloud) {
    let input;
    try {
      if (cloud) {
        status("Requesting microphone");
        input = await microphone();
        if (!alive.current) {
          input.getTracks().forEach((t) => t.stop());
          return;
        }
        const rec = (recognition.current = audioRecorder(input)),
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
    } catch (e) {
      input?.getTracks().forEach((t) => t.stop());
      status("");
      notify(micError(e));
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
            {state === "Recording" ? "Stop" : state}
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
