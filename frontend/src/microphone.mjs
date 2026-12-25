export async function microphone() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
    throw Error("Open this room over HTTPS or localhost to use the microphone.");
  if (!window.MediaRecorder)
    throw Error("Recording is unavailable. Open the room in an updated Chrome, Edge or Safari browser.");
  const input = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  if (input.getAudioTracks()[0]?.readyState !== "live") {
    input.getTracks().forEach(track => track.stop());
    throw Error("No active microphone. Reconnect your input device and try again.");
  }
  return input;
}

export function micError(e) {
  switch (e.name) {
    case "SecurityError":
    case "NotAllowedError":
      return "Microphone blocked. Open site settings beside the address bar, allow Microphone, and check your system microphone privacy settings.";
    case "NotFoundError":
      return "No microphone detected. Connect a microphone and select it in browser settings.";
    case "NotReadableError":
    case "AbortError":
      return "Cannot read the microphone. Close other calling apps and check your selected input device.";
    case "NotSupportedError":
      return "This browser cannot record the selected audio format. Try an updated browser.";
    default:
      return e.message || "Could not open the microphone. Check the selected input device.";
  }
}

export function audioRecorder(stream) {
  const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]
    .find(type => MediaRecorder.isTypeSupported(type));
  return new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 48000 });
}

// Each turn owns its chunks until the final dataavailable event, even if
// another turn has already begun.
export function capture(stream) {
  const recorder = audioRecorder(stream);
  const parts = [];
  let problem;
  const done = new Promise(resolve => {
    recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
    recorder.onerror = e => { problem = e.error; };
    recorder.onstop = () => resolve({
      blob: new Blob(parts, { type: (recorder.mimeType || parts[0]?.type || "audio/webm").split(";")[0] }),
      problem,
    });
  });
  recorder.start(1000);
  return () => {
    if (recorder.state !== "inactive") recorder.stop();
    return done;
  };
}

// The room protocol uses 2048 mono samples per packet at 16 kHz.
// Let the browser open the device at its native rate, then downsample
// across callback boundaries without dropping partial packets.
export function roomPackets(rate, emit) {
  let packet = new Float32Array(2048);
  let index = 0, phase = 0, sum = 0, count = 0;
  return samples => {
    for (const sample of samples) {
      sum += sample;
      count++;
      phase += 16000;
      if (phase < rate) continue;
      phase -= rate;
      packet[index++] = sum / count;
      sum = count = 0;
      if (index === packet.length) {
        emit(packet.buffer);
        packet = new Float32Array(2048);
        index = 0;
      }
    }
  };
}
