export const topics = [
  [
    "Technology",
    "Will AI replace human jobs?",
    "Which jobs involve tasks that are hard to automate?",
  ],
  [
    "Education",
    "Are degrees more important than skills?",
    "How would you hire a first-time applicant?",
  ],
  [
    "Economy",
    "Can India become a cashless economy?",
    "Who might be left out of digital payments?",
  ],
  [
    "Current affairs",
    "Should social media platforms verify every user?",
    "Consider both privacy and misinformation.",
  ],
  [
    "Business",
    "Is remote work better for productivity?",
    "Compare deep work and team collaboration.",
  ],
  [
    "Education",
    "Should schools ban smartphones?",
    "When can phones help students learn?",
  ],
  [
    "Technology",
    "Does technology make us less social?",
    "Compare online and in-person communities.",
  ],
  [
    "Business",
    "Should startups prioritize growth over profits?",
    "What changes when funding runs out?",
  ],
  [
    "Current affairs",
    "Should public transport be free?",
    "Which sources of funding could sustain it?",
  ],
  [
    "Economy",
    "Will a four-day week help the economy?",
    "Consider workers paid by the hour.",
  ],
  [
    "Education",
    "Can online classes replace classrooms?",
    "How do practical subjects differ?",
  ],
  [
    "Technology",
    "Should AI tools be allowed in exams?",
    "What should exams measure?",
  ],
];
const groups = {
  Technology:
    "Should schools teach coding from class one?|Should platforms ban deepfakes?|Is open-source software safer?|Can a digital identity protect privacy?|Should cities use facial recognition?|Should app stores allow alternative payments?|Will electric vehicles replace public transit?|Should AI-generated work earn copyright?|Are smart homes worth the privacy cost?",
  Education:
    "Should schools eliminate homework?|Do entrance tests reward coaching?|Should universities offer free tuition?|Should internships carry academic credit?|Is mother tongue instruction essential?|Should attendance be optional in college?|Are school uniforms useful?|Should exams be open book?|Should schools teach financial literacy?",
  Business:
    "Can ethical advertising increase profits?|Do founders make good CEOs?|Should companies disclose salaries?|Should managers be elected?|Do brands need celebrity endorsements?|Should unpaid internships be legal?|Is franchising better than building a brand?|Can local shops compete with e-commerce?|Should firms automate customer service?",
  Economy:
    "Should central banks issue digital currency?|Can universal basic income reduce poverty?|Do import duties help local industries?|Should farm loans be waived?|Does tourism benefit local residents?|Should public enterprises be privatized?|Can microfinance empower women?|Should governments cap rents?|Should luxury goods face higher taxes?",
  Environment:
    "Should cities ban private cars downtown?|Can nuclear power replace coal?|Are carbon offsets effective?|Should plastic packaging be taxed?|Should water use have household limits?|Can fast fashion become sustainable?|Should rooftop solar be mandatory?|Should forests have legal rights?|Should public money fund space travel before climate action?",
  Healthcare:
    "Should healthcare be free at the point of use?|Can telemedicine serve rural communities?|Should hospitals use AI for triage?|Should schools provide mental health days?|Should sugary drinks be taxed?|Can sports prevent burnout?|Should health insurers use fitness tracker data?|Should workplaces offer mandatory breaks?|Should ads for junk food target children?",
  Society:
    "Does social media reduce loneliness?|Is online activism effective?|Should voting be compulsory?|Should teenagers have screen time limits?|Should museums return historic artifacts?|Is a joint family better for children?|Can sports build national unity?|Should public spaces have CCTV?|Can flexible work reduce inequality?",
  Placement:
    "What makes a first job valuable?|Are technical skills enough for leadership?|Should hiring teams ignore college names?|Should interviews include group discussions?|Does job hopping improve careers?|Should graduates work in startups first?|Is a career gap a disadvantage?|Should entry-level jobs require experience?|Are coding interviews fair?",
  Ethics:
    "Is honesty always the best policy?|Should whistleblowers be anonymous?|Can a lie protect someone from harm?|Is animal testing ethical?|Should public figures have private lives?|Can algorithms be fair?|Should AI tutors disclose their identity?|Do companies owe workers retraining?|Should creators be paid for training data?",
  Abstract:
    "Is silence a form of communication?|Is failure a better teacher than success?|Can freedom exist without rules?|Does competition harm creativity?|Is time more valuable than money?|Can simplicity be a strength?|Is curiosity more important than knowledge?|Is change always progress?|Do constraints help innovation?",
};
for (const [category, list] of Object.entries(groups))
  list
    .split("|")
    .forEach((t, i) =>
      topics.push([
        category,
        t,
        [
          "Who benefits and who bears the cost?",
          "Which real example supports your position?",
          "When would the opposing view be stronger?",
        ][i % 3],
      ]),
    );
export const styles = [
  ["bot", "#ddd3ff", "#ece6ff", "#6240c5"],
  ["cap", "#ffe0cb", "#ffeadb", "#af4d18"],
  ["money", "#bdeee2", "#d2f7ec", "#087362"],
];
