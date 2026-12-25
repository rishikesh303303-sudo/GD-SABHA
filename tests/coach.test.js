const test = require("node:test"),
  assert = require("node:assert/strict");
const review = require("../backend/coach/corrections"),
  score = require("../backend/coach/scoring");
test("multiple corrections keep the point and explain changes", () => {
  const r = review({ text: "I am agree that AI can helps people" });
  assert.equal(r.better, "I agree that AI can help people.");
  assert.equal(r.changes.length, 2);
});
test("Hindi agreement", () =>
  assert.equal(review({ text: "मुझे लगता हैं" }).better, "मुझे लगता है।"));
test("a report contains only the speaker’s transcript", () => {
  const r = score(
    { topic: "Education" },
    [
      { id: 1, text: "Students need practical skills", voice: true, time: 1 },
      { id: 2, text: "I agree", time: 2 },
    ],
    1,
    "skills",
  );
  assert.equal(r.lines.length, 1);
  assert.equal(r.lines[0].voice, true);
  assert.equal(r.expressed[0].covered, true);
});
