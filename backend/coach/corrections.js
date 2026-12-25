const rules = [
  [
    /\bI (?:is|are)\b/gi,
    "I am",
    "“I” ke saath present tense mein “am” lagta hai.",
  ],
  [
    /\b(we|they|you|people|students|jobs|skills) is\b/gi,
    "$1 are",
    "Is subject ke saath “are” use karein. Jaise “students are ready”.",
  ],
  [
    /\b(he|she|it) are\b/gi,
    "$1 is",
    "He, she aur it singular hain. Inke saath “is” aata hai.",
  ],
  [
    /\b(he|she|it) (?:do not|don’t|don't)\b/gi,
    "$1 does not",
    "Present tense mein he, she ya it ke saath “does not” aur verb ki base form use hoti hai.",
  ],
  [
    /\b(I|we|they|you|people|students) has\b/gi,
    "$1 have",
    "Is subject ke saath “have” lagta hai. “Has” he, she ya it ke saath aata hai.",
  ],
  [
    /\bI am (agree|disagree)\b/gi,
    "I $1",
    "Agree aur disagree khud verbs hain. Apna opinion dene ke liye “I agree” ya “I disagree” boliye.",
  ],
  [
    /\bdiscuss about\b/gi,
    "discuss",
    "“Discuss” ke baad topic seedha aata hai. “Talk about” bhi bol sakte hain.",
  ],
  [
    /\baccording to me\b/gi,
    "in my opinion",
    "Apni rai rakhne ke liye “in my opinion” zyada natural lagta hai.",
  ],
  [
    /\bmore (better|easier|faster|worse)\b/gi,
    "$1",
    "Yeh word pehle se comparison dikhata hai. “More” lagane se comparison do baar aa jata hai.",
  ],
  [
    /\b(can|should|will|must|could|would) able to\b/gi,
    "$1 be able to",
    "Modal ke baad “be able to” use karein. “Will be able to” ek example hai.",
  ],
  [
    /\b(can|should|will|must|could|would) (helps|makes|replaces|creates|gives|takes|improves|changes|works|reduces|increases)\b/gi,
    (_, m, v) => m + " " + v.slice(0, -1),
    "Can, will aur should ke baad base verb aata hai. Jaise “can help”, “can helps” nahi.",
  ],
  [
    /\b(did|did not|didn’t|didn't) went\b/gi,
    "$1 go",
    "“Did” past tense dikha raha hai. Uske baad “go” use hota hai.",
  ],
  [
    /\b(um+|uh+)[, ]+/gi,
    "",
    "Filler ki jagah thoda pause lein. Agla point sunne mein clear lagega.",
  ],
  [
    /\b(the|i|we|this|and|because|so)\s+\1\b/gi,
    "$1",
    "Agar emphasis dena maksad nahi tha, repeated word hata sakte hain.",
  ],
  [/मुझे लगता हैं/g, "मुझे लगता है", "“मुझे लगता है” में “लगता” एकवचन है, इसलिए “है” आएगा।"],
  [/हम लोग है(?!ं)/g, "हम लोग हैं", "“हम लोग” बहुवचन है, इसलिए “हैं” लगाइए।"],
  [/मैं (मानता|मानती|सोचता|सोचती) है(?!ं)/g, "मैं $1 हूँ", "“मैं” के साथ “हूँ” आता है।"],
];
module.exports = function review({ text, voice }) {
  let better = text,
    changes = [];
  for (const [pattern, replacement, why] of rules) {
    better = better.replace(pattern, (from, ...args) => {
      const to =
        typeof replacement === "function"
          ? replacement(from, ...args)
          : replacement.replace(/\$(\d)/g, (_, n) => args[n - 1]);
      if (!changes.some((c) => c.why === why)) changes.push({ from, to, why });
      return to;
    });
  }
  better = better
    .trim()
    .replace(/^\w/, (x) => x.toUpperCase())
    .replace(/\bi\b/g, "I");
  if (better && !/[.!?।]$/.test(better))
    better += /[\u0900-\u097f]/.test(better) ? "।" : ".";
  const next = !/because|since|क्योंकि|kyunki/i.test(text)
    ? "Apni baat ke baad “because” ya “kyunki” bolkar ek reason jodiye."
    : !/example|instance|जैसे|उदाहरण|jaise/i.test(text)
      ? "Reason ke baad ek example dein. Batayein ki kis par kya asar padega."
      : "Ab doosre viewpoint ko acknowledge karein aur batayein ki aapki rai kab badal sakti hai.";
  return { text, voice, better, changes, next };
};
