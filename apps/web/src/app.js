const STORAGE_KEY = "hadicoz_progress_v1";
const SESSION_TARGET = 10;

const el = {
  setupPanel: document.getElementById("setupPanel"),
  quizPanel: document.getElementById("quizPanel"),
  emptyState: document.getElementById("emptyState"),
  topicFilters: document.getElementById("topicFilters"),
  allTopicsList: document.getElementById("allTopicsList"),
  startBtn: document.getElementById("startBtn"),
  emptyBackBtn: document.getElementById("emptyBackBtn"),
  backToSetupBtn: document.getElementById("backToSetupBtn"),
  topic: document.getElementById("topic"),
  stem: document.getElementById("stem"),
  options: document.getElementById("options"),
  status: document.getElementById("status"),
  sheet: document.getElementById("explainSheet"),
  explain: document.getElementById("explainText"),
  source: document.getElementById("sourceText"),
  solved: document.getElementById("solvedCount"),
  correct: document.getElementById("correctCount"),
  review: document.getElementById("reviewCount"),
  nextBtn: document.getElementById("nextBtn"),
  card: document.getElementById("card"),
  progressBar: document.getElementById("progressBar"),
  sessionLabel: document.getElementById("sessionLabel"),
  summary: document.getElementById("summary"),
  summaryText: document.getElementById("summaryText"),
  restartBtn: document.getElementById("restartBtn")
};

const state = {
  questions: [],
  activeQuestions: [],
  selectedTopics: new Set(),
  queue: [],
  index: 0,
  solved: 0,
  correct: 0,
  review: 0,
  answered: false,
  touchStartX: 0,
  touchStartY: 0,
  touchEndX: 0,
  touchEndY: 0,
  isAnimating: false
};

function updateStats() {
  el.solved.textContent = String(state.solved);
  el.correct.textContent = String(state.correct);
  el.review.textContent = String(state.review);
  el.sessionLabel.textContent = `${Math.min(state.solved, SESSION_TARGET)} / ${SESSION_TARGET}`;
  const progress = Math.min((state.solved / SESSION_TARGET) * 100, 100);
  el.progressBar.style.width = `${progress}%`;
}

function saveProgress() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      solved: state.solved,
      correct: state.correct,
      review: state.review,
      queue: state.queue
    })
  );
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return;
    }
    const parsed = JSON.parse(raw);
    state.solved = Number(parsed.solved ?? 0);
    state.correct = Number(parsed.correct ?? 0);
    state.review = Number(parsed.review ?? 0);
    state.queue = Array.isArray(parsed.queue) ? parsed.queue : [];
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
}

function getCurrentQuestion() {
  return state.activeQuestions[state.index % state.activeQuestions.length];
}

function resetVisualState() {
  state.answered = false;
  el.status.textContent = "";
  closeExplanation();
}

function renderQuestion() {
  if (!state.activeQuestions.length) {
    return;
  }

  const q = getCurrentQuestion();
  resetVisualState();

  el.topic.textContent = q.topic;
  el.stem.textContent = q.stem;
  el.explain.textContent = q.explanation_short;
  el.source.textContent = `Kaynak: ${q.source}`;

  el.options.innerHTML = "";
  Object.entries(q.options).forEach(([key, value]) => {
    const btn = document.createElement("button");
    btn.className = "option";
    btn.type = "button";
    btn.dataset.key = key;
    btn.textContent = `${key}) ${value}`;
    btn.addEventListener("click", () => selectOption(btn, key));
    el.options.appendChild(btn);
  });
}

function markForReview(questionId, priority) {
  state.queue.push({ questionId, priority, at: Date.now() });
  state.review += 1;
}

function selectOption(selectedBtn, selectedKey) {
  if (state.answered || !state.activeQuestions.length) {
    return;
  }

  const q = getCurrentQuestion();
  state.answered = true;
  state.solved += 1;

  const buttons = [...document.querySelectorAll(".option")];
  buttons.forEach((btn) => {
    btn.classList.remove("selected");
    if (btn.dataset.key === q.correct_option) {
      btn.classList.add("correct");
    }
  });

  selectedBtn.classList.add("selected");

  if (selectedKey === q.correct_option) {
    state.correct += 1;
    el.status.textContent = "✅ Doğru. Yeni soruya geçmek için sola, eski soruya dönmek için sağa kaydır.";
  } else {
    selectedBtn.classList.add("wrong");
    markForReview(q.question_id, "high");
    el.status.textContent = `❌ Yanlış. Doğru cevap: ${q.correct_option}. Açıklama için yukarı kaydır.`;
  }

  updateStats();
  saveProgress();
  checkSessionComplete();
}

function openExplanation() {
  if (!state.answered) {
    el.status.textContent = "Önce bir şık seç, sonra açıklama için yukarı kaydır.";
    return;
  }

  el.sheet.classList.add("open");
  el.sheet.setAttribute("aria-hidden", "false");
}

function closeExplanation() {
  el.sheet.classList.remove("open");
  el.sheet.setAttribute("aria-hidden", "true");
}

async function animateCardTransition(direction, updateQuestion) {
  if (state.isAnimating || !state.activeQuestions.length) {
    return;
  }

  state.isAnimating = true;
  const leaveX = direction === "next" ? -80 : 80;
  const enterX = direction === "next" ? 80 : -80;

  await el.card
    .animate(
      [
        { transform: "translateX(0px)", opacity: 1 },
        { transform: `translateX(${leaveX}px)`, opacity: 0.35 }
      ],
      { duration: 180, easing: "ease", fill: "forwards" }
    )
    .finished.catch(() => null);

  updateQuestion();

  el.card.animate(
    [
      { transform: `translateX(${enterX}px)`, opacity: 0.35 },
      { transform: "translateX(0px)", opacity: 1 }
    ],
    { duration: 220, easing: "ease-out", fill: "forwards" }
  );

  state.isAnimating = false;
}

function evaluateSwipe() {
  const deltaX = state.touchEndX - state.touchStartX;
  const deltaY = state.touchEndY - state.touchStartY;
  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);

  if (absY > absX && absY > 45) {
    if (deltaY < 0) {
      openExplanation();
    } else {
      closeExplanation();
    }
    return;
  }

  if (absX > absY && absX > 45) {
    if (deltaX < 0) {
      moveNext("next");
    } else {
      movePrevious("prev");
    }
  }
}

function checkSessionComplete() {
  if (state.solved < SESSION_TARGET) {
    return;
  }

  el.summary.hidden = false;
  el.summaryText.textContent = `Bu oturumda ${state.solved} soru çözdün, ${state.correct} doğru yaptın. Tekrar kuyruğunda ${state.review} kayıt var.`;
}

function moveNext(direction = "next") {
  animateCardTransition(direction, () => {
    state.index = (state.index + 1) % state.activeQuestions.length;
    renderQuestion();
  });
}

function movePrevious(direction = "prev") {
  animateCardTransition(direction, () => {
    state.index = (state.index - 1 + state.activeQuestions.length) % state.activeQuestions.length;
    renderQuestion();
  });
}

function resetSessionState() {
  state.index = 0;
  state.solved = 0;
  state.correct = 0;
  state.review = 0;
  state.queue = [];
  state.answered = false;
  state.isAnimating = false;
  el.summary.hidden = true;
  updateStats();
  saveProgress();
}

function restartSession() {
  if (!state.activeQuestions.length) {
    return;
  }
  resetSessionState();
  renderQuestion();
}

function getSelectedTopics() {
  const checked = [...el.topicFilters.querySelectorAll("input[type='checkbox']:checked")];
  return checked.map((input) => input.value);
}

function showSetup() {
  el.setupPanel.hidden = false;
  el.quizPanel.hidden = true;
  el.emptyState.hidden = true;
}

function startQuiz() {
  const selected = getSelectedTopics();
  if (!selected.length) {
    el.startBtn.setCustomValidity("En az bir konu seçmelisin.");
    el.startBtn.reportValidity();
    return;
  }

  el.startBtn.setCustomValidity("");
  state.selectedTopics = new Set(selected);
  state.activeQuestions = state.questions.filter((q) => state.selectedTopics.has(q.topic));

  if (!state.activeQuestions.length) {
    el.setupPanel.hidden = true;
    el.quizPanel.hidden = true;
    el.emptyState.hidden = false;
    return;
  }

  resetSessionState();
  el.setupPanel.hidden = true;
  el.emptyState.hidden = true;
  el.quizPanel.hidden = false;
  renderQuestion();
}

function buildTopicFilters() {
  const topics = [...new Set(state.questions.map((q) => q.topic))].sort((a, b) => a.localeCompare(b, "tr"));

  el.topicFilters.innerHTML = "";
  el.allTopicsList.innerHTML = "";

  topics.forEach((topic) => {
    const label = document.createElement("label");
    label.className = "topic-pill";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = topic;
    input.checked = true;

    const text = document.createElement("span");
    text.textContent = topic;

    label.appendChild(input);
    label.appendChild(text);
    el.topicFilters.appendChild(label);

    const chip = document.createElement("span");
    chip.className = "topic-chip";
    chip.textContent = topic;
    el.allTopicsList.appendChild(chip);
  });
}

el.card.addEventListener("touchstart", (e) => {
  const t = e.changedTouches[0];
  state.touchStartX = t.screenX;
  state.touchStartY = t.screenY;
});

el.card.addEventListener("touchend", (e) => {
  const t = e.changedTouches[0];
  state.touchEndX = t.screenX;
  state.touchEndY = t.screenY;
  evaluateSwipe();
});

let mouseDown = false;
el.card.addEventListener("mousedown", (e) => {
  mouseDown = true;
  state.touchStartX = e.screenX;
  state.touchStartY = e.screenY;
});

el.card.addEventListener("mouseup", (e) => {
  if (!mouseDown) {
    return;
  }
  mouseDown = false;
  state.touchEndX = e.screenX;
  state.touchEndY = e.screenY;
  evaluateSwipe();
});

el.nextBtn.addEventListener("click", () => moveNext("next"));
el.restartBtn.addEventListener("click", restartSession);
el.startBtn.addEventListener("click", startQuiz);
el.backToSetupBtn.addEventListener("click", showSetup);
el.emptyBackBtn.addEventListener("click", showSetup);

async function init() {
  const response = await fetch("./data/questions.json");
  state.questions = await response.json();
  loadProgress();
  buildTopicFilters();
  updateStats();
  showSetup();
}

init();
