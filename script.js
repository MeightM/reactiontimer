(() => {
  const STATES = Object.freeze({
    IDLE: "idle",
    WAITING: "waiting",
    READY: "ready",
    RESULT: "result",
  });

  const BEST_KEY = "reaction_best5";

  const stateLabelEl = document.getElementById("stateLabel");
  const messageEl = document.getElementById("message");
  const clickAreaEl = document.getElementById("clickArea");
  const clickAreaTextEl = document.getElementById("clickAreaText");
  const startBtn = document.getElementById("startBtn");
  const resetScoresBtn = document.getElementById("resetScoresBtn");
  const scoresListEl = document.getElementById("scoresList");

  let state = STATES.IDLE;

  // Single timeout id for waiting -> ready transition.
  let pendingGoTimeoutId = null;

  // Start time recorded exactly when entering ready.
  let startTime = 0;

  // Data used by result rendering.
  let lastResult = {
    valid: false,
    reactionMs: null,
    message: "",
  };

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function clearPendingGoTimeout() {
    if (pendingGoTimeoutId !== null) {
      clearTimeout(pendingGoTimeoutId);
      pendingGoTimeoutId = null;
    }
  }

  function loadBestScores() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return [];

      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];

      return parsed
        .filter((value) => Number.isFinite(value) && value > 0)
        .map((value) => Math.round(value))
        .sort((a, b) => a - b)
        .slice(0, 5);
    } catch {
      return [];
    }
  }

  function saveBestScores(scores) {
    localStorage.setItem(BEST_KEY, JSON.stringify(scores));
  }

  function recordBestScore(reactionMs) {
    const updated = [...loadBestScores(), reactionMs]
      .sort((a, b) => a - b)
      .slice(0, 5);

    saveBestScores(updated);
  }

  function spawnConfetti() {
    const colors = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#a855f7"];
    const particleCount = 120;

    for (let i = 0; i < particleCount; i += 1) {
      const particle = document.createElement("div");
      const size = randomInt(6, 12);

      particle.style.position = "fixed";
      particle.style.left = `${Math.random() * 100}vw`;
      particle.style.bottom = "-16px";
      particle.style.width = `${size}px`;
      particle.style.height = `${size}px`;
      particle.style.backgroundColor = colors[randomInt(0, colors.length - 1)];
      particle.style.borderRadius = Math.random() > 0.5 ? "50%" : "2px";
      particle.style.pointerEvents = "none";
      particle.style.zIndex = "9999";
      particle.style.transform = `translateX(0) rotate(0deg)`;

      document.body.appendChild(particle);

      const drift = randomInt(-180, 180);
      const fallDuration = randomInt(900, 1600);
      const rotation = randomInt(180, 720);

      particle.animate(
        [
          { transform: "translateY(0) translateX(0) rotate(0deg)", opacity: 1 },
          {
            transform: `translateY(-${window.innerHeight + 30}px) translateX(${drift}px) rotate(${rotation}deg)`,
            opacity: 0.9,
          },
        ],
        {
          duration: fallDuration,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          fill: "forwards",
        }
      );

      setTimeout(() => {
        particle.remove();
      }, fallDuration + 60);
    }
  }

  function renderScores() {
    const scores = loadBestScores();
    scoresListEl.innerHTML = "";

    for (let i = 0; i < 5; i += 1) {
      const li = document.createElement("li");
      li.textContent = scores[i] !== undefined ? `${scores[i]} ms` : "-";
      scoresListEl.appendChild(li);
    }
  }

  function applyVisualState(nextState) {
    clickAreaEl.classList.remove(
      STATES.IDLE,
      STATES.WAITING,
      STATES.READY,
      STATES.RESULT
    );
    clickAreaEl.classList.add(nextState);

    switch (nextState) {
      case STATES.IDLE:
        stateLabelEl.textContent = "State: Idle";
        messageEl.textContent = "Press Start, then click only when GO appears.";
        clickAreaTextEl.textContent = "Click Start to begin";
        startBtn.disabled = false;
        break;

      case STATES.WAITING:
        stateLabelEl.textContent = "State: Waiting";
        messageEl.textContent = "Wait... do not click yet.";
        clickAreaTextEl.textContent = "WAIT...";
        startBtn.disabled = true;
        break;

      case STATES.READY:
        stateLabelEl.textContent = "State: Ready";
        messageEl.textContent = "GO! Click now!";
        clickAreaTextEl.textContent = "GO!";
        startBtn.disabled = true;
        break;

      case STATES.RESULT:
        stateLabelEl.textContent = "State: Result";
        messageEl.textContent = lastResult.message;
        clickAreaTextEl.textContent = lastResult.valid
          ? `${lastResult.reactionMs} ms`
          : "Too soon!";
        startBtn.disabled = false;
        break;

      default:
        break;
    }
  }

  // Centralized FSM transition function.
  function setState(nextState) {
    if (!Object.values(STATES).includes(nextState)) return;

    // Any transition leaving waiting must clear pending timeout.
    if (state === STATES.WAITING && nextState !== STATES.WAITING) {
      clearPendingGoTimeout();
    }

    state = nextState;

    // Enter-state side effects.
    if (state === STATES.WAITING) {
      // Defensive clear to prevent multiple pending timers from rapid actions.
      clearPendingGoTimeout();

      const delay = randomInt(2000, 6000);
      pendingGoTimeoutId = setTimeout(() => {
        // Timeout callback only acts if still waiting.
        if (state !== STATES.WAITING) return;
        pendingGoTimeoutId = null;
        setState(STATES.READY);
      }, delay);
    }

    if (state === STATES.READY) {
      startTime = performance.now();
    }

    if (state === STATES.RESULT) {
      renderScores();
    }

    applyVisualState(state);
  }

  function handleStart() {
    // Start is only valid from idle or result.
    if (state !== STATES.IDLE && state !== STATES.RESULT) return;

    lastResult = {
      valid: false,
      reactionMs: null,
      message: "",
    };

    setState(STATES.WAITING);
  }

  function handleReactionAreaClick() {
    if (state === STATES.WAITING) {
      // Early click: false start, no score recorded.
      clearPendingGoTimeout();
      lastResult = {
        valid: false,
        reactionMs: null,
        message: "Too soon! (false start)",
      };
      setState(STATES.RESULT);
      return;
    }

    if (state === STATES.READY) {
      // Only first click in ready is counted.
      if (startTime === 0) return;

      const reactionMs = Math.round(performance.now() - startTime);
      startTime = 0;

      const previousBest = loadBestScores()[0] ?? Infinity;
      recordBestScore(reactionMs);
      const isNewHighScore = reactionMs < previousBest;

      lastResult = {
        valid: true,
        reactionMs,
        message: isNewHighScore
          ? `Your reaction time: ${reactionMs} ms - New high score!`
          : `Your reaction time: ${reactionMs} ms`,
      };

      if (isNewHighScore) {
        spawnConfetti();
      }

      setState(STATES.RESULT);
    }
  }

  function handleResetScores() {
    localStorage.removeItem(BEST_KEY);
    renderScores();

    if (state === STATES.RESULT && !lastResult.message) {
      messageEl.textContent = "Scores reset.";
    }
  }

  startBtn.addEventListener("click", handleStart);
  clickAreaEl.addEventListener("click", handleReactionAreaClick);
  clickAreaEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleReactionAreaClick();
    }
  });
  resetScoresBtn.addEventListener("click", handleResetScores);

  renderScores();
  setState(STATES.IDLE);
})();
