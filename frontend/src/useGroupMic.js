import { useEffect, useRef, useState } from "react";
import { api, notify } from "./shared";
import { microphone, micError, capture } from "./microphone.mjs";

export function useGroupMic(socket, av, room, code, over) {
  const current = useRef(null);
  const [phase, setPhase] = useState("");
  const [error, setError] = useState("");
  const [jobs, setJobs] = useState([]);
  const [level, setLevel] = useState(0);
  const [quiet, setQuiet] = useState(false);

  function release(turn) {
    turn.input?.getTracks().forEach(track => track.stop());
    turn.media?.detachMic();
    clearTimeout(turn.silenceTimer);
    setQuiet(false);
    setLevel(0);
  }

  async function save(job, text) {
    const update = change => setJobs(list => list.map(x => x.id === job.id ? { ...x, ...change } : x));
    update({ error: "" });
    try {
      if (text) {
        await api("turns/" + job.id + "/correct", { text });
      } else {
        if (!job.blob.size) throw Error("Empty recording. Enter the missing words below.");
        const query = new URLSearchParams({ token: job.token, room: code,
          lang: ({ English: "en", Hindi: "hi" }[room.lang] || "auto") });
        await api("turns/transcribe?" + query, job.blob);
      }
      setJobs(list => list.filter(x => x.id !== job.id));
      notify("Turn " + job.sequence + " saved.");
    } catch (e) {
      update({ error: e.message });
    }
  }

  async function stop() {
    const turn = current.current;
    if (!turn?.finish || turn.stopping) return;
    turn.stopping = true;
    setPhase("stopping");
    const recording = turn.finish();
    release(turn);
    try {
      const result = await turn.socket.timeout(8000).emitWithAck("stop-speaking");
      if (!result?.token) throw Error(result?.error || "Could not save this turn.");
      const { blob, problem } = await recording;
      const job = { id: result.turnId, sequence: result.sequence, token: result.token, blob };
      setJobs(list => [...list, job]);
      if (problem) setError("Recording interrupted. Check the saved transcript.");
      void save(job);
    } catch (e) {
      if (turn.socket.connected) turn.socket.emit("cancel-speaking");
      setError("Turn could not be confirmed. Check your connection and rejoin if needed. " + e.message);
    } finally {
      current.current = null;
      setPhase("");
    }
  }

  async function start() {
    if (current.current || !socket.current?.connected || !av.current) return;
    const turn = { socket: socket.current, media: av.current };
    current.current = turn;
    setPhase("opening");
    setError("");
    try {
      void turn.media.enableAudio().catch(() => notify("Enable live audio to hear others."));
      turn.input = await microphone();
      const track = turn.input.getAudioTracks()[0];
      if (current.current !== turn || !turn.socket.connected || track.readyState !== "live")
        throw Error("Microphone interrupted. Try again.");
      turn.requested = true;
      const result = await turn.socket.timeout(8000).emitWithAck("start-speaking");
      if (result?.error) throw Error(result.error);
      if (current.current !== turn || track.readyState !== "live")
        throw Error("The microphone disconnected.");
      turn.silenceTimer = setTimeout(() => setQuiet(true), 3500);
      turn.media.attachMic(turn.input, value => {
        setLevel(value);
        if (value > 2) {
          clearTimeout(turn.silenceTimer);
          setQuiet(false);
        }
      });
      turn.finish = capture(turn.input);
      track.onended = () => { setError("Microphone disconnected. Saving available audio."); void stop(); };
      track.onmute = () => setError("Microphone muted. Check your device.");
      track.onunmute = () => setError("");
      setPhase("recording");
    } catch (e) {
      if (turn.socket.connected && turn.requested)
        turn.socket.emit("cancel-speaking");
      release(turn);
      current.current = null;
      setPhase("");
      setError(micError(e));
    }
  }

  useEffect(() => {
    if (over && phase === "recording") void stop();
  }, [over, phase]);
  useEffect(() => () => {
    const turn = current.current;
    current.current = null;
    if (turn) {
      if (!turn.stopping) turn.finish?.();
      release(turn);
    }
  }, []);
  return { start, stop, phase, error, quiet, level, jobs, save };
}
