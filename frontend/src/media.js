import { roomPackets } from "./microphone.mjs";
export function media(socket, room, container, ended) {
  const peers = {},
    stream = new MediaStream(),
    sock = socket;
  let disposed = false,
    relayMode = false;
  function person({ id, name }) {
    const el = document.createElement("div");
    el.className = "person";
    el.id = "p" + id;
    el.innerHTML = `<b></b><video autoplay playsinline ${id === sock.id ? "muted" : ""}></video><img hidden alt=""><span></span><div class="waveform" hidden aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>`;
    el.querySelector("b").textContent = name[0];
    el.querySelector("span").textContent = name;
    container.append(el);
    return el;
  }
  function connect(p, offer) {
    let el = person(p),
      pc = (peers[p.id] = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          ...(room.turn ? [room.turn] : []),
        ],
      }));
    pc.el = el;
      el.querySelector("video").muted = false;
    pc.queue = [];
    pc.onconnectionstatechange = () => {
      el.querySelector("span").textContent =
        p.name + " · " + pc.connectionState;
    };
    pc.onicecandidate = (e) => {
      if (e.candidate)
        sock?.emit("signal", { id: p.id, data: { candidate: e.candidate } });
    };
    pc.ontrack = (e) => {
      let v = el.querySelector("video");
      v.srcObject ??= new MediaStream();
      v.srcObject.addTrack(e.track);
      if (e.track.kind === "video") {
        e.track.onunmute = () => (el.querySelector("b").hidden = true);
        e.track.onmute = () => (el.querySelector("b").hidden = false);
      }
      v.play().catch(() => {
        el.onclick = () => v.play();
        el.querySelector("span").title = "Tap to play";
      });
    };
    if (offer) {
      pc.addTransceiver("video", { direction: "sendrecv" });
      sendSDP(p.id, pc);
    }
  }
  async function sendSDP(id, pc) {
    await pc.setLocalDescription();
    sock?.emit("signal", { id, data: { description: pc.localDescription } });
  }
  socket.on("peer", (p) => connect(p, false));
  socket.on("gone", (id) => {
    peers[id]?.close();
    delete peers[id];
    document.getElementById("p" + id)?.remove();
  });
  socket.on("signal", async ({ id, data }) => {
    let pc = peers[id];
    if (!pc) return;
    if (data.description) {
      await pc.setRemoteDescription(data.description);
      if (data.description.type === "offer") {
        for (let t of pc.getTransceivers()) {
          t.direction = "sendrecv";
          await t.sender.replaceTrack(
            stream.getTracks().find((a) => a.kind === t.receiver.track.kind) ||
              null,
          );
        }
        await sendSDP(id, pc);
      }
      for (let c of pc.queue) await pc.addIceCandidate(c);
      pc.queue = [];
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
      else pc.queue.push(data.candidate);
    }
  });
  let audioCtx,
    liveInput,
    micSource,
    micProcessor,
    micGain,
    relayTimer,
    relaying = false;
  function stopRelay() {
    clearInterval(relayTimer);
    relaying = false;
  }
  async function relay() {
    relaying = relayMode;
    clearInterval(relayTimer);
    for (let pc of Object.values(peers)) {
      pc.el.querySelector("img").hidden = true;
    }
    if (!relaying) return;
    const local = document.getElementById("p" + sock.id).querySelector("video");
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    if (stream.getVideoTracks().length)
      relayTimer = setInterval(() => {
        if (!local.videoWidth) return;
        canvas.getContext("2d").drawImage(local, 0, 0, 320, 240);
        sock?.volatile.emit("frame", canvas.toDataURL("image/jpeg", 0.55));
      }, 150);
  }
  function setupRelay(socket) {
    socket.on("frame", (id, data) => {
      if (
        !relaying ||
        !peers[id] ||
        typeof data !== "string" ||
        !data.startsWith("data:image/jpeg;base64,")
      )
        return;
      let img = peers[id].el.querySelector("img");
      img.hidden = false;
      img.src = data;
      clearTimeout(img.t);
      img.t = setTimeout(() => (img.hidden = true), 1000);
    });
  }

  const local = person({ id: sock.id, name: "You" });
  local.querySelector("video").srcObject = stream;
  setupRelay(socket);
  socket.on("pcm", (id, data) => {
    if (id === sock.id || !peers[id] || data.byteLength !== 8192) return;
    if (!audioCtx || audioCtx.state !== "running") return;
    const buf = audioCtx.createBuffer(1, 2048, 16000);
    buf.copyToChannel(new Float32Array(data), 0);
    const out = audioCtx.createBufferSource();
    out.buffer = buf;
    out.connect(audioCtx.destination);
    const pc = peers[id];
    if (
      !pc.next ||
      pc.next < audioCtx.currentTime ||
      pc.next > audioCtx.currentTime + 0.6
    )
      pc.next = audioCtx.currentTime + 0.08;
    out.start(pc.next);
    pc.next += buf.duration;
  });
  room.people
    .filter((x) => x.id !== socket.id)
    .forEach((x) => connect(x, true));
  async function enableAudio() {
    if (!audioCtx) audioCtx = new AudioContext();
    await audioCtx.resume();
  }
  function stopAudioSender() {
    if (micProcessor) micProcessor.onaudioprocess = null;
    micProcessor?.disconnect();
    micSource?.disconnect();
    micGain?.disconnect();
    micSource = null;
    micProcessor = null;
    micGain = null;
  }
  function startAudioSender(input = stream, onLevel) {
    stopAudioSender();
    if (!audioCtx || !input.getAudioTracks().length) return;
    micSource = audioCtx.createMediaStreamSource(
      new MediaStream(input.getAudioTracks()),
    );
    micProcessor = audioCtx.createScriptProcessor(2048, 1, 1);
    micGain = audioCtx.createGain();
    micGain.gain.value = 0;
    const relaySamples = roomPackets(audioCtx.sampleRate, buffer => sock.volatile.emit("pcm", buffer));
    micProcessor.onaudioprocess = (e) => {
      if (audioCtx.state !== "running") return;
      const samples = e.inputBuffer.getChannelData(0);
      let energy = 0;
      for (let i = 0; i < samples.length; i++) energy += samples[i] ** 2;
      const rms = Math.sqrt(energy / samples.length);
      onLevel?.(Math.min(100, Math.round(rms * 800)));
      local.classList.toggle("speaking", rms > 0.008);
      relaySamples(samples);
    };
    micSource.connect(micProcessor);
    micProcessor.connect(micGain);
    micGain.connect(audioCtx.destination);
  }
  async function toggle(kind, screen = false) {
    if (kind === "video" && screen && stream.getVideoTracks().length) {
      throw Error("Turn off camera first");
    }
    let old = stream.getTracks().find((t) => t.kind === kind),
      track = null;
    if (old) {
      stream.removeTrack(old);
      old.stop();
    }
    if (!old || screen) {
      const input = screen
        ? await navigator.mediaDevices.getDisplayMedia({ video: true })
        : await navigator.mediaDevices.getUserMedia({ [kind]: true });
      track = input.getTracks()[0];
      if (disposed) {
        track.stop();
        return;
      }
      stream.addTrack(track);
      track.onended = () => {
        if (!disposed) {
          toggle(kind);
          ended(kind);
        }
      };
    }
    if (kind === "audio") {
      if (track) {
        await enableAudio();
        startAudioSender();
      } else {
        stopAudioSender();
        local.classList.remove("speaking");
      }
    }
    for (const pc of Object.values(peers))
      await pc
        .getTransceivers()
        .find((t) => t.receiver.track.kind === kind)
        ?.sender.replaceTrack(track);
    local.querySelector("b").hidden = !!stream.getVideoTracks().length;
    if (relayMode) await relay();
    return !!track;
  }
  return {
    toggle,
    enableAudio,
    attachMic(input, onLevel) {
      liveInput = input;
      startAudioSender(input, onLevel);
    },
    detachMic() {
      liveInput = null;
      stopAudioSender();
      local.classList.remove("speaking");
    },
    recordingStream: stream,
    relay: (on) => {
      relayMode = on;
      return relay();
    },
    close() {
      if (disposed) return;
      disposed = true;
      liveInput?.getTracks().forEach(track => track.stop());
      stopRelay();
      stopAudioSender();
      stream.getTracks().forEach((t) => t.stop());
      Object.values(peers).forEach((pc) => pc.close());
      audioCtx?.close();
      container.replaceChildren();
    },
  };
}
