const test = require("node:test");
const assert = require("node:assert/strict");
const progress = require("../backend/progress");

test("progress uses local dates, counted scores and a rolling week", () => {
  const now = Date.parse("2026-12-25T19:00:00Z");
  const reports = [0, 1, 168].map(hours => ({
    date: now - hours * 3600000, scores: [null, 80, 60], total: 70,
  }));
  const result = progress(reports, "Asia/Kolkata", now);
  assert.deepEqual(result.progress, {
    streak: 2, recent: 2, average: 70, xp: 60, badge: "First discussion",
  });
  assert.equal(result.history[0].low, 2);
  assert.equal(progress(reports, "UTC", now).progress.streak, 1);
  assert.equal(progress([], "UTC", now).progress.average, null);
});
