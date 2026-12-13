(function () {
  "use strict";

  var Scoring = window.BoardScoring;
  var Auth = window.BoardAuth;

  var STORAGE_BOARD_PREFIX = "sb_solo_v19_";
  var BOARD_BASE_WIDTH = 460;
  var CELL_SIZE = 92;
  var WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

  var TIER_SAMPLES = {
    sheep: [0, 1, 4, 6, 8],
    grain: [0, 1, 4, 6, 8],
    boar: [0, 1, 3, 5, 7],
    cow: [0, 1, 2, 4, 6],
    veg: [0, 1, 2, 3, 4]
  };

  var authMode = "login";
  var currentPage = "score";
  var rankSortKey = "total";
  var selectedTool = "fence";
  var currentUser = null;
  var currentBoardScale = 1;
  var undoStack = [];
  var editingMatchId = null;

  function pad2(n) {
    return ("0" + n).slice(-2);
  }

  function getTodayDateStr() {
    var now = new Date();
    return (
      now.getFullYear() +
      "-" +
      pad2(now.getMonth() + 1) +
      "-" +
      pad2(now.getDate())
    );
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
    return y + "/" + pad2(m + 1) + "/" + pad2(d) + "（" + w + "）";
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

  function syncAutoScore() {
    var stats = calculateFarmStats(state.farm);
    state.score = stats.total;
  }

  function getDefaultState() {
    var initFarm = Scoring.createInitialFarm();
    var initCounters = Scoring.createDefaultCounters();
    var initMajors = Scoring.createDefaultMajorImprovements();
    return {
      playerName: (currentUser && currentUser.name) || "プレイヤー",
      score: Scoring.computeInitialAutoScore(initFarm, initCounters, initMajors, 0),
      farm: initFarm,
      counters: initCounters,
      majorImprovements: initMajors,
      extraBonus: 0,
      playDate: getTodayDateStr(),
      memo: "",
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
  var matchList = document.getElementById("matchList");
  var rankingContainer = document.getElementById("rankingContainer");
  var undoBtn = document.getElementById("undoBtn");

  var farmStageBox = document.getElementById("farmStageBox");
  var farmGrid = document.getElementById("farmGrid");
  var farmEdgesLayer = document.getElementById("farmEdgesLayer");
  var fenceCountBadge = document.getElementById("fenceCountBadge");
  var stableCountBadge = document.getElementById("stableCountBadge");
  var matchDateInput = document.getElementById("matchDateInput");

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
        state = {
          playerName: parsed.playerName || (currentUser && currentUser.name) || "プレイヤー",
          score: Scoring.computeInitialAutoScore(ensFarm, normCnt, normMajors, extBonus),
          farm: ensFarm,
          counters: normCnt,
          majorImprovements: normMajors,
          extraBonus: extBonus,
          playDate: parsed.playDate || getTodayDateStr(),
          memo: typeof parsed.memo === "string" ? parsed.memo : "",
          matches: Array.isArray(parsed.matches) ? parsed.matches : []
        };
      }
    } catch (e) {
      state = getDefaultState();
    }
    undoStack = [];
    editingMatchId = null;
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
      memo: state.memo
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
    if (pageName !== "history") {
      editingMatchId = null;
    }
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

  function getTierPointsForKey(key, val) {
    if (key === "sheep" || key === "grain") return Scoring.scoreGrainOrSheepTable(val);
    if (key === "boar") return Scoring.scoreBoarTable(val);
    if (key === "cow") return Scoring.scoreCowTable(val);
    if (key === "veg") return Scoring.scoreVegTable(val);
    return 0;
  }

  function getTierRangeText(key, val) {
    if (key === "sheep" || key === "grain") {
      if (val <= 0) return "0";
      if (val <= 3) return "1〜3";
      if (val <= 5) return "4〜5";
      if (val <= 7) return "6〜7";
      return "8+";
    }
    if (key === "boar") {
      if (val <= 0) return "0";
      if (val <= 2) return "1〜2";
      if (val <= 4) return "3〜4";
      if (val <= 6) return "5〜6";
      return "7+";
    }
    if (key === "cow") {
      if (val <= 0) return "0";
      if (val === 1) return "1";
      if (val <= 3) return "2〜3";
      if (val <= 5) return "4〜5";
      return "6+";
    }
    if (key === "veg") {
      if (val <= 0) return "0";
      if (val === 1) return "1";
      if (val === 2) return "2";
      if (val === 3) return "3";
      return "4+";
    }
    return String(val || 0);
  }

  function getTierIndex(key, val) {
    var samples = TIER_SAMPLES[key];
    if (!samples) return 0;
    var pts = getTierPointsForKey(key, val);
    for (var i = 0; i < samples.length; i++) {
      if (getTierPointsForKey(key, samples[i]) === pts) {
        return i;
      }
    }
    return 0;
  }

  function formatTierSummaryLabel(key, val) {
    var pts = getTierPointsForKey(key, val);
    return getTierRangeText(key, val) + " (" + formatSignedPts(pts) + ")";
  }

  function getCellCssType(type, isInClosedPasture) {
    if (type === "wood-house") return "wood-house";
    if (type === "clay-house") return "clay-house";
    if (type === "stone-house") return "stone-house";
    if (type === "field") return "field";
    if (isInClosedPasture) return "pasture";
    return "empty";
  }

  function renderDateDisplay() {
    var activeDate = state.playDate || getTodayDateStr();
    matchDateInput.value = activeDate;
    document.getElementById("datePrettyLabel").textContent = formatPrettyDate(activeDate);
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

  function renderCountersUI(cnt) {
    document.getElementById("cntValPerson").textContent = String(cnt.person);
    document.getElementById("cntValSheep").textContent = getTierRangeText("sheep", cnt.sheep);
    document.getElementById("cntValBoar").textContent = getTierRangeText("boar", cnt.boar);
    document.getElementById("cntValCow").textContent = getTierRangeText("cow", cnt.cow);
    document.getElementById("cntValGrain").textContent = getTierRangeText("grain", cnt.grain);
    document.getElementById("cntValVeg").textContent = getTierRangeText("veg", cnt.veg);

    var btns = document.querySelectorAll("#belowCounterArea .step-pm-btn");
    for (var i = 0; i < btns.length; i++) {
      var key = btns[i].getAttribute("data-counter");
      var delta = Number(btns[i].getAttribute("data-delta")) || 0;
      if (key === "person") {
        btns[i].disabled = delta > 0 ? cnt.person >= Scoring.MAX_PERSON : cnt.person <= Scoring.MIN_PERSON;
      } else if (TIER_SAMPLES[key]) {
        var idx = getTierIndex(key, cnt[key] || 0);
        var maxIdx = TIER_SAMPLES[key].length - 1;
        btns[i].disabled = delta > 0 ? idx >= maxIdx : idx <= 0;
      }
    }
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
    state.counters = cnt;
    renderCountersUI(cnt);

    var stats = calculateFarmStats(farm);
    renderMajorImprovementsUI(stats);

    renderDateDisplay();
    document.getElementById("freeMemoInput").value = state.memo || "";

    document.getElementById("statHouses").textContent = stats.totalRooms + "部屋 (" + formatSignedPts(stats.housePoints) + ")";
    document.getElementById("statFields").textContent = stats.fieldCount + "枚 (" + formatSignedPts(stats.fieldPoints) + ")";
    document.getElementById("statPastures").textContent = stats.pastureSpaceCount + "空間 (" + formatSignedPts(stats.pasturePoints) + ")";
    document.getElementById("statStables").textContent = stats.fencedStableCount + "/" + stats.totalStableCount + "軒 (" + formatSignedPts(stats.stablePoints) + ")";
    document.getElementById("statPerson").textContent = stats.counters.person + "人 (" + formatSignedPts(stats.personPoints) + ")";
    document.getElementById("statGrain").textContent = formatTierSummaryLabel("grain", stats.counters.grain);
    document.getElementById("statVeg").textContent = formatTierSummaryLabel("veg", stats.counters.veg);
    document.getElementById("statSheep").textContent = formatTierSummaryLabel("sheep", stats.counters.sheep);
    document.getElementById("statBoar").textContent = formatTierSummaryLabel("boar", stats.counters.boar);
    document.getElementById("statCow").textContent = formatTierSummaryLabel("cow", stats.counters.cow);
    document.getElementById("statEmpty").textContent = stats.emptyCount + "マス (" + formatSignedPts(stats.emptyPoints) + ")";
    document.getElementById("statMajorBonus").textContent = stats.majorDetails.selectedCount + "個 (" + formatSignedPts(stats.majorDetails.totalBonus) + ")";
    document.getElementById("statBoardTotal").textContent = stats.total + " 点";

    updateBoardScale();
  }

  function renderScorePage() {
    syncAutoScore();
    renderFarmBoard();
    undoBtn.disabled = undoStack.length === 0;
  }

  function renderHistoryPage() {
    if (!state.matches || state.matches.length === 0) {
      matchList.innerHTML = '<div class="empty-state">まだ保存された試合記録はありません。「得点計算」画面の「試合を保存して履歴に追加」から保存できます。</div>';
      return;
    }

    var html = "";
    for (var i = 0; i < state.matches.length; i++) {
      var m = state.matches[i];
      var displayDate = m.playDate ? formatPrettyDate(m.playDate) : (m.dateText || "");
      var isEditing = editingMatchId === m.id;
      var editDateVal = m.playDate || getTodayDateStr();
      var editScoreVal = Number(m.score) || 0;
      var editMemoVal = typeof m.memo === "string" ? m.memo : "";

      html +=
        '<article class="match-card" data-match-id="' + escapeHtml(m.id) + '">' +
          '<div class="match-top">' +
            '<div>' +
              '<strong>第' + (state.matches.length - i) + '回 / ' + escapeHtml(displayDate) + '</strong>' +
              '<div class="match-meta">登録日時: ' + escapeHtml(m.dateText || "") + '</div>' +
            '</div>' +
            '<div class="toolbar-group">' +
              '<button type="button" class="btn-secondary" data-match-action="edit">修正</button>' +
              '<button type="button" class="btn-secondary" data-match-action="restore">この記録を復元</button>' +
              '<button type="button" class="btn-danger" data-match-action="delete">削除</button>' +
            '</div>' +
          '</div>' +
          '<span class="match-score-chip">' + escapeHtml(m.playerName || state.playerName) + ': ' + m.score + ' 点</span>' +
          (m.memo ? ('<div class="match-memo-text">' + escapeHtml(m.memo) + '</div>') : '') +
          (isEditing
            ? ('<div class="match-edit-form">' +
                '<div class="match-edit-grid">' +
                  '<div class="match-edit-field">' +
                    '<label>プレイ日付</label>' +
                    '<input type="date" class="date-input edit-play-date" value="' + escapeHtml(editDateVal) + '" />' +
                  '</div>' +
                  '<div class="match-edit-field">' +
                    '<label>スコア（点）</label>' +
                    '<input type="number" class="edit-match-score" value="' + escapeHtml(String(editScoreVal)) + '" />' +
                  '</div>' +
                '</div>' +
                '<div class="match-edit-field">' +
                  '<label>メモ</label>' +
                  '<textarea class="memo-textarea edit-match-memo" rows="2">' + escapeHtml(editMemoVal) + '</textarea>' +
                '</div>' +
                '<div class="match-edit-actions">' +
                  '<button type="button" class="btn-secondary" data-match-action="cancel-edit">キャンセル</button>' +
                  '<button type="button" class="btn-success" data-match-action="save-edit">保存</button>' +
                '</div>' +
              '</div>')
            : '') +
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

  matchDateInput.addEventListener("click", function () {
    if (typeof matchDateInput.showPicker === "function") {
      try {
        matchDateInput.showPicker();
      } catch (e) {
        // すでに開いている場合や非対応ブラウザは無視
      }
    }
  });

  matchDateInput.addEventListener("change", function (e) {
    state.playDate = e.target.value || getTodayDateStr();
    saveState();
    renderDateDisplay();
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
    syncAutoScore();
    saveState();
    renderCurrentPage();
  });

  document.getElementById("extraBonusInput").addEventListener("change", function (e) {
    var val = Math.floor(Number(e.target.value) || 0);
    if (val === state.extraBonus) return;
    pushUndo();
    state.extraBonus = val;
    syncAutoScore();
    saveState();
    renderCurrentPage();
  });

  document.getElementById("belowCounterArea").addEventListener("click", function (e) {
    var btn = e.target.closest(".step-pm-btn");
    if (!btn || btn.disabled) return;
    var key = btn.getAttribute("data-counter");
    var delta = Number(btn.getAttribute("data-delta")) || 0;
    var cnt = Scoring.normalizeCounters(state.counters);
    var currentVal = cnt[key] || 0;
    var nextVal = currentVal;

    if (key === "person") {
      nextVal = Math.min(Scoring.MAX_PERSON, Math.max(Scoring.MIN_PERSON, currentVal + delta));
    } else if (TIER_SAMPLES[key]) {
      var samples = TIER_SAMPLES[key];
      var curIdx = getTierIndex(key, currentVal);
      var nextIdx = Math.min(samples.length - 1, Math.max(0, curIdx + delta));
      nextVal = samples[nextIdx];
    }

    if (nextVal === currentVal) return;

    pushUndo();
    cnt[key] = nextVal;
    state.counters = cnt;
    syncAutoScore();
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
      syncAutoScore();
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
        syncAutoScore();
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
      syncAutoScore();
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
    syncAutoScore();
    saveState();
    renderCurrentPage();
  });

  function resetAllScoringInputs() {
    pushUndo();
    state.farm = Scoring.createInitialFarm();
    state.counters = Scoring.createDefaultCounters();
    state.majorImprovements = Scoring.createDefaultMajorImprovements();
    state.extraBonus = 0;
    syncAutoScore();
    saveState();
    renderCurrentPage();
  }

  document.getElementById("resetScoresBtn").addEventListener("click", function () {
    if (!confirm("盤面・カウンター・大きい進歩・その他ボーナスを初期状態に戻しますか？")) return;
    resetAllScoringInputs();
  });

  undoBtn.addEventListener("click", function () {
    if (undoStack.length === 0) return;
    var prev = undoStack.pop();
    state.playerName = prev.playerName;
    state.farm = prev.farm;
    state.counters = Scoring.normalizeCounters(prev.counters);
    state.majorImprovements = Scoring.normalizeMajorImprovements(prev.majorImprovements);
    state.extraBonus = Math.floor(Number(prev.extraBonus) || 0);
    state.playDate = prev.playDate || getTodayDateStr();
    state.memo = typeof prev.memo === "string" ? prev.memo : "";
    syncAutoScore();
    saveState();
    renderCurrentPage();
  });

  document.getElementById("saveMatchBtn").addEventListener("click", function () {
    syncAutoScore();
    var now = new Date();
    var dateText =
      now.getFullYear() + "/" +
      pad2(now.getMonth() + 1) + "/" +
      pad2(now.getDate()) + " " +
      pad2(now.getHours()) + ":" +
      pad2(now.getMinutes());

    var chosenDate = matchDateInput.value || state.playDate || getTodayDateStr();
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
      extraBonus: Math.floor(Number(state.extraBonus) || 0)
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

    if (action === "edit") {
      editingMatchId = editingMatchId === mid ? null : mid;
      renderHistoryPage();
    } else if (action === "cancel-edit") {
      editingMatchId = null;
      renderHistoryPage();
    } else if (action === "save-edit") {
      var dateEl = card.querySelector(".edit-play-date");
      var scoreEl = card.querySelector(".edit-match-score");
      var memoEl = card.querySelector(".edit-match-memo");
      var nextDate = (dateEl && dateEl.value) || target.playDate || getTodayDateStr();
      var nextScore = Math.floor(Number(scoreEl && scoreEl.value));
      if (isNaN(nextScore)) nextScore = Number(target.score) || 0;
      var nextMemo = memoEl ? memoEl.value : (target.memo || "");

      target.playDate = nextDate;
      target.score = nextScore;
      target.memo = nextMemo;
      editingMatchId = null;
      saveState();
      renderCurrentPage();
    } else if (action === "restore") {
      if (!confirm("この記録の盤面・カウンター・進歩・日付・メモを得点計算画面に復元しますか？")) return;
      pushUndo();
      state.playerName = target.playerName || state.playerName;
      state.farm = Scoring.ensureFarm(JSON.parse(JSON.stringify(target.farm || Scoring.createInitialFarm())));
      state.counters = Scoring.normalizeCounters(target.counters);
      state.majorImprovements = Scoring.normalizeMajorImprovements(target.majorImprovements);
      state.extraBonus = Math.floor(Number(target.extraBonus) || 0);
      state.playDate = target.playDate || getTodayDateStr();
      state.memo = typeof target.memo === "string" ? target.memo : "";
      syncAutoScore();
      saveState();
      setPage("score");
    } else if (action === "delete") {
      if (!confirm("この記録を削除しますか？")) return;
      if (editingMatchId === mid) editingMatchId = null;
      state.matches = state.matches.filter(function (m) { return m.id !== mid; });
      saveState();
      renderCurrentPage();
    }
  });

  document.getElementById("clearMatchesBtn").addEventListener("click", function () {
    if (state.matches.length === 0) return;
    if (!confirm("過去の記録とランキング集計データをすべて削除しますか？")) return;
    editingMatchId = null;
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

  window.addEventListener("resize", updateBoardScale);

  syncScreen();
})();
