// Only the isolated in-memory integration test server uses these provider doubles.
const coach = require("../backend/coach/cloud");
coach.transcribeAudio = async buffer => buffer.toString();
let calls = 0;
coach.evaluateTranscript = async ({ turns }) => {
  if (++calls === 1) throw Error("Simulated provider outage");
  return {
    summary: turns.map(t => t.text).join("|"),
    scores: { clarity: 80, relevance: 75, reasoning: 80, listening: null, teamwork: null, fluency: 70 },
  };
};
require("../backend/server");
