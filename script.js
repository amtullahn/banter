const ROUNDS_PER_DAY = 5;
const SPEED_LIMIT_SECONDS = 45;
const WORD_LIMIT = 20;

let POOL = [];

const $ = (id) => document.getElementById(id);

function createElement(tag, text = null, className = "") {
  const element = document.createElement(tag);

  if (text !== null) element.textContent = text;
  if (className) element.className = className;

  return element;
}

function dayKey(date) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

const now = new Date();
const today = dayKey(now);
const dayNum = Math.floor(
  Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5
);

let store = {
  streak: 0,
  last: null,
  best: 0,
  day: null,
  rounds: [],
  started: null,
  draft: "",
  prompts: null,
  seen: [],
};

try {
  // "comeback-court" is the game's old name; reading it keeps existing streaks.
  const saved =
    localStorage.getItem("banter") ?? localStorage.getItem("comeback-court");
  Object.assign(store, JSON.parse(saved) || {});
} catch (error) {}

if (store.day !== today) {
  Object.assign(store, {
    day: today,
    rounds: [],
    started: null,
    draft: "",
    prompts: null,
  });
}

function save() {
  try {
    localStorage.setItem("banter", JSON.stringify(store));
  } catch (error) {}
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error("The server returned an unreadable response.");
  }

  if (!response.ok) {
    throw new Error(result.error || `Request failed with status ${response.status}.`);
  }

  return result;
}

function promptForRound(index) {
  return (
    store.prompts?.[index] ||
    POOL[index][1][dayNum % POOL[index][1].length]
  );
}

async function generatePrompts() {
  try {
    const response = await postJson("/api/prompts", { seen: store.seen });

    const setups = response?.setups;
    if (
      !Array.isArray(setups) ||
      setups.length !== ROUNDS_PER_DAY ||
      !setups.every((setup) => typeof setup === "string" && setup.trim())
    ) {
      return false;
    }

    store.prompts = setups;
    store.seen = store.seen.concat(setups).slice(-50);
    save();
    return true;
  } catch (error) {
    console.error("Could not generate fresh prompts; using the backup collection.", error);
    return false;
  }
}

function totalScore() {
  return store.rounds.reduce((score, round) => score + round.points, 0);
}

function liveStreak() {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  return store.last === today || store.last === dayKey(yesterday)
    ? store.streak
    : 0;
}

function showCard() {
  const card = createElement("div", null, "card");
  $("app").replaceChildren(card);
  return card;
}

function addButton(container, text, onClick, className = "") {
  const button = createElement("button", text, className);
  button.onclick = () => onClick(button);
  container.append(button);
  return button;
}

$("how-to-play-button").addEventListener("click", () => {
  $("how-to-play-dialog").showModal();
});

function home() {
  const roundIndex = store.rounds.length;

  if (roundIndex >= ROUNDS_PER_DAY) return finish();
  if (store.started) return play();

  const card = showCard();
  card.append(
    createElement(
      "div",
      `Round ${roundIndex + 1} of ${ROUNDS_PER_DAY} · ${POOL[roundIndex][0]}`,
      "mute"
    ),
    createElement("p", "The 45-second clock starts when you reveal the prompt."),
    createElement(
      "div",
      `Streak: ${liveStreak()} · Score today: ${totalScore()}`,
      "mute"
    )
  );

  addButton(card, "Reveal prompt", async (button) => {
    if (!store.prompts) {
      button.disabled = true;
      button.textContent = "Writing new prompts…";
      await generatePrompts();
    }

    store.started = Date.now();
    save();
    play();
  });
}

function play() {
  const roundIndex = store.rounds.length;
  const card = showCard();

  card.append(
    createElement(
      "div",
      `Round ${roundIndex + 1} of ${ROUNDS_PER_DAY} · ${POOL[roundIndex][0]}`,
      "mute"
    ),
    createElement("p", promptForRound(roundIndex), "setup")
  );

  if (!store.prompts) {
    card.append(
      createElement(
        "div",
        "Today's prompts come from our backup collection.",
        "mute"
      )
    );
  }

  if (roundIndex === 3 && store.rounds.length) {
    card.append(
      createElement(
        "div",
        "Bonus challenge: work in something from an earlier round.",
        "mute"
      )
    );
  }

  const answerInput = createElement("textarea");
  answerInput.value = store.draft;
  answerInput.setAttribute("aria-label", "Your comeback");
  answerInput.placeholder = "Your comeback";
  answerInput.oninput = () => {
    store.draft = answerInput.value;
    save();
  };

  const clock = createElement("div", "", "mute");
  card.append(answerInput, clock);

  const updateClock = () => {
    if (!clock.isConnected) return;

    const elapsedSeconds = Math.floor((Date.now() - store.started) / 1000);
    clock.textContent =
      elapsedSeconds <= SPEED_LIMIT_SECONDS
        ? `${SPEED_LIMIT_SECONDS - elapsedSeconds}s left for the speed point`
        : "Speed point gone, take your time";

    setTimeout(updateClock, 500);
  };

  updateClock();

  addButton(card, "Send it", () => {
    const answer = answerInput.value.trim();

    if (!answer) {
      answerInput.focus();
      return;
    }

    const elapsedSeconds = (Date.now() - store.started) / 1000;
    const isQuick = elapsedSeconds <= SPEED_LIMIT_SECONDS;
    const isShort = answer.split(/\s+/).length <= WORD_LIMIT;

    judge(answer, isQuick, isShort);
  });

  answerInput.focus();
}

async function judge(answer, isQuick, isShort) {
  const roundIndex = store.rounds.length;
  const card = showCard();
  card.append(createElement("p", "The judge is thinking…"));

  let response;
  try {
    response = await postJson("/api/judge", {
      setup: promptForRound(roundIndex),
      answer,
      earlierAnswers: store.rounds.map((round) => round.answer),
    });
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : "";
    showJudgingUnavailable(
      answer,
      isQuick,
      isShort,
      `The AI judge couldn't be reached, so your answer hasn't been scored.${detail}`,
      true
    );
    return;
  }

  if (
    typeof response?.surprising !== "boolean" ||
    typeof response?.kind !== "boolean"
  ) {
    showJudgingUnavailable(
      answer,
      isQuick,
      isShort,
      "The AI judge returned an incomplete score, so your answer hasn't been scored.",
      true
    );
    return;
  }

  result({
    answer,
    quick: isQuick,
    short: isShort,
    surprising: response.surprising,
    kind: response.kind,
    feedback: String(response.feedback || ""),
    alternative: String(response.alternative || ""),
  });
}

function showJudgingUnavailable(answer, isQuick, isShort, explanation, canRetry = false) {
  const card = showCard();
  card.append(createElement("p", explanation), createElement("p", answer, "setup"));

  if (canRetry) {
    addButton(card, "Try AI again", () => {
      judge(answer, isQuick, isShort);
    });
  }

  addButton(card, "Back to answer", play, "alt");
}

function result(roundResult) {
  roundResult.points = [
    roundResult.quick,
    roundResult.short,
    roundResult.surprising,
    roundResult.kind,
  ].filter(Boolean).length;

  store.rounds.push(roundResult);
  store.started = null;
  store.draft = "";
  save();

  const card = showCard();
  card.append(createElement("h2", `${roundResult.points}/4`));

  const scoreList = createElement("ul");
  [
    ["Quick", roundResult.quick],
    ["Short", roundResult.short],
    ["Surprising", roundResult.surprising],
    ["Kind", roundResult.kind],
  ].forEach(([label, passed]) => {
    scoreList.append(createElement("li", `${passed ? "✅ " : "❌ "}${label}`));
  });
  card.append(scoreList);

  if (roundResult.feedback) {
    card.append(createElement("p", roundResult.feedback));
  }

  if (roundResult.alternative) {
    card.append(createElement("p", `Try: “${roundResult.alternative}”`));
  }

  addButton(
    card,
    store.rounds.length < ROUNDS_PER_DAY ? "Next round" : "See final score",
    home
  );
}

function finish() {
  if (store.last !== today) {
    store.streak = liveStreak() + 1;
    store.last = today;
  }

  store.best = Math.max(store.best, totalScore());
  save();

  const card = showCard();
  card.append(
    createElement("h2", `Final: ${totalScore()}/20`),
    createElement(
      "p",
      `Streak: ${store.streak} day${store.streak === 1 ? "" : "s"} · Best: ${store.best}/20`
    )
  );

  const scoreList = createElement("ul");
  store.rounds.forEach((round) => {
    scoreList.append(
      createElement("li", `${round.answer} (${round.points}/4)`)
    );
  });
  card.append(scoreList, createElement("p", "New prompts arrive tomorrow.", "mute"));

  const shareText = `Banter ${today}: ${totalScore()}/20, streak ${store.streak}`;
  addButton(
    card,
    "Copy score",
    (button) => {
      navigator.clipboard
        .writeText(shareText)
        .then(() => (button.textContent = "Copied"))
        .catch(() => (button.textContent = shareText));
    },
    "alt"
  );
}

async function loadPool() {
  try {
    const response = await fetch("pool.json");
    if (!response.ok) throw new Error("Could not load pool.json");

    POOL = await response.json();
    home();
  } catch (error) {
    const card = showCard();
    card.append(
      createElement(
        "p",
        "Could not load the prompt pool. Please refresh and try again."
      )
    );
  }
}

loadPool();
