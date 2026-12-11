// Class polls: pasted-survey parser, draft checks, share messages, link format.
import assert from "node:assert/strict";
import { draftProblems, parseSurvey, percent, pollEmail, pollLink, pollText } from "@/lib/polls";
import { describeChange } from "@/lib/organizer";

// 1. Typical email survey: title, intro, numbered questions, lettered / bulleted choices, hints.
const a = parseSurvey(`Orlando Friday plans
Help us plan the day before the Class Special Night.

1. What should we do Friday daytime?
a) Kennedy Space Center
b) Disney Springs
c) Pool day
2. Which nights work? (check all that apply)
- Wednesday
- Thursday
3. Any other ideas? (write-in)
`);
assert.equal(a.title, "Orlando Friday plans");
assert.equal(a.intro, "Help us plan the day before the Class Special Night.");
assert.equal(a.questions.length, 3);
assert.deepEqual(a.questions[0], { prompt: "What should we do Friday daytime?", kind: "single", options: ["Kennedy Space Center", "Disney Springs", "Pool day"] });
assert.equal(a.questions[1].kind, "multi");
assert.equal(a.questions[1].prompt, "Which nights work?");
assert.deepEqual(a.questions[1].options, ["Wednesday", "Thursday"]);
assert.deepEqual(a.questions[2], { prompt: "Any other ideas?", kind: "text", options: [] });
assert.deepEqual(draftProblems(a, null), []);

// 2. Unnumbered "?" lines, inline "Yes / No", plain lines as choices, Word/Forms bullets, no title.
const b = parseSurvey(`Will you come to Orlando? Yes / No / Maybe
Which hotel night do you arrive?
Tuesday
Wednesday
Thursday
☐ Friday
What T-shirt size?
• M
• L
• XL`);
assert.equal(b.title, "Class poll", "no title line -> default title");
assert.equal(b.questions.length, 3);
assert.deepEqual(b.questions[0].options, ["Yes", "No", "Maybe"]);
assert.equal(b.questions[0].prompt, "Will you come to Orlando?");
assert.deepEqual(b.questions[1].options, ["Tuesday", "Wednesday", "Thursday", "Friday"]);
assert.deepEqual(b.questions[2].options, ["M", "L", "XL"]);

// 3. Question with a single choice becomes a write-in; duplicates dropped; max 12 choices.
const c = parseSurvey(`Q1) Favorite teacher?\n- Mr. A\n2. Pick a number\n${Array.from({ length: 15 }, (_, i) => `- ${i + 1}`).join("\n")}\n- 1`);
assert.equal(c.questions[0].kind, "text");
assert.equal(c.questions[1].options.length, 12);

// 4. Nothing recognisable -> no questions.
assert.equal(parseSurvey("just some words\nand more").questions.length, 0);

// Draft checks
assert.deepEqual(draftProblems({ title: "ab", intro: "", questions: [] }, null), ["Give the poll a title.", "Add at least one question."]);
assert.ok(draftProblems({ title: "Poll", intro: "", questions: [{ prompt: "Q", kind: "single", options: ["one"] }] }, null)[0].includes("2 to 12"));
assert.ok(draftProblems(a, "2020-01-01T00:00:00Z")[0].includes("already passed"));

// Share text: link, no amounts or "$", subject under 120 chars.
const p = { title: "Friday daytime", intro: "Quick one.", code: "abc123", closes_at: "2027-01-15T04:59:00Z", questions: a.questions.map((q, i) => ({ ...q, id: `q${i}`, counts: [], responses: 0, mine: null })) };
assert.equal(pollLink("abc123"), "https://bhs87.com/poll?p=abc123");
const m = pollEmail(p);
assert.equal(m.subject, "BHS '87 class poll: Friday daytime");
assert.ok(m.body.includes("https://bhs87.com/poll?p=abc123"));
assert.ok(m.body.includes("It's 3 questions"));
assert.ok(m.body.includes("closes Thursday, January 14"));
assert.ok(!/\$|payment|free/i.test(m.subject + m.body), "spam-filter friendly");
assert.ok(pollText(p).startsWith(`BHS '87 class poll: "Friday daytime"`));
assert.equal(percent(1, 3), 33);
assert.equal(percent(0, 0), 0);

// Organizer change notices
assert.equal(describeChange({ action: "poll", name: "Shirts", reunion: null, old: null, new: "pending" }), 'sent the poll "Shirts" for approval');
assert.equal(describeChange({ action: "poll", name: "Shirts", reunion: null, old: "pending", new: "live" }), 'posted the poll "Shirts"');
console.log("polls: ok");

// ---------------------------------------------------------------- Class Awards survey (2026-12-11)
{
  const { computeAwards, tiebreakDraft, answerText, showMonth, draftProblems: dp } = await import("@/lib/polls");
  type Q = Parameters<typeof computeAwards>[0]["questions"][number];
  const q = (over: Partial<Q>): Q => ({ id: "x", prompt: "P", kind: "number", options: [], counts: [], responses: 0, mine: null, answers: [], awards: [], ...over });
  const poll = { questions: [
    q({ kind: "month", awards: [{ label: "Married the Longest", rule: "earliest" }, { label: "Newest Newlyweds", rule: "latest" }],
      answers: [{ name: "A", choices: [], text: null, month: "1990-06" }, { name: "B", choices: [], text: null, month: "1990-06" }, { name: "C", choices: [], text: null, month: "2024-02" }, { name: "D", choices: [], text: null, month: null }] }),
    q({ kind: "number", awards: [{ label: "Most Grandkids", rule: "most" }],
      answers: [{ name: "A", choices: [], text: null, number: 5 }, { name: "B", choices: [], text: null, number: 2 }, { name: "C", choices: [], text: null, number: 0 }, { name: "D", choices: [], text: null, number: 2 }] }),
    q({ kind: "number", awards: [{ label: "Most Pets", rule: "most" }], answers: [{ name: "A", choices: [], text: null, number: 0 }] }),
    q({ kind: "year", awards: [{ label: "First to Retire", rule: "earliest" }], answers: [{ name: "B", choices: [], text: null, number: 2019 }, { name: "A", choices: [], text: null, number: 2015 }] }),
    q({ kind: "yesno", options: ["Yes", "No"], awards: [{ label: "Service Member", rule: "yes" }],
      answers: [{ name: "A", choices: [0], text: "Navy" }, { name: "B", choices: [1], text: null }, { name: "D", choices: [0], text: null }] }),
    q({ kind: "text", awards: [{ label: "Farthest Traveled", rule: "judge" }], answers: [{ name: "A", choices: [], text: "Seoul" }, { name: "B", choices: [], text: "" }] }),
    q({ kind: "single", options: ["x", "y"], awards: [] }),
  ] };
  const r = computeAwards(poll);
  assert.equal(r.length, 7);
  const by = (l: string) => r.find((x) => x.label === l)!;
  assert.deepEqual(by("Married the Longest").leaders.map((e) => e.name), ["A", "B"]);
  assert.equal(by("Married the Longest").tie, true);
  assert.equal(by("Married the Longest").leaders[0].value, "Jun 1990");
  assert.deepEqual(by("Married the Longest").runnersUp.map((e) => e.name), ["C"]);
  assert.deepEqual(by("Newest Newlyweds").leaders.map((e) => e.name), ["C"]);
  assert.equal(by("Newest Newlyweds").tie, false);
  assert.deepEqual(by("Most Grandkids").leaders.map((e) => e.name), ["A"]);
  assert.deepEqual(by("Most Grandkids").runnersUp.map((e) => e.name), ["B", "D"]);
  assert.equal(by("Most Grandkids").answered, 3, "zeros don't count for 'most'");
  assert.deepEqual(by("Most Pets").leaders, [], "nobody with any pets: no leader");
  assert.deepEqual(by("First to Retire").leaders.map((e) => e.name), ["A"]);
  assert.deepEqual(by("Service Member").leaders.map((e) => e.name), ["A", "D"]);
  assert.equal(by("Service Member").tie, false);
  assert.deepEqual(by("Farthest Traveled").leaders, [{ name: "A", value: "Seoul" }]);

  const t = tiebreakDraft("Class Awards Survey", r)!;
  assert.equal(t.questions.length, 1);
  assert.equal(t.questions[0].kind, "single");
  assert.deepEqual(t.questions[0].options, ["A", "B"]);
  assert.match(t.questions[0].prompt, /^Married the Longest: tied at Jun 1990/);
  assert.deepEqual(dp(t, null), [], "the tie-break draft is ready to save");
  assert.equal(tiebreakDraft("x", r.filter((x) => !x.tie)), null);

  assert.equal(showMonth("2001-06"), "Jun 2001");
  assert.equal(answerText({ kind: "yesno", options: ["Yes", "No"] }, { choices: [0], text: "Army" }), "Yes (Army)");
  assert.equal(answerText({ kind: "number", options: [] }, { choices: [], text: null, number: 0 }), "0");
  // New types need no choices in the builder.
  assert.deepEqual(dp({ title: "Survey", intro: "", questions: [{ prompt: "How many?", kind: "number", options: [] }, { prompt: "Served?", kind: "yesno", options: [] }, { prompt: "When?", kind: "month", options: [] }] }, null), []);
  console.log("ok class awards");
}
