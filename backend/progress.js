const tips = [
  "Break long sentences into short points. Replace fillers with brief pauses.",
  "Connect your example directly to the question.",
  "Give a reason and a concrete example, then address a possible objection.",
  "Name a point a speaker made and ask one follow-up question.",
  "Invite someone else to speak after your point.",
  "Pause between ideas and avoid repeated words.",
];
function weakest(r) {
  return r.scores
    .map((v, i) => [v ?? 101, i])
    .sort((a, b) => a[0] - b[0])[0][1];
}

const day = 86400000;
module.exports = function progress(reports, timeZone, now = Date.now()) {
  let calendar;
  try {
    calendar = new Intl.DateTimeFormat("sv-SE", { timeZone });
  } catch {
    calendar = new Intl.DateTimeFormat("sv-SE");
  }
  const localDay = (date) => Date.parse(calendar.format(date)) / day;
  const days = new Set(reports.map(r => localDay(r.date)));
  let cursor = localDay(now), streak = 0;
  if (!days.has(cursor)) cursor--;
  while (days.has(cursor--)) streak++;
  const count = reports.length;
  return {
    history: reports.map(r => {
      const low = weakest(r);
      return { ...r, low, tip: tips[low] };
    }),
    progress: {
      streak,
      recent: reports.filter(r => now - r.date < 7 * day).length,
      average: count ? Math.round(reports.reduce((sum,r) => sum + r.total, 0) / count) : null,
      xp: count * 20,
      badge: count >= 10 ? "Consistent learner" : count ? "First discussion" : null,
    },
  };
};
