(function () {
  "use strict";

  var Scoring = window.BoardScoring;
  var Auth = window.BoardAuth;

  var STORAGE_BOARD_PREFIX = "sb_solo_v15_";
  var BOARD_BASE_WIDTH = 460;
  var CELL_SIZE = 92;
  var WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

  var authMode = "login";
  var currentPage = "score";
  var rankSortKey = "total";
  var selectedTool = "fence";
  var currentUser = null;
  var currentBoardScale = 1;
  var undoStack = [];

  function pad2(n) {
    return ("0" + n).slice(-2);
  }

  function formatDateStr(dateObj) {
    return (
      dateObj.getFullYear() +
      "-" +
      pad2(dateObj.getMonth() + 1) +
      "-" +
      pad2(dateObj.getDate())
    );
  }

  function getTodayDateStr() {
    return formatDateStr(new Date());
  }

  function shiftDateStr(dateStr, deltaDays) {
    var parts = String(dateStr || getTodayDateStr()).split("-");
    var y = Number(parts[0]);
    var m = Number(parts[1]) - 1;
    var d = Number(parts[2]);
    var dt = new Date(y, m, d);
    if (isNaN(dt.getTime())) {
      dt = new Date();
    }
    dt.setDate(dt.getDate() + (Number(deltaDays) || 0));
    return formatDateStr(dt);
  }

  function formatPrettyDate(dateStr) {
    var parts = String(dateStr || "").split("-");
    if (parts.length !== 3) return dateStr || "-";
    var y = Number(parts[0]);
    var m = Number(parts[1]) - 1;
    var d = Number(parts[2]);
    var dt = new Date(y, m, d);
    if (isNaN(dt.getTime())) return dateStr;

    var w = WEEKDAYS[dt.getDay()];
    var todayStr = getTodayDateStr();
    var yesterdayStr = shiftDateStr(todayStr, -1);
    var tag = "";
    if (dateStr === todayStr) tag = "（今日）";
    else if (dateStr === yesterdayStr) tag = "（昨日）";

    return (m + 1) + "月" + d + "日（" + w + "）" + tag;
  }

  function updateBoardScale() {
    var wrap = document.getElementById("farmGridWrap");
    if (!wrap) return;
    var styles = window.getComputedStyle(wrap);
    var padLeft = parseFloat(styles.paddingLeft) || 0;
    var padRight = parseFloat(styles.paddingRight) || 0;
    var availWidth = wrap.clientWidth - padLeft - padRight;
    if (availWidth <= 0) return;
    var nextScale = Math.min(1, availWidth / BOARD_BASE_WIDTH);
    currentBoardScale = Math.max(0.45, nextScale);
    document.documentElement.style.setProperty("--board-scale", String(currentBoardScale));
  }

  function calculateFarmStats(farm) {
    return Scoring.calculateFarmStatsWithAll(farm, state.counters, state.majorImprovements, state.extraBonus);
  }

  function syncAutoScoreFromBoardAndRounds() {
    var stats = calculateFarmStats(state.farm);
    var roundSum = 0;
    if (Array.isArray(state.rounds)) {
      for (var i = 0; i < state.rounds.length; i++) {
        roundSum += Number(state.rounds[i].points) || 0;
      }
    }
    state.score = stats.total + roundSum;
  }

  function getDefaultState() {
    var initFarm = Scoring.createInitialFarm();
    var initCounters = Scoring.createDefaultCounters();
    var initMajors = Scoring.createDefaultMajorImprovements();
    return {
      playerName: (currentUser && currentUser.name) || "プレイヤー",
      score: Scoring.computeInitialAutoScore(initFarm, initCounters, initMajors, 0, []),
      farm: initFarm,
      counters: initCounters,
      majorImprovements: initMajors,
      extraBonus: 0,
      playDate: getTodayDateStr(),
      memo: "",
      rounds: [],
      matches: []
    };
  }

  var state = getDefaultState();

  var authWrapper = document.getElementById("authWrapper");
  var appShell = document.getElementById("appShell");
  var pageScore = document.getElementById("pageScore");
  var pageHistory = document.getElementById("pageHistory");
  var pageRanking = document.getElementById("pageRanking");

  var tabLogin = document.getElementById("tabLogin");
  var tabRegister = document.getElementById("tabRegister");
  var nameField = document.getElementById("nameField");
  var displayNameInput = document.getElementById("displayNameInput");
  var emailInput = document.getElementById("emailInput");
  var passwordInput = document.getElementById("passwordInput");
  var authSubmitBtn = document.getElementById("authSubmitBtn");
  var authForm = document.getElementById("authForm");
  var authMessage = document.getElementById("authMessage");
  var headerUserLabel = document.getElementById("headerUserLabel");
  var footerStatus = document.getElementById("footerStatus");
  var historyList = document.getElementById("historyList");
  var roundCountLabel = document.getElementById("roundCountLabel");
  var matchList = document.getElementById("matchList");
  var rankingContainer = document.getElementById("rankingContainer");
  var undoBtn = document.getElementById("undoBtn");

  var farmStageBox = document.getElementById("farmStageBox");
  var farmGrid = document.getElementById("farmGrid");
  var farmEdgesLayer = document.getElementById("farmEdgesLayer");
  var fenceCountBadge = document.getElementById("fenceCountBadge");
  var stableCountBadge = document.getElementById("stableCountBadge");

  function loadStateForUser(email) {
    try {
      var raw = localStorage.getItem(STORAGE_BOARD_PREFIX + email.toLowerCase());
      if (!raw) {
        state = getDefaultState();
      } else {
        var parsed = JSON.parse(raw);
        var ensFarm = Scoring.ensureFarm(parsed.farm);
        var normCnt = Scoring.normalizeCounters(parsed.counters);
        var normMajors = Scoring.normalizeMajorImprovements(parsed.majorImprovements);
        var extBonus = Math.floor(Number(parsed.extraBonus) || 0);
        var rds = Array.isArray(parsed.rounds) ? parsed.rounds : [];
        state = {
          playerName: parsed.playerName || (currentUser && currentUser.name) || "プレイヤー",
          score: Scoring.computeInitialAutoScore(ensFarm, normCnt, normMajors, extBonus, rds),
          farm: ensFarm,
          counters: normCnt,
          majorImprovements: normMajors,
          extraBonus: extBonus,
          playDate: parsed.playDate || getTodayDateStr(),
          memo: typeof parsed.memo === "string" ? parsed.memo : "",
          rounds: rds,
          matches: Array.isArray(parsed.matches) ? parsed.matches : []
        };
      }
    } catch (e) {
      state = getDefaultState();
    }
    undoStack = [];
  }

  function saveState() {
    if (!currentUser || !currentUser.email) return;
    localStorage.setItem(
      STORAGE_BOARD_PREFIX + currentUser.email.toLowerCase(),
      JSON.stringify(state)
    );
  }

  function createSnapshot() {
    return JSON.parse(JSON.stringify({
      playerName: state.playerName,
      score: state.score,
      farm: state.farm,
      counters: state.counters,
      majorImprovements: state.majorImprovements,
      extraBonus: state.extraBonus,
      playDate: state.playDate,
      memo: state.memo,
      rounds: state.rounds
    }));
  }

  function pushUndo() {
    undoStack.push(createSnapshot());
    if (undoStack.length > 30) {
      undoStack.shift();
    }
  }

  function showAuthError(msg) {
    authMessage.textContent = msg;
    authMessage.classList.remove("hidden");
  }

  function hideAuthError() {
    authMessage.textContent = "";
    authMessage.classList.add("hidden");
  }

  function setAuthMode(nextMode) {
    authMode = nextMode;
    hideAuthError();
    var isReg = authMode === "register";
    tabLogin.classList.toggle("active", !isReg);
    tabRegister.classList.toggle("active", isReg);
    nameField.classList.toggle("hidden", !isReg);
    authSubmitBtn.textContent = isReg ? "アカウント作成" : "ログイン";
  }

  function setPage(pageName) {
    currentPage = pageName;
    var navButtons = document.querySelectorAll(".nav-tab");
    for (var i = 0; i < navButtons.length; i++) {
      navButtons[i].classList.toggle("active", navButtons[i].getAttribute("data-page") === pageName);
    }
    pageScore.classList.toggle("hidden", pageName !== "score");
    pageHistory.classList.toggle("hidden", pageName !== "history");
    pageRanking.classList.toggle("hidden", pageName !== "ranking");
    renderCurrentPage();
    if (pageName === "score") {
      window.requestAnimationFrame(updateBoardScale);
    }
  }

  function openModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove("hidden");
  }

  function closeModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSignedPts(pts) {
    return (pts >= 0 ? "+" : "") + pts + "点";
  }

  function getCellCssType(type, isInClosedPasture) {
    if (type === "wood-house") return "wood-house";
    if (type === "clay-house") return "clay-house";
    if (type === "stone-house") return "stone-house";
    if (type === "field") return "field";
    if (isInClosedPasture) return "pasture";
    return "empty";
  }

  function renderDateControls() {
    var activeDate = state.playDate || getTodayDateStr();
    var todayStr = getTodayDateStr();
    var yesterdayStr = shiftDateStr(todayStr, -1);

    document.getElementById("matchDateInput").value = activeDate;
    document.getElementById("datePrettyLabel").textContent = formatPrettyDate(activeDate);

    var presetBtns = document.querySelectorAll("#dateQuickBar [data-date-preset]");
    for (var i = 0; i < presetBtns.length; i++) {
      var preset = presetBtns[i].getAttribute("data-date-preset");
      var isMatch =
        (preset === "today" && activeDate === todayStr) ||
        (preset === "yesterday" && activeDate === yesterdayStr);
      presetBtns[i].classList.toggle("active-preset", isMatch);
    }
  }

  function renderMajorImprovementsUI(stats) {
    var details = stats.majorDetails;
    var btns = document.querySelectorAll("#majorCardsGrid .major-card-btn");
    for (var i = 0; i < btns.length; i++) {
      var key = btns[i].getAttribute("data-major");
      var info = details.perCard[key];
      var isSel = Boolean(info && info.active);
      btns[i].classList.toggle("selected", isSel);
      var statusEl = document.getElementById("majorStatus_" + key);
      if (statusEl) {
        statusEl.textContent = isSel ? ("獲得中 (" + formatSignedPts(info.points) + ")") : "未獲得";
      }
    }

    document.getElementById("majorBonusSummaryBadge").textContent =
      "選択: " + details.selectedCount + "個 / " + formatSignedPts(details.totalBonus);
    document.getElementById("extraBonusInput").value = String(details.extraBonus);
  }

  function renderFarmBoard() {
    var farm = Scoring.ensureFarm(state.farm);
    var pastureInfo = Scoring.analyzeClosedPastures(farm);
    var closedPastureSet = pastureInfo.closedCellSet;
    var fenceCount = Scoring.countTotalFences(farm);
    var stableCount = Scoring.countTotalStables(farm);

    fenceCountBadge.textContent = "柵: " + fenceCount + " / " + Scoring.MAX_FENCES + "本";
    stableCountBadge.textContent = "厩: " + stableCount + " / " + Scoring.MAX_STABLES + "つ";

    var toolBtns = document.querySelectorAll("#paletteBar .tool-btn");
    for (var t = 0; t < toolBtns.length; t++) {
      toolBtns[t].classList.toggle("active", toolBtns[t].getAttribute("data-tool") === selectedTool);
    }

    farmStageBox.classList.toggle("fence-mode", selectedTool === "fence");

    var cellsHtml = "";
    for (var r = 0; r < Scoring.ROWS; r++) {
      for (var c = 0; c < Scoring.COLS; c++) {
        var idx = r * Scoring.COLS + c;
        var cell = farm[idx];
        var isClosedPasture = Boolean(closedPastureSet[idx]);
        var cssType = getCellCssType(cell.type, isClosedPasture);

        cellsHtml +=
          '<div class="farm-cell type-' + cssType + '" data-cell-idx="' + idx + '">' +
            (cell.stable ? '<span class="stable-dot"></span>' : '') +
          '</div>';
      }
    }
    farmGrid.innerHTML = cellsHtml;

    var edgesHtml = "";
    for (var hr = 0; hr <= Scoring.ROWS; hr++) {
      for (var hc = 0; hc < Scoring.COLS; hc++) {
        var hActive = Scoring.getHorizontalFenceState(farm, hr, hc);
        edgesHtml +=
          '<div class="fence-line h-line' + (hActive ? " has-fence" : "") + '" ' +
            'data-edge-kind="h" data-hr="' + hr + '" data-hc="' + hc + '" ' +
            'style="top:' + (hr * CELL_SIZE) + 'px;left:' + (hc * CELL_SIZE) + 'px;width:' + CELL_SIZE + 'px;">' +
          '</div>';
      }
    }
    for (var vr = 0; vr < Scoring.ROWS; vr++) {
      for (var vc = 0; vc <= Scoring.COLS; vc++) {
        var vActive = Scoring.getVerticalFenceState(farm, vr, vc);
        edgesHtml +=
          '<div class="fence-line v-line' + (vActive ? " has-fence" : "") + '" ' +
            'data-edge-kind="v" data-vr="' + vr + '" data-vc="' + vc + '" ' +
            'style="top:' + (vr * CELL_SIZE) + 'px;left:' + (vc * CELL_SIZE) + 'px;height:' + CELL_SIZE + 'px;">' +
          '</div>';
      }
    }
    farmEdgesLayer.innerHTML = edgesHtml;

    var cnt = Scoring.normalizeCounters(state.counters);
    document.getElementById("cntValPerson").textContent = String(cnt.person);
    document.getElementById("cntValSheep").textContent = String(cnt.sheep);
    document.getElementById("cntValBoar").textContent = String(cnt.boar);
    document.getElementById("cntValCow").textContent = String(cnt.cow);
    document.getElementById("cntValGrain").textContent = String(cnt.grain);
    document.getElementById("cntValVeg").textContent = String(cnt.veg);

    var stats = calculateFarmStats(farm);
    renderMajorImprovementsUI(stats);

    renderDateControls();
    document.getElementById("freeMemoInput").value = state.memo || "";

    document.getElementById("statHouses").textContent = stats.totalRooms + "部屋 (" + formatSignedPts(stats.housePoints) + ")";
    document.getElementById("statFields").textContent = stats.fieldCount + "枚 (" + formatSignedPts(stats.fieldPoints) + ")";
    document.getElementById("statPastures").textContent = stats.pastureSpaceCount + "空間 (" + formatSignedPts(stats.pasturePoints) + ")";
    document.getElementById("statStables").textContent = stats.fencedStableCount + "/" + stats.totalStableCount + "軒 (" + formatSignedPts(stats.stablePoints) + ")";
    document.getElementById("statPerson").textContent = stats.counters.person + "人 (" + formatSignedPts(stats.personPoints) + ")";
    document.getElementById("statGrain").textContent = stats.counters.grain + "個 (" + formatSignedPts(stats.grainPoints) + ")";
    document.getElementById("statVeg").textContent = stats.counters.veg + "個 (" + formatSignedPts(stats.vegPoints) + ")";
    document.getElementById("statSheep").textContent = stats.counters.sheep + "頭 (" + formatSignedPts(stats.sheepPoints) + ")";
    document.getElementById("statBoar").textContent = stats.counters.boar + "頭 (" + formatSignedPts(stats.boarPoints) + ")";
    document.getElementById("statCow").textContent = stats.counters.cow + "頭 (" + formatSignedPts(stats.cowPoints) + ")";
    document.getElementById("statEmpty").textContent = stats.emptyCount + "マス (" + formatSignedPts(stats.emptyPoints) + ")";
    document.getElementById("statMajorBonus").textContent = stats.majorDetails.selectedCount + "個 (" + formatSignedPts(stats.majorDetails.totalBonus) + ")";
    document.getElementById("statBoardTotal").textContent = (stats.total >= 0 ? "+" : "") + stats.total + " 点";

    updateBoardScale();
  }

  function renderScorePage() {
    renderFarmBoard();

    undoBtn.disabled = undoStack.length === 0;
    document.getElementById("playerNameBtn").textContent = state.playerName || "プレイヤー";
    document.getElementById("scoreValueBtn").textContent = state.score;

    roundCountLabel.textContent = state.rounds.length + " ラウンド";
    if (state.rounds.length === 0) {
      historyList.innerHTML = '<div style="color: var(--muted); font-size: 0.86rem;">まだラウンド記録はありません。</div>';
    } else {
      var rHtml = "";
      for (var r = state.rounds.length - 1; r >= 0; r--) {
        var pts = state.rounds[r].points;
        rHtml +=
          '<div class="history-item">' +
            '<strong>第' + (r + 1) + 'ラウンド</strong>' +
            '<span>' + (pts >= 0 ? "+" : "") + pts + ' 点</span>' +
          '</div>';
      }
      historyList.innerHTML = rHtml;
    }
  }

  function renderHistoryPage() {
    if (!state.matches || state.matches.length === 0) {
      matchList.innerHTML = '<div class="empty-state">まだ保存された試合記録はありません。「得点計算」画面の「試合を保存して履歴に追加」から保存できます。</div>';
      return;
    }

    var html = "";
    for (var i = 0; i < state.matches.length; i++) {
      var m = state.matches[i];
      var displayDate = m.playDate ? formatPrettyDate(m.playDate) + " (" + m.playDate + ")" : (m.dateText || "");
      html +=
        '<article class="match-card" data-match-id="' + escapeHtml(m.id) + '">' +
          '<div class="match-top">' +
            '<div>' +
              '<strong>第' + (state.matches.length - i) + '回 / ' + escapeHtml(displayDate) + '</strong>' +
              '<div class="match-meta">登録日時: ' + escapeHtml(m.dateText || "") + ' / ラウンド数: ' + (m.rounds ? m.rounds.length : 0) + '</div>' +
            '</div>' +
            '<div class="toolbar-group">' +
              '<button type="button" class="btn-secondary" data-match-action="restore">この記録を復元</button>' +
              '<button type="button" class="btn-danger" data-match-action="delete">削除</button>' +
            '</div>' +
          '</div>' +
          '<span class="match-score-chip">' + escapeHtml(m.playerName || state.playerName) + ': ' + m.score + ' 点</span>' +
          (m.memo ? ('<div class="match-memo-text">' + escapeHtml(m.memo) + '</div>') : '') +
        '</article>';
    }
    matchList.innerHTML = html;
  }

  function renderRankingPage() {
    if (!state.matches || state.matches.length === 0) {
      rankingContainer.innerHTML = '<div class="empty-state">集計対象の試合記録がありません。試合を保存するとランキングが集計されます。</div>';
      return;
    }

    var items = state.matches.map(function (m, idx) {
      return {
        label: "第" + (state.matches.length - idx) + "回 (" + (m.playDate || m.dateText) + ")",
        name: m.playerName || state.playerName,
        score: Number(m.score) || 0
      };
    });

    items.sort(function (a, b) {
      return b.score - a.score;
    });

    var totalSum = 0;
    var bestScore = items[0].score;
    for (var k = 0; k < items.length; k++) {
      totalSum += items[k].score;
    }
    var avgScore = totalSum / items.length;

    var rowsHtml = "";
    for (var r = 0; r < items.length; r++) {
      var row = items[r];
      rowsHtml +=
        '<tr class="' + (r === 0 ? "rank-1" : "") + '">' +
          '<td>' + (r === 0 ? "👑 1位" : (r + 1) + "位") + '</td>' +
          '<td><strong>' + escapeHtml(row.name) + '</strong></td>' +
          '<td>' + escapeHtml(row.label) + '</td>' +
          '<td class="num-col">' + row.score + '</td>' +
        '</tr>';
    }

    var summaryText =
      rankSortKey === "best" ? ("最高点: " + bestScore + " 点") :
      rankSortKey === "avg" ? ("平均点: " + avgScore.toFixed(1) + " 点") :
      ("総得点: " + totalSum + " 点");

    rankingContainer.innerHTML =
      '<p style="margin-bottom:12px;font-weight:700;color:var(--gold);">' + escapeHtml(summaryText) + '（全' + items.length + '試合）</p>' +
      '<table>' +
        '<thead>' +
          '<tr>' +
            '<th>順位</th>' +
            '<th>プレイヤー</th>' +
            '<th>試合</th>' +
            '<th class="num-col">スコア</th>' +
          '</tr>' +
        '</thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>';
  }

  function renderCurrentPage() {
    if (!currentUser) return;
    headerUserLabel.textContent = "👤 " + (currentUser.name || currentUser.email);
    footerStatus.textContent = "ログイン中: " + currentUser.email + "（保存済み記録数: " + state.matches.length + "）";

    if (currentPage === "score") renderScorePage();
    else if (currentPage === "history") renderHistoryPage();
    else if (currentPage === "ranking") renderRankingPage();
  }

  function syncScreen() {
    currentUser = Auth.readSession();
    if (currentUser && currentUser.email) {
      authWrapper.classList.add("hidden");
      appShell.classList.remove("hidden");
      loadStateForUser(currentUser.email);
      setPage(currentPage);
    } else {
      appShell.classList.add("hidden");
      authWrapper.classList.remove("hidden");
      setAuthMode(authMode);
    }
  }

  document.getElementById("matchDateInput").addEventListener("change", function (e) {
    state.playDate = e.target.value || getTodayDateStr();
    saveState();
    renderDateControls();
  });

  document.getElementById("dateQuickBar").addEventListener("click", function (e) {
    var btn = e.target.closest("button");
    if (!btn) return;

    var preset = btn.getAttribute("data-date-preset");
    var step = btn.getAttribute("data-date-step");

    if (preset === "today") {
      state.playDate = getTodayDateStr();
    } else if (preset === "yesterday") {
      state.playDate = shiftDateStr(getTodayDateStr(), -1);
    } else if (step !== null) {
      state.playDate = shiftDateStr(state.playDate || getTodayDateStr(), Number(step));
    }

    saveState();
    renderDateControls();
  });

  document.getElementById("freeMemoInput").addEventListener("input", function (e) {
    state.memo = e.target.value || "";
    saveState();
  });

  document.getElementById("majorCardsGrid").addEventListener("click", function (e) {
    var btn = e.target.closest(".major-card-btn");
    if (!btn) return;
    var key = btn.getAttribute("data-major");
    if (!key || Scoring.MAJOR_KEYS.indexOf(key) === -1) return;

    pushUndo();
    var nextMajors = Scoring.normalizeMajorImprovements(state.majorImprovements);
    nextMajors[key] = !nextMajors[key];
    state.majorImprovements = nextMajors;
    syncAutoScoreFromBoardAndRounds();
    saveState();
    renderCurrentPage();
  });

  document.getElementById("extraBonusInput").addEventListener("change", function (e) {
    var val = Math.floor(Number(e.target.value) || 0);
    if (val === state.extraBonus) return;
    pushUndo();
    state.extraBonus = val;
    syncAutoScoreFromBoardAndRounds();
    saveState();
    renderCurrentPage();
  });

  document.getElementById("belowCounterArea").addEventListener("click", function (e) {
    var btn = e.target.closest(".step-pm-btn");
    if (!btn) return;
    var key = btn.getAttribute("data-counter");
    var delta = Number(btn.getAttribute("data-delta")) || 0;
    var cnt = Scoring.normalizeCounters(state.counters);
    var currentVal = cnt[key] || 0;
    var nextVal = Math.max(0, currentVal + delta);
    if (nextVal === currentVal) return;

    pushUndo();
    cnt[key] = nextVal;
    state.counters = cnt;
    syncAutoScoreFromBoardAndRounds();
    saveState();
    renderCurrentPage();
  });

  document.querySelector(".nav-tabs").addEventListener("click", function (e) {
    var btn = e.target.closest(".nav-tab");
    if (!btn) return;
    setPage(btn.getAttribute("data-page"));
  });

  tabLogin.addEventListener("click", function () { setAuthMode("login"); });
  tabRegister.addEventListener("click", function () { setAuthMode("register"); });

  authForm.addEventListener("submit", function (e) {
    e.preventDefault();
    hideAuthError();

    var result = authMode === "register"
      ? Auth.register(emailInput.value, passwordInput.value, displayNameInput.value)
      : Auth.login(emailInput.value, passwordInput.value);

    if (!result.ok) {
      showAuthError(result.error);
      return;
    }

    authForm.reset();
    syncScreen();
  });

  document.getElementById("editUserNameBtn").addEventListener("click", function () {
    if (!currentUser) return;
    var nextName = prompt("新しい表示名を入力してください:", currentUser.name || "");
    if (nextName === null) return;
    var updated = Auth.updateDisplayName(currentUser.email, nextName);
    if (!updated) return;

    currentUser = updated;
    state.playerName = updated.name;
    saveState();
    renderCurrentPage();
  });

  document.getElementById("logoutBtn").addEventListener("click", function () {
    Auth.logout();
    syncScreen();
  });

  document.getElementById("paletteBar").addEventListener("click", function (e) {
    var btn = e.target.closest(".tool-btn");
    if (!btn) return;
    selectedTool = btn.getAttribute("data-tool");
    renderFarmBoard();
  });

  // 「柵の設置」選択時のみ枠線クリックで柵を操作
  farmEdgesLayer.addEventListener("click", function (e) {
    if (selectedTool !== "fence") return;
    var lineEl = e.target.closest(".fence-line");
    if (!lineEl) return;
    var farm = Scoring.ensureFarm(state.farm);
    var snapshot = createSnapshot();

    var kind = lineEl.getAttribute("data-edge-kind");
    var changed = false;
    if (kind === "h") {
      var hr = Number(lineEl.getAttribute("data-hr"));
      var hc = Number(lineEl.getAttribute("data-hc"));
      changed = Scoring.toggleHorizontalFence(farm, hr, hc);
    } else if (kind === "v") {
      var vr = Number(lineEl.getAttribute("data-vr"));
      var vc = Number(lineEl.getAttribute("data-vc"));
      changed = Scoring.toggleVerticalFence(farm, vr, vc);
    }

    if (changed) {
      undoStack.push(snapshot);
      if (undoStack.length > 30) undoStack.shift();
      syncAutoScoreFromBoardAndRounds();
      saveState();
      renderCurrentPage();
    }
  });

  farmGrid.addEventListener("click", function (e) {
    var cellEl = e.target.closest(".farm-cell");
    if (!cellEl) return;
    var idx = Number(cellEl.getAttribute("data-cell-idx"));
    if (isNaN(idx)) return;

    var farm = Scoring.ensureFarm(state.farm);
    var cell = farm[idx];
    if (!cell) return;

    // 「柵の設置」が選ばれていないときは柵を置かない
    if (selectedTool === "fence") {
      var r = Math.floor(idx / Scoring.COLS);
      var c = idx % Scoring.COLS;
      var rect = cellEl.getBoundingClientRect();
      var dx = (e.clientX - rect.left) / currentBoardScale;
      var dy = (e.clientY - rect.top) / currentBoardScale;
      var unscaledWidth = rect.width / currentBoardScale;
      var unscaledHeight = rect.height / currentBoardScale;
      var distTop = dy;
      var distBottom = unscaledHeight - dy;
      var distLeft = dx;
      var distRight = unscaledWidth - dx;
      var minDist = Math.min(distTop, distBottom, distLeft, distRight);
      var snapshot = createSnapshot();

      var changed = false;
      if (minDist === distTop) {
        changed = Scoring.toggleHorizontalFence(farm, r, c);
      } else if (minDist === distBottom) {
        changed = Scoring.toggleHorizontalFence(farm, r + 1, c);
      } else if (minDist === distLeft) {
        changed = Scoring.toggleVerticalFence(farm, r, c);
      } else {
        changed = Scoring.toggleVerticalFence(farm, r, c + 1);
      }

      if (changed) {
        undoStack.push(snapshot);
        if (undoStack.length > 30) undoStack.shift();
        syncAutoScoreFromBoardAndRounds();
        saveState();
        renderCurrentPage();
      }
      return;
    }

    if (selectedTool === "stable") {
      if (cell.type !== "empty") {
        alert("家や畑の上には厩を置けません。空き地を選んでください。");
        return;
      }
      if (!cell.stable && Scoring.countTotalStables(farm) >= Scoring.MAX_STABLES) {
        alert("厩は最大" + Scoring.MAX_STABLES + "つまでしか置けません。");
        return;
      }
      pushUndo();
      cell.stable = !cell.stable;
      syncAutoScoreFromBoardAndRounds();
      saveState();
      renderCurrentPage();
      return;
    }

    pushUndo();
    if (selectedTool === "empty") {
      cell.type = "empty";
      cell.stable = false;
    } else {
      cell.type = selectedTool;
      cell.stable = false;
    }
    syncAutoScoreFromBoardAndRounds();
    saveState();
    renderCurrentPage();
  });

  document.getElementById("resetFarmBoardBtn").addEventListener("click", function () {
    if (!confirm("盤面・カウンター・大きい進歩・日付・メモを初期状態に戻しますか？")) return;
    pushUndo();
    state.farm = Scoring.createInitialFarm();
    state.counters = Scoring.createDefaultCounters();
    state.majorImprovements = Scoring.createDefaultMajorImprovements();
    state.extraBonus = 0;
    state.playDate = getTodayDateStr();
    state.memo = "";
    syncAutoScoreFromBoardAndRounds();
    saveState();
    renderCurrentPage();
  });

  document.getElementById("playerNameBtn").addEventListener("click", function () {
    var nextName = prompt("プレイヤー名を入力してください:", state.playerName || "プレイヤー");
    if (nextName === null) return;
    var trimmed = nextName.trim();
    if (!trimmed) return;
    pushUndo();
    state.playerName = trimmed;
    saveState();
    renderCurrentPage();
  });

  document.getElementById("scoreValueBtn").addEventListener("click", function () {
    document.getElementById("customScoreTitle").textContent = state.playerName + "（現在: " + state.score + "）";
    document.getElementById("customScoreValue").value = "";
    openModal("customScoreModal");
  });

  document.getElementById("deltaGrid").addEventListener("click", function (e) {
    var btn = e.target.closest(".delta-btn");
    if (!btn) return;
    var delta = Number(btn.getAttribute("data-delta")) || 0;
    pushUndo();
    state.score += delta;
    saveState();
    renderCurrentPage();
  });

  document.getElementById("customScoreForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var val = Number(document.getElementById("customScoreValue").value);
    if (isNaN(val)) return;
    pushUndo();
    state.score += val;
    saveState();
    closeModal("customScoreModal");
    renderCurrentPage();
  });

  document.getElementById("overwriteScoreBtn").addEventListener("click", function () {
    var raw = document.getElementById("customScoreValue").value;
    if (raw === "" || isNaN(Number(raw))) return;
    pushUndo();
    state.score = Number(raw);
    saveState();
    closeModal("customScoreModal");
    renderCurrentPage();
  });

  document.getElementById("roundModalBtn").addEventListener("click", function () {
    document.getElementById("roundScoreInput").value = "0";
    openModal("roundModal");
  });

  document.getElementById("roundForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var pts = Number(document.getElementById("roundScoreInput").value) || 0;
    pushUndo();
    state.score += pts;
    state.rounds.push({ points: pts });
    saveState();
    closeModal("roundModal");
    renderCurrentPage();
  });

  undoBtn.addEventListener("click", function () {
    if (undoStack.length === 0) return;
    var prev = undoStack.pop();
    state.playerName = prev.playerName;
    state.score = prev.score;
    state.farm = prev.farm;
    state.counters = Scoring.normalizeCounters(prev.counters);
    state.majorImprovements = Scoring.normalizeMajorImprovements(prev.majorImprovements);
    state.extraBonus = Math.floor(Number(prev.extraBonus) || 0);
    state.playDate = prev.playDate || getTodayDateStr();
    state.memo = typeof prev.memo === "string" ? prev.memo : "";
    state.rounds = prev.rounds;
    saveState();
    renderCurrentPage();
  });

  document.getElementById("resetScoresBtn").addEventListener("click", function () {
    if (!confirm("ラウンド履歴を消去し、自動計算スコアに戻しますか？")) return;
    pushUndo();
    state.rounds = [];
    syncAutoScoreFromBoardAndRounds();
    saveState();
    renderCurrentPage();
  });

  document.getElementById("saveMatchBtn").addEventListener("click", function () {
    var now = new Date();
    var dateText =
      now.getFullYear() + "/" +
      pad2(now.getMonth() + 1) + "/" +
      pad2(now.getDate()) + " " +
      pad2(now.getHours()) + ":" +
      pad2(now.getMinutes());

    var chosenDate = document.getElementById("matchDateInput").value || state.playDate || getTodayDateStr();
    var chosenMemo = document.getElementById("freeMemoInput").value || "";
    state.playDate = chosenDate;
    state.memo = chosenMemo;

    state.matches.unshift({
      id: "m_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      playDate: chosenDate,
      dateText: dateText,
      memo: chosenMemo,
      playerName: state.playerName,
      score: state.score,
      farm: JSON.parse(JSON.stringify(state.farm)),
      counters: Scoring.normalizeCounters(state.counters),
      majorImprovements: Scoring.normalizeMajorImprovements(state.majorImprovements),
      extraBonus: Math.floor(Number(state.extraBonus) || 0),
      rounds: JSON.parse(JSON.stringify(state.rounds))
    });

    saveState();
    renderCurrentPage();
    alert("記録を「過去の記録」と「ランキング」に保存しました。");
  });

  matchList.addEventListener("click", function (e) {
    var btn = e.target.closest("button");
    if (!btn) return;
    var card = btn.closest(".match-card");
    if (!card) return;
    var mid = card.getAttribute("data-match-id");
    var action = btn.getAttribute("data-match-action");
    var target = state.matches.find(function (m) { return m.id === mid; });
    if (!target) return;

    if (action === "restore") {
      if (!confirm("この記録のスコア・日付・メモ・盤面を得点計算画面に復元しますか？")) return;
      pushUndo();
      state.playerName = target.playerName || state.playerName;
      state.farm = Scoring.ensureFarm(JSON.parse(JSON.stringify(target.farm || Scoring.createInitialFarm())));
      state.counters = Scoring.normalizeCounters(target.counters);
      state.majorImprovements = Scoring.normalizeMajorImprovements(target.majorImprovements);
      state.extraBonus = Math.floor(Number(target.extraBonus) || 0);
      state.playDate = target.playDate || getTodayDateStr();
      state.memo = typeof target.memo === "string" ? target.memo : "";
      state.rounds = JSON.parse(JSON.stringify(target.rounds || []));
      state.score = typeof target.score === "number"
        ? target.score
        : Scoring.computeInitialAutoScore(state.farm, state.counters, state.majorImprovements, state.extraBonus, state.rounds);
      saveState();
      setPage("score");
    } else if (action === "delete") {
      if (!confirm("この記録を削除しますか？")) return;
      state.matches = state.matches.filter(function (m) { return m.id !== mid; });
      saveState();
      renderCurrentPage();
    }
  });

  document.getElementById("clearMatchesBtn").addEventListener("click", function () {
    if (state.matches.length === 0) return;
    if (!confirm("過去の記録とランキング集計データをすべて削除しますか？")) return;
    state.matches = [];
    saveState();
    renderCurrentPage();
  });

  document.getElementById("rankByTotalBtn").addEventListener("click", function () {
    rankSortKey = "total";
    renderRankingPage();
  });

  document.getElementById("rankByBestBtn").addEventListener("click", function () {
    rankSortKey = "best";
    renderRankingPage();
  });

  document.getElementById("rankByAvgBtn").addEventListener("click", function () {
    rankSortKey = "avg";
    renderRankingPage();
  });

  document.addEventListener("click", function (e) {
    var closeId = e.target.getAttribute("data-close");
    if (closeId) {
      closeModal(closeId);
      return;
    }
    if (e.target.classList.contains("modal-backdrop")) {
      e.target.classList.add("hidden");
    }
  });

  window.addEventListener("resize", updateBoardScale);

  syncScreen();
})();
