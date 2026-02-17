// -------- Config --------
const QUIZ_LENGTH = 15;
const SUBSKILLS = [
  "A_vs_An",
  "A_An_vs_The",
  "Zero_Article",
  "Unique_The",
  "Superlatives_Ordinals",
  "Fixed_Phrases",
];
const OPTIONS = ["a", "an", "the", "no article"];

let bank = [];
let askedIds = new Set();
let current = null;

let qIndex = 0;
let difficulty = 3;

let correctCount = 0;
const statsBySubskill = {}; // { subSkill: { correct, total } }

function $(id) { return document.getElementById(id); }
function show(id) { $(id).classList.remove("hidden"); }
function hide(id) { $(id).classList.add("hidden"); }

function initStats() {
  SUBSKILLS.forEach(s => statsBySubskill[s] = { correct: 0, total: 0 });
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Option B rotation for 15 questions:
// - first 12: two full cycles of 6
// - last 3: random subskills
function buildSubskillPlan() {
  const plan = [];
  plan.push(...SUBSKILLS);
  plan.push(...SUBSKILLS);
  const remaining = QUIZ_LENGTH - plan.length; // 3
  const rand = shuffle(SUBSKILLS).slice(0, Math.max(0, remaining));
  plan.push(...rand);
  return plan.slice(0, QUIZ_LENGTH);
}

let subskillPlan = [];

function pickQuestion(subSkill, diff) {
  // filter by subSkill + difficulty + not asked
  const candidates = bank.filter(q =>
    q.subSkill === subSkill &&
    q.difficulty === diff &&
    !askedIds.has(q.id)
  );

  if (candidates.length > 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // fallback: same subSkill, nearest difficulty not asked
  const fallback = bank
    .filter(q => q.subSkill === subSkill && !askedIds.has(q.id))
    .sort((a, b) => Math.abs(a.difficulty - diff) - Math.abs(b.difficulty - diff));

  return fallback.length > 0 ? fallback[0] : null;
}

function renderQuestion(q) {
  current = q;
  $("pill-progress").textContent = `Q ${qIndex + 1} / ${QUIZ_LENGTH}`;
  $("pill-difficulty").textContent = `Difficulty: ${difficulty}`;
  $("meta-subskill").textContent = `Sub-skill: ${q.subSkill}`;
  $("question-text").textContent = q.questionText;

  const optWrap = $("options");
  optWrap.innerHTML = "";

  // Render options as buttons
  OPTIONS.forEach(opt => {
    const btn = document.createElement("button");
    btn.className = "btn option-btn";
    btn.textContent = opt;
    btn.onclick = () => onAnswer(opt);
    optWrap.appendChild(btn);
  });

  hide("feedback");
  $("btn-next").disabled = true;
}

function lockOptions(lock) {
  const buttons = $("options").querySelectorAll("button");
  buttons.forEach(b => b.disabled = lock);
}

function onAnswer(selected) {
  if (!current) return;

  lockOptions(true);

  const isCorrect = selected === current.correctAnswer;
  askedIds.add(current.id);

  statsBySubskill[current.subSkill].total += 1;
  if (isCorrect) {
    statsBySubskill[current.subSkill].correct += 1;
    correctCount += 1;
  }

  // update difficulty (rule-based)
  if (isCorrect) difficulty = Math.min(5, difficulty + 1);
  else difficulty = Math.max(1, difficulty - 1);

  const fb = $("feedback");
  fb.classList.remove("hidden", "ok", "bad");
  fb.classList.add(isCorrect ? "ok" : "bad");
  fb.innerHTML = `
    <div><b>${isCorrect ? "Correct ✅" : "Wrong ❌"}</b></div>
    <div class="muted">Correct answer: <b>${current.correctAnswer}</b></div>
    <div style="margin-top:8px;">${current.explanation}</div>
  `;
  show("feedback");

  $("btn-next").disabled = false;
}

function next() {
  qIndex += 1;
  if (qIndex >= QUIZ_LENGTH) {
    finish();
    return;
  }
  serveNext();
}

function serveNext() {
  const targetSubskill = subskillPlan[qIndex];
  const q = pickQuestion(targetSubskill, difficulty);

  if (!q) {
    // If we ran out completely, try any question not asked.
    const any = bank.filter(x => !askedIds.has(x.id));
    if (any.length === 0) return finish();
    renderQuestion(any[Math.floor(Math.random() * any.length)]);
    return;
  }

  renderQuestion(q);
  lockOptions(false);
}

function finish() {
  hide("screen-quiz");
  show("screen-result");

  const pct = Math.round((correctCount / QUIZ_LENGTH) * 100);
  $("result-summary").innerHTML =
    `You scored <b>${correctCount}</b> out of <b>${QUIZ_LENGTH}</b> (<b>${pct}%</b>).`;

  const wrap = $("result-breakdown");
  wrap.innerHTML = "";

  SUBSKILLS.forEach(s => {
    const { correct, total } = statsBySubskill[s];
    const p = total ? Math.round((correct / total) * 100) : 0;

    const div = document.createElement("div");
    div.className = "break-item";
    div.innerHTML = `
      <div><b>${s}</b><div class="muted">${correct}/${total} correct</div></div>
      <div><b>${p}%</b></div>
    `;
    wrap.appendChild(div);
  });
}

function resetQuiz() {
  askedIds = new Set();
  qIndex = 0;
  difficulty = 3;
  correctCount = 0;
  initStats();
  subskillPlan = buildSubskillPlan();

  hide("screen-result");
  show("screen-quiz");
  serveNext();
}

// -------- App boot --------
async function loadBank() {
  try {
    const res = await fetch("./questions.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    // basic validation
    bank = data.filter(q =>
      q && typeof q.id === "number" &&
      SUBSKILLS.includes(q.subSkill) &&
      typeof q.difficulty === "number" &&
      typeof q.questionText === "string" &&
      OPTIONS.includes(q.correctAnswer)
    );

    if (bank.length < 60) {
      console.warn("Bank looks small; recommend 60+ for smooth adaptation.");
    }

    hide("screen-loading");
    show("screen-start");

  } catch (e) {
    $("screen-loading").innerHTML = `
      <h2>Could not load questions.json</h2>
      <p class="muted">Browsers often block local file fetch. Run a local server:</p>
      <pre class="muted">python -m http.server 8000</pre>
      <p class="muted">Then open: http://localhost:8000</p>
      <p class="muted">Error: ${String(e.message || e)}</p>
    `;
  }
}

$("btn-start").addEventListener("click", () => {
  hide("screen-start");
  resetQuiz();
});

$("btn-next").addEventListener("click", next);

$("btn-restart").addEventListener("click", () => {
  hide("screen-result");
  show("screen-start");
});

loadBank();
