const review = require("./corrections");
const words = (t) => t.toLowerCase().match(/[\p{L}\p{M}\d]+/gu) || [];
const nlp = require("wink-nlp")(require("wink-eng-lite-web-model")),
  its = nlp.its;
function keys(text) {
  const terms = new Set(
    words(text).filter((w) => /\p{Script=Devanagari}/u.test(w)),
  );
  nlp
    .readDoc(text)
    .tokens()
    .each((t) => {
      if (["NOUN", "PROPN", "ADJ", "VERB", "NUM"].includes(t.out(its.pos)))
        terms.add(t.out(its.lemma).toLowerCase());
    });
  return terms;
}
const overlap = (a, b) => [...a].filter((x) => b.has(x)).length;
function analyze(room, turns, id, ideas) {
  let mine = turns.filter((x) => x.id === id),
    other = turns.filter((x) => x.id !== id),
    t = mine.map((x) => x.text).join(" "),
    w = words(t),
    k = keys(t),
    n = w.length;
  let fillers = w.filter((x) =>
    ["um", "uh", "umm", "like", "basically", "मतलब"].includes(x),
  ).length;
  let counter =
    /\b(but|however|disagree|although|yet|whereas|instead)\b|लेकिन|मगर/i.test(t);
  let evidence =
    /because|example|therefore|since|hence|such as|\d|क्योंकि|उदाहरण/i.test(t);
  let prior = new Set(),
    response = false;
  for (const x of turns) {
    let terms = keys(x.text);
    if (x.id !== id) for (const term of terms) prior.add(term);
    else if (overlap(terms, prior) >= 2) response = true;
  }
  let repeated = w.filter((x, i) => x === w[i - 1]).length,
    hits = overlap(k, keys(room.topic));
  let expressed = ideas
    .split("\n")
    .filter((x) => x.trim())
    .map((x) => ({ idea: x, covered: overlap(keys(x), k) > 0 }));
  let scores = [
    55 + Math.min(n, 35) - fillers * 5 - repeated * 4,
    25 + hits * 25 + Math.min(n, 20),
    25 + 35 * evidence + 25 * counter + Math.min(n / 3, 15),
    other.length ? 25 + 50 * response + 15 * /agree|point|सहमत/i.test(t) : null,
    25 + mine.length * 15 + Math.min(n, 35),
    mine.some((x) => x.voice)
      ? 85 - fillers * 6 - repeated * 6 + Math.min(n / 4, 15)
      : null,
  ].map((x) =>
    x === null ? null : Math.round(Math.max(0, Math.min(100, x, n * 6))),
  );
  const weights = [20, 20, 20, 15, 15, 10];
  const seconds = mine.reduce((a, x) => a + (x.duration || 0), 0);
  const recorded = mine
    .filter((x) => x.duration)
    .reduce((a, x) => a + words(x.text).length, 0);
  return {
    topic: room.topic,
    date: Date.now(),
    scores,
    total: Math.round(
      scores.reduce((a, b, i) => a + b * weights[i], 0) /
        scores.reduce((a, b, i) => (b === null ? a : a + weights[i]), 0),
    ),
    seconds: Math.round(seconds),
    wpm: seconds ? Math.round((recorded * 60) / seconds) : null,
    n,
    fillers,
    counter,
    response,
    expressed,
    turns: mine.length,
    lines: mine.slice(-40).map((x) => ({ ...review(x), time: x.time })),
  };
}
module.exports = analyze;
