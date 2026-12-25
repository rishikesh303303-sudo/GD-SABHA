import React, { useEffect, useRef, useState } from "react";
import { AudioLines, Mic, Square, X, Sparkles, RotateCcw } from "lucide-react";
import { api, useApp, go, notify, Select } from "./shared";
import { topics } from "./topics";

const categories = [
  "Group discussion preparation",
  "Interview preparation",
  "Extempore speaking",
  "Public speaking",
  "Debate practice",
  "Presentation practice",
  "Grammar improvement",
];
const languages = ["English", "Hindi", "Hinglish"];
const elapsedLabel = (seconds) =>
  Math.floor(seconds / 60) +
  ":" +
  String(seconds % 60).padStart(2, "0");

export default function SoloPractice() {
  const { me, refresh } = useApp(),
    [topic, chooseTopic] = useState(topics[0][1]),
    [customTopic, setCustomTopic] = useState(""),
    [language, setLanguage] = useState(me.profile.language || "English"),
    [difficulty, setDifficulty] = useState("Beginner"),
    [category, setCategory] = useState(categories[0]),
    [recording, setRecording] = useState(false),
    [elapsed, setElapsed] = useState(0),
    [phase, setPhase] = useState(""),
    [transcript, setTranscript] = useState(""),
    [savedTranscript, setSavedTranscript] = useState(""),
    [groqConsent, setGroqConsent] = useState(false),
    [geminiConsent, setGeminiConsent] = useState(false),
    [sessionId, setSessionId] = useState(""),
    [remaining, setRemaining] = useState(0),
    [failure, setFailure] = useState("");
  const canvas = useRef(),
    recorder = useRef(),
    stream = useRef(),
    chunks = useRef([]),
    audio = useRef(),
    segments = useRef([]),
    segmentTranscripts = useRef([]),
    segmentDone = useRef(Promise.resolve()),
    audioContext = useRef(),
    analyser = useRef(),
    animation = useRef(),
    timer = useRef(),
    rotation = useRef(),
    started = useRef(0),
    recognition = useRef(),
    recordingRef = useRef(false),
    durationRef = useRef(0),
    transcriptRef = useRef("");
  const chosenTopic = customTopic.trim() || topic;

  const busy = phase.endsWith("…") && !recording;
  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => setRemaining(remaining - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  async function resumeDraft() {
    setPhase("Loading transcript…");
    try {
      const draft = await api("solo/sessions/" + me.soloDraft);
      if (draft.report_id) return openReport(draft.report_id);
      setCustomTopic(draft.topic);
      setCategory(draft.category);
      setLanguage(draft.language);
      setDifficulty(draft.difficulty);
      setElapsed(Math.floor(draft.duration));
      setDraft(draft.transcript);
      setSessionId(draft.id);
      setPhase("Transcript saved");
      setFailure("");
    } catch (e) {
      setPhase("");
      notify(e.message);
    }
  }

  async function openReport(id) {
    try {
      await refresh();
    } catch {
      notify("Report saved. Reload to view it.");
    }
    setPhase("Report ready");
    go("report/" + id);
  }

  function setDraft(value) {
    transcriptRef.current = value;
    setTranscript(value);
  }

  function drawWaveform() {
    const element = canvas.current,
      analyserNode = analyser.current;
    if (!element || !analyserNode) return;
    const context = element.getContext("2d"),
      ratio = window.devicePixelRatio || 1,
      width = element.clientWidth,
      height = element.clientHeight;
    element.width = width * ratio;
    element.height = height * ratio;
    context.scale(ratio, ratio);
    const samples = new Uint8Array(analyserNode.frequencyBinCount);
    const paint = () => {
      if (!recordingRef.current) return;
      analyserNode.getByteTimeDomainData(samples);
      context.clearRect(0, 0, width, height);
      context.lineWidth = 3;
      context.strokeStyle = getComputedStyle(document.body).getPropertyValue(
        "--violet",
      );
      context.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const x = (i / (samples.length - 1)) * width,
          y = ((samples[i] - 128) / 128) * (height * 0.42) + height / 2;
        if (!i) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
      animation.current = requestAnimationFrame(paint);
    };
    animation.current = requestAnimationFrame(paint);
  }

  async function start() {
    if (recordingRef.current) return;
    setFailure("");
    setDraft("");
    audio.current = null;
    chunks.current = [];
    segments.current = [];
    segmentTranscripts.current = [];
    setSessionId("");
    setSavedTranscript("");
    durationRef.current = 0;
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = input;
      const context = new AudioContext(),
        source = context.createMediaStreamSource(input),
        meter = context.createAnalyser();
      meter.fftSize = 512;
      source.connect(meter);
      audioContext.current = context;
      analyser.current = meter;
      recordingRef.current = true;
      const startSegment = () => {
        let finishSegment;
        segmentDone.current = new Promise((resolve) => {
          finishSegment = resolve;
        });
        const partList = (chunks.current = []),
          rec = (recorder.current = new MediaRecorder(input, {
            audioBitsPerSecond: 32000,
          }));
        rec.ondataavailable = (event) => {
          if (event.data.size) partList.push(event.data);
        };
        rec.onstop = () => {
          const blob = new Blob(partList, {
            type: rec.mimeType.split(";")[0] || "audio/webm",
          });
          if (blob.size) segments.current.push(blob);
          if (recordingRef.current) startSegment();
          finishSegment();
        };
        rec.start(1000);
      };
      startSegment();
      rotation.current = setInterval(() => {
        if (recorder.current?.state === "recording") recorder.current.stop();
      }, 5 * 60 * 1000);
      started.current = Date.now();
      setElapsed(0);
      setRecording(true);
      setPhase("Listening to you…");
      timer.current = setInterval(
        () => setElapsed(Math.floor((Date.now() - started.current) / 1000)),
        250,
      );
      drawWaveform();
      const SpeechRecognizer =
        window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!groqConsent && SpeechRecognizer) {
        const speech = (recognition.current = new SpeechRecognizer());
        speech.lang = language === "Hindi" ? "hi-IN" : "en-IN";
        speech.continuous = true;
        speech.interimResults = true;
        speech.onresult = (event) => {
          let finalized = "";
          for (let i = event.resultIndex; i < event.results.length; i++)
            if (event.results[i].isFinal)
              finalized += " " + event.results[i][0].transcript;
          if (finalized.trim())
            setDraft((transcriptRef.current + " " + finalized).trim());
        };
        speech.onerror = (event) =>
          notify("Browser speech recognition " + event.error);
        try {
          speech.start();
        } catch {
          notify("Browser speech transcription could not start.");
        }
      }
    } catch {
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      setPhase("");
      notify("Microphone unavailable. Check permissions and HTTPS.");
    }
  }

  function releaseMicrophone() {
    recordingRef.current = false;
    clearInterval(timer.current);
    clearInterval(rotation.current);
    cancelAnimationFrame(animation.current);
    recognition.current?.stop?.();
    recognition.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    audioContext.current?.close();
    audioContext.current = null;
    analyser.current = null;
    if (canvas.current)
      canvas.current
        .getContext("2d")
        .clearRect(0, 0, canvas.current.width, canvas.current.height);
    setRecording(false);
  }

  async function finalizeAudio() {
    const rec = recorder.current;
    if (!rec) return null;
    const stopped = segmentDone.current;
    if (rec.state === "recording") rec.stop();
    await stopped;
    audio.current = segments.current;
    return audio.current.length ? audio.current : null;
  }

  async function transcribe() {
    if (!audio.current?.length || !groqConsent) return false;
    setPhase("Converting speech into text…");
    try {
      for (
        let index = segmentTranscripts.current.length;
        index < audio.current.length;
        index++
      ) {
        const { text } = await api(
          "solo/transcribe?lang=" +
            ({ English: "en", Hindi: "hi" }[language] || "auto"),
          audio.current[index],
        );
        segmentTranscripts.current.push(text);
        setDraft(segmentTranscripts.current.join(" ").trim());
      }
      const fullTranscript = segmentTranscripts.current.join(" ").trim();
      setDraft(fullTranscript);
      setSavedTranscript(fullTranscript);
      return true;
    } catch (e) {
      if (
        segmentTranscripts.current.length === audio.current.length &&
        transcriptRef.current.trim()
      ) {
        setDraft(transcriptRef.current.trim());
        setSavedTranscript(transcriptRef.current.trim());
        notify(e.message + " Using the available browser transcript.");
        return true;
      }
      setFailure(e.message);
      return false;
    }
  }

  async function saveAndAnalyze(value, consent, duration) {
    setPhase("Saving your speech…");
    setFailure("");
    try {
      const result = await api("solo/complete", {
        topic: chosenTopic,
        category,
        language,
        difficulty,
        transcript: value,
        duration,
        consent: false,
      });
      if (result.sessionId) setSessionId(result.sessionId);
      if (result.id) {
        setPhase("Report ready");
        await openReport(result.id);
        return;
      }
      if (!consent) {
        setPhase("Transcript saved");
        notify("Your transcript is saved. Give consent to request Gemini feedback.");
        return;
      }
      setPhase("Understanding your ideas and checking grammar and relevance…");
      const report = await api(
        "solo/sessions/" + result.sessionId + "/analyze",
        { consent: true },
      );
      setPhase("Report ready");
      await openReport(report.id);
    } catch (e) {
      if (e.sessionId) setSessionId(e.sessionId);
      setFailure(e.message);
      setRemaining(e.data?.retryAfter || 0);
      setPhase("Analysis needs attention");
    }
  }

  async function stopAndAnalyze() {
    const duration = (Date.now() - started.current) / 1000;
    durationRef.current = duration;
    setElapsed(Math.floor(duration));
    recordingRef.current = false;
    clearInterval(rotation.current);
    clearInterval(timer.current);
    cancelAnimationFrame(animation.current);
    recognition.current?.stop?.();
    setRecording(false);
    setPhase("Saving your speech…");
    const blob = await finalizeAudio();
    releaseMicrophone();
    if (!blob && !transcriptRef.current.trim()) {
      setFailure("No audio was captured. Your microphone may have been muted.");
      setPhase("Recording not saved");
      return;
    }
    let finalText = transcriptRef.current.trim();
    if (blob && groqConsent) {
      const done = await transcribe();
      finalText = transcriptRef.current.trim();
      if (!done && !finalText) {
        setPhase("Transcription failed");
        return;
      }
    }
    if (!finalText) {
      setFailure(
        "No transcript was generated. Enable Groq consent and retry, or use browser speech recognition next time.",
      );
      setPhase("Transcript unavailable");
      return;
    }
    await saveAndAnalyze(finalText, geminiConsent, duration);
  }

  async function retryTranscription() {
    if (!audio.current?.length)
      return notify("No saved recording is available to retry.");
    if (!groqConsent) return notify("Enable Groq transcription consent first.");
    const done = await transcribe();
    if (!done) setPhase("Transcription failed");
    if (done)
      await saveAndAnalyze(
        transcriptRef.current.trim(),
        geminiConsent,
        durationRef.current,
      );
  }

  async function analyzeSaved() {
    if (!sessionId || !geminiConsent) return;
    setFailure("");
    setPhase("Saving transcript corrections…");
    try {
      await api("solo/sessions/" + sessionId + "/transcript", {
        transcript: transcriptRef.current.trim(),
      });
      setPhase("Understanding your ideas and checking grammar and relevance…");
      const result = await api("solo/sessions/" + sessionId + "/analyze", {
        consent: true,
      });
      await openReport(result.id);
    } catch (e) {
      setFailure(e.message);
      setRemaining(e.data?.retryAfter || 0);
      setPhase("Analysis needs attention");
    }
  }

  async function cancel() {
    recordingRef.current = false;
    clearInterval(rotation.current);
    const stopped = finalizeAudio();
    releaseMicrophone();
    await stopped;
    chunks.current = [];
    segments.current = [];
    segmentTranscripts.current = [];
    audio.current = null;
    setElapsed(0);
    durationRef.current = 0;
    setDraft("");
    setSavedTranscript("");
    setFailure("");
    setPhase("");
  }

  useEffect(
    () => () => {
      recordingRef.current = false;
      clearInterval(timer.current);
      clearInterval(rotation.current);
      cancelAnimationFrame(animation.current);
      recognition.current?.stop?.();
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((track) => track.stop());
      audioContext.current?.close();
    },
    [],
  );

  return (
    <div className="stack">
      <div className="row between mobile">
        <div>
          <h1>Solo speaking practice</h1>
          <p>Practice at your pace, then review a private AI report.</p>
        </div>
        <a className="secondary" href="#rooms">
          <AudioLines />
          Group room practice
        </a>
      </div>
      <section className="panel stack">
        <h2>Practice setup</h2>
        {me.soloDraft && !sessionId && !recording && !busy && (
          <button className="secondary" onClick={resumeDraft}>Resume last saved transcript</button>
        )}
        <div className="fields">
          <label>
            Topic
            <Select
              items={topics.map((item) => item[1])}
              value={topic}
              disabled={recording}
              onChange={(event) => chooseTopic(event.target.value)}
            />
          </label>
          <label>
            Custom topic
            <input
              value={customTopic}
              disabled={recording}
              maxLength={150}
              onChange={(event) => setCustomTopic(event.target.value)}
              placeholder="Optional"
            />
          </label>
          <label>
            Language
            <Select
              items={languages}
              value={language}
              disabled={recording}
              onChange={(event) => setLanguage(event.target.value)}
            />
          </label>
          <label>
            Difficulty
            <Select
              items={["Beginner", "Intermediate", "Advanced"]}
              value={difficulty}
              disabled={recording}
              onChange={(event) => setDifficulty(event.target.value)}
            />
          </label>
          <label>
            Practice category
            <Select
              items={categories}
              value={category}
              disabled={recording}
              onChange={(event) => setCategory(event.target.value)}
            />
          </label>
        </div>
        <small className="badge">{chosenTopic}</small>
      </section>
      <section className="panel solo-recorder stack">
        <div className="solo-mic" aria-hidden="true">
          <Mic />
        </div>
        <h2>{recording ? "Listening to you…" : "Your speaking practice"}</h2>
        <div className={"recording-status" + (recording ? " is-recording" : "")}>
          <span />
          {recording ? "Recording" : phase || "Ready when you are"}
        </div>
        <b className="solo-timer" aria-live="off">
          {elapsedLabel(elapsed)}
        </b>
        <canvas ref={canvas} className="audio-waveform" aria-label="Live audio waveform" />
        {recording ? (
          <div className="row controls">
            <button className="danger primary" onClick={stopAndAnalyze}>
              <Square />
              Stop &amp; Analyze
            </button>
            <button className="secondary" onClick={cancel}>
              <X />
              Cancel Recording
            </button>
          </div>
        ) : (
          <button
            className="primary solo-start"
            onClick={start}
            disabled={busy}
          >
            <Mic />
            Start Speaking
          </button>
        )}
        <div className="consent-options">
          <label className="row">
            <input
              type="checkbox"
              checked={groqConsent}
              disabled={recording}
              onChange={(event) => setGroqConsent(event.target.checked)}
            />
            <small>
              {me.groq
                ? "Consent to send this recording to Groq for transcription"
                : "Groq is not configured; browser speech may be used if available"}
            </small>
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={geminiConsent}
              disabled={recording}
              onChange={(event) => setGeminiConsent(event.target.checked)}
            />
            <small>
              {me.ai
                ? "Consent to send my transcript to Gemini for personalized analysis"
                : "Gemini analysis requires a configured server key"}
            </small>
          </label>
        </div>
        {!groqConsent && recording && (
          <small>
            Browser transcription is enabled when supported. The recording
            continues until you stop or cancel.
          </small>
        )}
        {recording && (
          <div className="live-transcript">
            <b>Live transcription</b>
            <p>{transcript || "Your transcript will appear here when available."}</p>
          </div>
        )}
        {!recording && transcript && (
          <label className="solo-review">
            Review transcript
            <textarea
              rows="8"
              disabled={busy}
              maxLength={1000000}
              value={transcript}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
        )}
        {sessionId && phase === "Transcript saved" && (
          <div className="panel stack">
            <p>Your transcript is safely saved. Give consent to request analysis.</p>
            <button
              className="primary"
              disabled={!geminiConsent || !me.ai || remaining > 0}
              onClick={analyzeSaved}
            >
              <Sparkles />
              Analyze with Gemini
            </button>
          </div>
        )}
        {sessionId && failure && geminiConsent && transcript && (
          <button className="secondary" disabled={remaining > 0 || busy} onClick={analyzeSaved}>
            <RotateCcw />
            {remaining ? "Retry in " + remaining + "s" : "Retry AI analysis"}
          </button>
        )}
        {!!audio.current?.length && !sessionId && !busy && failure && (
          <button className="secondary" onClick={retryTranscription}>
            <RotateCcw />
            Retry transcription
          </button>
        )}
        {failure && (
          <small className="error" role="alert">
            {failure}
          </small>
        )}
        {savedTranscript && !failure && (
          <small>Transcript saved. Processing does not block group discussions.</small>
        )}
      </section>
      <small>
        Audio stays in browser memory unless you consent to Groq transcription.
        Gemini receives transcript text only after separate consent. Silence
        does not stop a recording.
      </small>
    </div>
  );
}
