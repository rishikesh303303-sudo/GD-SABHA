# GD Sabha implementation checklist

## Existing group-speaker foundation

- [x] Atomically grant one room speaker lock on the Socket.IO server.
- [x] Gate group audio and completed-turn submission on server-issued permissions.
- [x] Release the lock on Stop & Review or disconnect; preserve hand raising.
- [x] Add active-speaker styling and consent-gated individual feedback.

## AI service health and administration

- [x] Add an admin-only `/api/health/ai` check for Gemini and Groq.
- [x] Report verified, failed, missing, and unverified service states without exposing keys.
- [x] Add database, backend, and Socket.IO status indicators to the admin dashboard.
- [x] Keep startup messages limited to configured/missing status; never claim unverified connectivity.

## Solo speaking practice

- [x] Add a dedicated topic/language/difficulty/category setup and recording page.
- [x] Capture real microphone audio continuously with elapsed time and waveform controls.
- [x] Transcribe with explicit Groq consent; support retry and correctable transcripts.
- [x] Generate and persist a consented Gemini report without requiring a typed transcript.

## Group turn persistence and evaluation

- [x] Persist each speaking turn, order, timestamps, participant, transcript, and processing status.
- [x] Transcribe completed audio asynchronously so the next speaker is never blocked.
- [x] Preserve failed/incomplete turns and provide retry rather than silently dropping them.
- [x] Let only the host end a discussion; wait for each participant's pending turns before analysis.
- [x] Generate private, evidence-based individual reports after each participant's explicit consent.

## Reports, resilience, and verification

- [x] Expand reports with validated AI evaluation, measurable metrics, corrections, and improvement plans.
- [x] Keep existing account, privacy, room, and progress behavior compatible.
- [x] Add focused backend, consent, persistence, concurrency, and multi-session tests.
- [x] Run the production build and automated tests.
- [ ] Verify real Gemini/Groq credentials and physical microphone playback; automated tests use mocked services and socket sessions.
