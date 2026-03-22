const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const START = 301;
const SIZE = 520;
const R = 240;

const rings = {
  doubleOuter: R,
  doubleInner: R * 0.92,
  tripleOuter: R * 0.58,
  tripleInner: R * 0.5,
  outerBull: R * 0.1,
  innerBull: R * 0.05,
};

const state = {
  setup: true,
  finished: false,
  count: 2,
  draft: [
    { name: "Player 1", photo: null },
    { name: "Player 2", photo: null },
  ],
  players: [],
  current: 0,
  turn: [],
  turnStart: START,
  activePhotoMenu: null,
  zoom: 1,
  panX: 0,
  panY: 0,
  minZoom: 1,
  maxZoom: 2.5,
  nextPulse: false,
  winOrder: 0,
};

function clamp(n, a, b) {
  return Math.min(b, Math.max(a, n));
}

function avg(arr) {
  if (!arr || !arr.length) return "0.00";
  return (arr.reduce((sum, item) => sum + item.score, 0) / arr.length).toFixed(2);
}

function anglePos(deg, r, c = SIZE / 2) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: c + Math.cos(rad) * r,
    y: c + Math.sin(rad) * r,
  };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function shrinkImage(file, size = 128, quality = 0.82) {
  const img = await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = reject;
    image.src = url;
  });

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const s = Math.min(img.width, img.height);
  const sx = (img.width - s) / 2;
  const sy = (img.height - s) / 2;

  ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
  return canvas.toDataURL("image/jpeg", quality);
}

function setPlayerCount(n) {
  const next = clamp(n, 1, 8);
  state.count = next;
  state.draft = Array.from({ length: next }, (_, i) => {
    return state.draft[i] || { name: `Player ${i + 1}`, photo: null };
  });
  render();
}

function patchDraft(index, patch) {
  state.draft = state.draft.map((item, i) => (i === index ? { ...item, ...patch } : item));
  render();
}

function setPhoto(index, photo) {
  patchDraft(index, { photo });
}

function resetBoardZoom() {
  state.zoom = 1;
  state.panX = 0;
  state.panY = 0;
}

function playerWon(player) {
  return !!player && player.remaining === 0;
}

function crownHtml(player) {
  return playerWon(player) ? `<span class="winner-crown" title="Voittanut">👑</span>` : "";
}

function startGame() {
  state.players = state.draft.slice(0, state.count).map((p, i) => ({
    id: i + 1,
    name: (p.name || "").trim() || `Player ${i + 1}`,
    photo: p.photo,
    remaining: START,
    throws: [],
    wonAt: null,
  }));

  state.current = 0;
  state.turn = [];
  state.turnStart = START;
  state.setup = false;
  state.finished = false;
  state.activePhotoMenu = null;
  state.nextPulse = false;
  state.winOrder = 0;
  resetBoardZoom();
  render();
}

function currentPlayer() {
  return state.players[state.current] || null;
}

function nextPlayerData() {
  if (!state.players.length) return null;
  return state.players[(state.current + 1) % state.players.length] || null;
}

function throwDotsHtml() {
  let dots = "";

  for (let i = 0; i < 3; i++) {
    dots += `<span class="throw-dot ${i < state.turn.length ? "used" : ""}"></span>`;
  }

  return `<div class="throw-dots">${dots}</div>`;
}

function addThrow(shot) {
  if (!state.players.length) return;
  if (state.turn.length >= 3) return;

  const player = currentPlayer();
  if (!player || playerWon(player)) return;

  const nextRemaining = player.remaining - shot.score;

  if (nextRemaining < 0) {
    state.players = state.players.map((p, i) =>
      i === state.current
        ? { ...p, remaining: state.turnStart }
        : p
    );

    state.turn = [];
    render();
    return;
  }

  let justWon = false;

  state.players = state.players.map((p, i) => {
    if (i !== state.current) return p;

    const updated = {
      ...p,
      remaining: nextRemaining,
      throws: [...p.throws, shot],
    };

    if (nextRemaining === 0 && p.wonAt === null) {
      state.winOrder += 1;
      updated.wonAt = state.winOrder;
      justWon = true;
    }

    return updated;
  });

  state.turn = [...state.turn, shot];
  render();

  if (justWon) {
    // Pelaaja voitti, mutta peli jatkuu kunnes käyttäjä painaa End Game
  }
}

function undoThrow() {
  if (!state.players.length || !state.turn.length) return;

  const lastShot = state.turn[state.turn.length - 1];

  state.players = state.players.map((p, i) => {
    if (i !== state.current) return p;

    const restoredRemaining = p.remaining + lastShot.score;
    return {
      ...p,
      remaining: restoredRemaining,
      throws: p.throws.slice(0, -1),
      wonAt: restoredRemaining > 0 ? null : p.wonAt,
    };
  });

  state.turn = state.turn.slice(0, -1);
  render();
}

function nextPlayer() {
  if (!state.players.length) return;

  const nextIndex = (state.current + 1) % state.players.length;

  state.turn = [];
  state.current = nextIndex;
  state.turnStart = state.players[nextIndex].remaining;
  resetBoardZoom();
  state.nextPulse = true;
  render();

  setTimeout(() => {
    state.nextPulse = false;
    render();
  }, 260);
}

function endGame() {
  if (!state.players.length) return;
  state.finished = true;
  render();
}

function backToGame() {
  state.finished = false;
  render();
}

function rankedPlayers() {
  return [...state.players].sort((a, b) => {
    const aWon = playerWon(a);
    const bWon = playerWon(b);

    if (aWon && bWon) return (a.wonAt ?? 9999) - (b.wonAt ?? 9999);
    if (aWon) return -1;
    if (bWon) return 1;

    if (a.remaining !== b.remaining) return a.remaining - b.remaining;
    return a.name.localeCompare(b.name);
  });
}

function avatarHtml(player, index, sizeClass = "large") {
  const safeName = player?.name || `Player ${index + 1}`;

  if (player?.photo) {
    return `
      <div class="avatar ${sizeClass}">
        <img src="${player.photo}" alt="${escapeHtml(safeName)}">
      </div>
    `;
  }

  return `<div class="avatar ${sizeClass}">${index + 1}</div>`;
}

function photoButtonHtml(player, index) {
  const open = state.activePhotoMenu === index;

  return `
    <div class="avatar-wrap">
      <button type="button" class="avatar-btn" data-toggle-photo="${index}">
        ${avatarHtml(player, index, "large")}
      </button>
      <div class="photo-menu ${open ? "" : "hidden"}">
        <button type="button" data-photo-camera="${index}">Ota kuva</button>
        <button type="button" data-photo-upload="${index}">Lataa kuva</button>
      </div>
      <input type="file" accept="image/*" capture="user" class="hidden" data-camera-input="${index}">
      <input type="file" accept="image/*" class="hidden" data-upload-input="${index}">
    </div>
  `;
}

function renderSetupScreen() {
  const playersHtml = state.draft
    .slice(0, state.count)
    .map(
      (player, i) => `
        <div class="player-row">
          ${photoButtonHtml(player, i)}
          <div class="player-meta">
            <div class="player-label">Player ${i + 1}</div>
            <input
              class="player-input"
              data-name-input="${i}"
              value="${escapeHtml(player.name)}"
              placeholder="Player ${i + 1}"
            />
            <div class="player-help">Click the avatar to change it</div>
          </div>
        </div>
      `
    )
    .join("");

  return `
    <div class="setup">
      <div class="setup-inner">
        <h1 class="setup-title">Dartsmaster</h1>
        <p class="setup-sub">301 The classic dart game</p>

        <div class="counter">
          <button type="button" id="minus-player">−</button>
          <div class="counter-value">${state.count}</div>
          <button type="button" id="plus-player">+</button>
        </div>

        <div class="players-list">
          ${playersHtml}
        </div>

        <button class="start-btn" id="start-game">Start Game</button>
      </div>
    </div>
  `;
}

function wedgePath(i, inner, outer) {
  const a1 = i * 18 - 99;
  const a2 = a1 + 18;

  const p1 = anglePos(a1, outer);
  const p2 = anglePos(a2, outer);
  const p3 = anglePos(a2, inner);
  const p4 = anglePos(a1, inner);

  return `
    M ${p1.x} ${p1.y}
    A ${outer} ${outer} 0 0 1 ${p2.x} ${p2.y}
    L ${p3.x} ${p3.y}
    A ${inner} ${inner} 0 0 0 ${p4.x} ${p4.y}
    Z
  `;
}

function boardSvgHtml() {
  const c = SIZE / 2;

  const sectorSvg = SECTORS.map((_, i) => {
    const dark = i % 2 === 0;
    return `
      <g>
        <path d="${wedgePath(i, rings.outerBull, rings.tripleInner)}" fill="${dark ? "#0a0a0a" : "#f3f4f6"}" stroke="#111" stroke-width="1" />
        <path d="${wedgePath(i, rings.tripleOuter, rings.doubleInner)}" fill="${dark ? "#0a0a0a" : "#f3f4f6"}" stroke="#111" stroke-width="1" />
        <path d="${wedgePath(i, rings.tripleInner, rings.tripleOuter)}" fill="${dark ? "#b91c1c" : "#15803d"}" stroke="#111" stroke-width="1" />
        <path d="${wedgePath(i, rings.doubleInner, rings.doubleOuter)}" fill="${dark ? "#b91c1c" : "#15803d"}" stroke="#111" stroke-width="1" />
      </g>
    `;
  }).join("");

  const numberSvg = SECTORS.map((n, i) => {
    const p = anglePos(i * 18 - 90, R * 1.08);
    return `
      <text
        x="${p.x}"
        y="${p.y}"
        text-anchor="middle"
        dominant-baseline="middle"
        font-size="18"
        font-weight="700"
        fill="#f8fafc"
      >${n}</text>
    `;
  }).join("");

  return `
    <svg id="dartboard" viewBox="0 0 ${SIZE} ${SIZE}" preserveAspectRatio="xMidYMid meet">
      <rect x="0" y="0" width="${SIZE}" height="${SIZE}" fill="#000"></rect>
      <circle cx="${c}" cy="${c}" r="${R * 1.12}" fill="#111827"></circle>
      ${sectorSvg}
      <circle cx="${c}" cy="${c}" r="${rings.outerBull}" fill="#15803d" stroke="#111"></circle>
      <circle cx="${c}" cy="${c}" r="${rings.innerBull}" fill="#b91c1c" stroke="#111"></circle>
      ${numberSvg}
    </svg>
  `;
}

function renderPlayScreen() {
  const player = currentPlayer();
  const next = nextPlayerData();

  if (!player) {
    return `
      <div class="play">
        <div class="play-top">
          <div class="top-row">
            <div class="turn-info">
              <div class="turn-name">Ei pelaajia</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const turnText = state.turn.length
    ? state.turn.map((x) => x.label).join(", ")
    : playerWon(player)
      ? "Winner 👑"
      : "Throw your darts!";

  return `
    <div class="play">
      <div class="play-top">
        <div class="top-row">
          <div class="left-actions">
            <button class="top-btn" id="back-to-setup">Back</button>
            <button class="top-btn" id="undo-throw" ${state.turn.length ? "" : "disabled"}>Undo</button>
          </div>

          <div class="turn-info">
            <div class="turn-name-row">
              <div class="turn-name">${escapeHtml(player.name)}</div>
              ${crownHtml(player)}
            </div>
            <div class="turn-sub">${escapeHtml(turnText)}</div>
            ${throwDotsHtml()}
          </div>

          <div class="right-actions">
            <button class="top-btn danger-btn" id="end-game">End Game</button>
            <button class="top-btn" id="next-player">Next</button>
          </div>
        </div>
      </div>

      <div class="board-wrap">
        <div class="board-zoom-shell" id="board-zoom-shell">
          <div
            class="board-zoom-content"
            id="board-zoom-content"
            style="transform: translate(${state.panX}px, ${state.panY}px) scale(${state.zoom});"
          >
            ${boardSvgHtml()}
          </div>
        </div>
      </div>

      <div class="bottom-panel">
        <div class="play-summary">
          <div class="summary-current">
            ${escapeHtml(player.name)} ${playerWon(player) ? "👑" : ""}
          </div>

          <div class="summary-avg">
            AVG
            <strong>${avg(player.throws)}</strong>
          </div>

          <div class="summary-next ${state.nextPulse ? "pulse" : ""}">
            <span class="summary-next-label">next</span>
            ${next ? avatarHtml(next, (state.current + 1) % state.players.length, "small") : ""}
            <span class="summary-next-name">${escapeHtml(next?.name || "")}</span>
          </div>
        </div>

        <div class="leader-row active ${playerWon(player) ? "winner-row" : ""}">
          <div class="leader-left">
            ${avatarHtml(player, state.current, "small")}
            <div>
              <div class="leader-name">
                ${escapeHtml(player.name)} ${playerWon(player) ? "👑" : ""}
              </div>
              <div class="leader-sub">${escapeHtml(turnText)}</div>
            </div>
          </div>

          <div class="leader-score">
            <div class="label">${playerWon(player) ? "Winner" : "Remaining"}</div>
            <div class="value">${player.remaining}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderEndScreen() {
  const ranking = rankedPlayers();

  const rows = ranking.map((player, i) => `
    <div class="score-row ${playerWon(player) ? "is-winner" : ""}">
      <div class="score-left">
        <div class="score-rank">${i + 1}</div>
        ${avatarHtml(player, i, "small")}
        <div class="score-meta">
          <div class="score-name">
            ${escapeHtml(player.name)} ${playerWon(player) ? "👑" : ""}
          </div>
          <div class="score-sub">
            AVG ${avg(player.throws)} · Throws ${player.throws.length}
          </div>
        </div>
      </div>

      <div class="score-right">
        <div class="score-status">${playerWon(player) ? "Winner" : "In Progress"}</div>
        <div class="score-remaining">${player.remaining}</div>
      </div>
    </div>
  `).join("");

  return `
    <div class="end-screen">
      <div class="end-inner">
        <h1 class="end-title">Leaderboard</h1>
        <p class="end-sub">Game Results</p>

        <div class="score-list">
          ${rows}
        </div>

        <div class="end-actions">
          <button class="top-btn" id="back-to-game">Back to Game</button>
          <button class="start-btn" id="new-game">New Game</button>
        </div>
      </div>
    </div>
  `;
}

function clampZoom(z) {
  return Math.min(state.maxZoom, Math.max(state.minZoom, z));
}

function updateZoomTransform() {
  const zoomContent = document.getElementById("board-zoom-content");
  if (!zoomContent) return;
  zoomContent.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
}

function hitAt(x, y) {
  const c = SIZE / 2;
  const dx = x - c;
  const dy = y - c;
  const d = Math.hypot(dx, dy);

  if (d > rings.doubleOuter) {
    return { label: "Miss", score: 0 };
  }

  if (d <= rings.innerBull) {
    return { label: "Bull", score: 50 };
  }

  if (d <= rings.outerBull) {
    return { label: "Outer Bull", score: 25 };
  }

  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 450) % 360;
  const sectorIndex = Math.floor(((deg + 9) % 360) / 18);
  const base = SECTORS[sectorIndex];

  if (d >= rings.doubleInner && d <= rings.doubleOuter) {
    return { label: `D${base}`, score: base * 2 };
  }

  if (d >= rings.tripleInner && d <= rings.tripleOuter) {
    return { label: `T${base}`, score: base * 3 };
  }

  return { label: String(base), score: base };
}

function getBoardPoint(event, svg) {
  const rect = svg.getBoundingClientRect();

  const renderedSize = Math.min(rect.width, rect.height);
  const offsetX = (rect.width - renderedSize) / 2;
  const offsetY = (rect.height - renderedSize) / 2;

  const localX = event.clientX - rect.left - offsetX;
  const localY = event.clientY - rect.top - offsetY;

  const x = (localX / renderedSize) * SIZE;
  const y = (localY / renderedSize) * SIZE;

  return { x, y };
}

function bindEvents() {
  const minusBtn = document.getElementById("minus-player");
  const plusBtn = document.getElementById("plus-player");
  const startBtn = document.getElementById("start-game");
  const nextBtn = document.getElementById("next-player");
  const backBtn = document.getElementById("back-to-setup");
  const undoBtn = document.getElementById("undo-throw");
  const endBtn = document.getElementById("end-game");
  const backToGameBtn = document.getElementById("back-to-game");
  const newGameBtn = document.getElementById("new-game");
  const dartboard = document.getElementById("dartboard");
  const zoomShell = document.getElementById("board-zoom-shell");

  if (minusBtn) minusBtn.addEventListener("click", () => setPlayerCount(state.count - 1));
  if (plusBtn) plusBtn.addEventListener("click", () => setPlayerCount(state.count + 1));
  if (startBtn) startBtn.addEventListener("click", startGame);
  if (nextBtn) nextBtn.addEventListener("click", nextPlayer);
  if (endBtn) endBtn.addEventListener("click", endGame);
  if (backToGameBtn) backToGameBtn.addEventListener("click", backToGame);

  if (newGameBtn) {
    newGameBtn.addEventListener("click", () => {
      state.setup = true;
      state.finished = false;
      render();
    });
  }

  if (backBtn) {
    backBtn.addEventListener("click", () => {
      state.setup = true;
      state.finished = false;
      render();
    });
  }

  if (undoBtn) {
    undoBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      undoThrow();
    });
  }

  document.querySelectorAll("[data-name-input]").forEach((input) => {
    input.addEventListener("input", (e) => {
      const index = Number(e.target.dataset.nameInput);
      patchDraft(index, { name: e.target.value });
    });
  });

  document.querySelectorAll("[data-toggle-photo]").forEach((button) => {
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      const index = Number(button.dataset.togglePhoto);
      state.activePhotoMenu = state.activePhotoMenu === index ? null : index;
      render();
    });
  });

  document.querySelectorAll("[data-photo-camera]").forEach((button) => {
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      const index = Number(button.dataset.photoCamera);
      const input = document.querySelector(`[data-camera-input="${index}"]`);
      state.activePhotoMenu = null;
      render();
      if (input) input.click();
    });
  });

  document.querySelectorAll("[data-photo-upload]").forEach((button) => {
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      const index = Number(button.dataset.photoUpload);
      const input = document.querySelector(`[data-upload-input="${index}"]`);
      state.activePhotoMenu = null;
      render();
      if (input) input.click();
    });
  });

  document.querySelectorAll("[data-camera-input], [data-upload-input]").forEach((input) => {
    input.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const index =
        input.dataset.cameraInput !== undefined && input.dataset.cameraInput !== ""
          ? Number(input.dataset.cameraInput)
          : Number(input.dataset.uploadInput);

      try {
        const photo = await shrinkImage(file, 128);
        setPhoto(index, photo);
      } catch (err) {
        console.error("Kuvan käsittely epäonnistui:", err);
      }

      e.target.value = "";
    });
  });

  if (dartboard && zoomShell) {
    let isPointerDown = false;
    let startX = 0;
    let startY = 0;
    let startPanX = 0;
    let startPanY = 0;
    let moved = false;
    let pinchStartDistance = null;
    let pinchStartZoom = 1;

    dartboard.addEventListener("click", (e) => {
      if (moved) return;
      if (state.turn.length >= 3) return;

      const player = currentPlayer();
      if (!player || playerWon(player)) return;

      const point = getBoardPoint(e, dartboard);

      if (point.x < 0 || point.x > SIZE || point.y < 0 || point.y > SIZE) {
        return;
      }

      addThrow(hitAt(point.x, point.y));
    });

    zoomShell.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        state.zoom = clampZoom(state.zoom + delta);

        if (state.zoom <= 1) {
          state.panX = 0;
          state.panY = 0;
        }

        updateZoomTransform();
      },
      { passive: false }
    );

    zoomShell.addEventListener("pointerdown", (e) => {
      if (state.zoom <= 1) return;

      isPointerDown = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      startPanX = state.panX;
      startPanY = state.panY;

      if (zoomShell.setPointerCapture) {
        zoomShell.setPointerCapture(e.pointerId);
      }
    });

    zoomShell.addEventListener("pointermove", (e) => {
      if (!isPointerDown) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        moved = true;
      }

      state.panX = startPanX + dx;
      state.panY = startPanY + dy;
      updateZoomTransform();
    });

    zoomShell.addEventListener("pointerup", (e) => {
      isPointerDown = false;

      if (zoomShell.releasePointerCapture) {
        try {
          zoomShell.releasePointerCapture(e.pointerId);
        } catch (err) {}
      }

      setTimeout(() => {
        moved = false;
      }, 0);
    });

    zoomShell.addEventListener("pointercancel", () => {
      isPointerDown = false;
      moved = false;
    });

    zoomShell.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 2) {
          e.preventDefault();
          const [a, b] = e.touches;
          pinchStartDistance = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
          pinchStartZoom = state.zoom;
        }
      },
      { passive: false }
    );

    zoomShell.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length === 2 && pinchStartDistance) {
          e.preventDefault();
          const [a, b] = e.touches;
          const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
          state.zoom = clampZoom((dist / pinchStartDistance) * pinchStartZoom);

          if (state.zoom <= 1) {
            state.panX = 0;
            state.panY = 0;
          }

          updateZoomTransform();
        }
      },
      { passive: false }
    );

    zoomShell.addEventListener("touchend", () => {
      pinchStartDistance = null;
    });
  }

  document.addEventListener(
    "click",
    () => {
      if (state.activePhotoMenu !== null) {
        state.activePhotoMenu = null;
        render();
      }
    },
    { once: true }
  );
}

function render() {
  const app = document.getElementById("app");
  if (!app) return;

  if (state.setup) {
    app.innerHTML = renderSetupScreen();
  } else if (state.finished) {
    app.innerHTML = renderEndScreen();
  } else {
    app.innerHTML = renderPlayScreen();
  }

  bindEvents();
}

render();