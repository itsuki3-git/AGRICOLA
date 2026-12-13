(function (global) {
  "use strict";

  var ROWS = 3;
  var COLS = 5;
  var MAX_FENCES = 15;
  var MAX_STABLES = 4;
  var PERSON_POINTS = 3;
  var MIN_PERSON = 2;
  var MAX_PERSON = 5;

  var MAJOR_KEYS = [
    "stove_2",
    "stove_3",
    "hearth_4",
    "hearth_5",
    "well",
    "bakehouse",
    "fireplace",
    "joinery",
    "pottery",
    "basketry"
  ];

  function isHouseType(type) {
    return type === "wood-house" || type === "clay-house" || type === "stone-house";
  }

  function createDefaultFences() {
    return { top: false, right: false, bottom: false, left: false };
  }

  function createInitialFarm() {
    var cells = [];
    for (var i = 0; i < ROWS * COLS; i++) {
      cells.push({
        type: "empty",
        stable: false,
        fences: createDefaultFences()
      });
    }
    cells[5].type = "wood-house";
    cells[10].type = "wood-house";
    return cells;
  }

  function createDefaultCounters() {
    return {
      person: MIN_PERSON,
      sheep: 0,
      boar: 0,
      cow: 0,
      grain: 0,
      veg: 0
    };
  }

  function createDefaultMajorImprovements() {
    var obj = {};
    for (var i = 0; i < MAJOR_KEYS.length; i++) {
      obj[MAJOR_KEYS[i]] = false;
    }
    return obj;
  }

  function normalizeMajorImprovements(raw) {
    var base = createDefaultMajorImprovements();
    if (!raw || typeof raw !== "object") return base;
    for (var i = 0; i < MAJOR_KEYS.length; i++) {
      var k = MAJOR_KEYS[i];
      base[k] = Boolean(raw[k]);
    }
    return base;
  }

  function clampPerson(val) {
    var n = Math.floor(Number(val));
    if (isNaN(n) || n < MIN_PERSON) return MIN_PERSON;
    if (n > MAX_PERSON) return MAX_PERSON;
    return n;
  }

  function normalizeCounters(raw) {
    var base = createDefaultCounters();
    if (!raw || typeof raw !== "object") return base;

    base.person = clampPerson(raw.person);

    var keys = ["sheep", "boar", "cow", "grain", "veg"];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var n = Math.floor(Number(raw[k]) || 0);
      base[k] = n < 0 ? 0 : n;
    }
    return base;
  }

  function ensureFarm(farm) {
    if (!Array.isArray(farm) || farm.length !== ROWS * COLS) {
      return createInitialFarm();
    }
    for (var i = 0; i < farm.length; i++) {
      if (!farm[i].fences) {
        farm[i].fences = createDefaultFences();
      } else {
        farm[i].fences = {
          top: Boolean(farm[i].fences.top),
          right: Boolean(farm[i].fences.right),
          bottom: Boolean(farm[i].fences.bottom),
          left: Boolean(farm[i].fences.left)
        };
      }
      farm[i].stable = Boolean(farm[i].stable);
    }
    return farm;
  }

  function getHorizontalFenceState(farm, hr, hc) {
    if (hr === 0) return Boolean(farm[hc].fences.top);
    if (hr === ROWS) return Boolean(farm[(ROWS - 1) * COLS + hc].fences.bottom);
    return Boolean(farm[(hr - 1) * COLS + hc].fences.bottom || farm[hr * COLS + hc].fences.top);
  }

  function setHorizontalFenceState(farm, hr, hc, val) {
    if (hr > 0) farm[(hr - 1) * COLS + hc].fences.bottom = val;
    if (hr < ROWS) farm[hr * COLS + hc].fences.top = val;
  }

  function getVerticalFenceState(farm, vr, vc) {
    if (vc === 0) return Boolean(farm[vr * COLS].fences.left);
    if (vc === COLS) return Boolean(farm[vr * COLS + (COLS - 1)].fences.right);
    return Boolean(farm[vr * COLS + (vc - 1)].fences.right || farm[vr * COLS + vc].fences.left);
  }

  function setVerticalFenceState(farm, vr, vc, val) {
    if (vc > 0) farm[vr * COLS + (vc - 1)].fences.right = val;
    if (vc < COLS) farm[vr * COLS + vc].fences.left = val;
  }

  function countTotalFences(farm) {
    var count = 0;
    for (var hr = 0; hr <= ROWS; hr++) {
      for (var hc = 0; hc < COLS; hc++) {
        if (getHorizontalFenceState(farm, hr, hc)) count++;
      }
    }
    for (var vr = 0; vr < ROWS; vr++) {
      for (var vc = 0; vc <= COLS; vc++) {
        if (getVerticalFenceState(farm, vr, vc)) count++;
      }
    }
    return count;
  }

  function countTotalStables(farm) {
    var count = 0;
    for (var i = 0; i < farm.length; i++) {
      if (farm[i].stable) count++;
    }
    return count;
  }

  function toggleHorizontalFence(farm, hr, hc) {
    var current = getHorizontalFenceState(farm, hr, hc);
    if (!current && countTotalFences(farm) >= MAX_FENCES) {
      alert("柵は最大" + MAX_FENCES + "本までしか引けません。");
      return false;
    }
    setHorizontalFenceState(farm, hr, hc, !current);
    return true;
  }

  function toggleVerticalFence(farm, vr, vc) {
    var current = getVerticalFenceState(farm, vr, vc);
    if (!current && countTotalFences(farm) >= MAX_FENCES) {
      alert("柵は最大" + MAX_FENCES + "本までしか引けません。");
      return false;
    }
    setVerticalFenceState(farm, vr, vc, !current);
    return true;
  }

  function analyzeClosedPastures(farm) {
    var closedCellSet = {};
    var spaceCount = 0;
    var visited = {};

    for (var startIdx = 0; startIdx < farm.length; startIdx++) {
      if (visited[startIdx]) continue;
      var startCell = farm[startIdx];
      var startType = startCell.type;

      if (isHouseType(startType) || startType === "field") {
        visited[startIdx] = true;
        continue;
      }

      var queue = [startIdx];
      var component = [];
      var hasFenceOnComponent = false;
      var isClosed = true;
      visited[startIdx] = true;

      while (queue.length > 0) {
        var curr = queue.shift();
        component.push(curr);
        var r = Math.floor(curr / COLS);
        var c = curr % COLS;

        var fTop = getHorizontalFenceState(farm, r, c);
        var fBottom = getHorizontalFenceState(farm, r + 1, c);
        var fLeft = getVerticalFenceState(farm, r, c);
        var fRight = getVerticalFenceState(farm, r, c + 1);

        if (fTop || fBottom || fLeft || fRight) {
          hasFenceOnComponent = true;
        }

        var dirs = [
          { blocked: fTop, nr: r - 1, nc: c },
          { blocked: fBottom, nr: r + 1, nc: c },
          { blocked: fLeft, nr: r, nc: c - 1 },
          { blocked: fRight, nr: r, nc: c + 1 }
        ];

        for (var d = 0; d < dirs.length; d++) {
          var dir = dirs[d];
          if (dir.blocked) continue;
          if (dir.nr < 0 || dir.nr >= ROWS || dir.nc < 0 || dir.nc >= COLS) {
            isClosed = false;
            continue;
          }
          var nIdx = dir.nr * COLS + dir.nc;
          var nCell = farm[nIdx];
          if (isHouseType(nCell.type) || nCell.type === "field") {
            isClosed = false;
            continue;
          }
          if (!visited[nIdx]) {
            visited[nIdx] = true;
            queue.push(nIdx);
          }
        }
      }

      if (isClosed && hasFenceOnComponent && component.length > 0) {
        spaceCount++;
        for (var k = 0; k < component.length; k++) {
          closedCellSet[component[k]] = true;
        }
      }
    }

    return {
      closedCellSet: closedCellSet,
      spaceCount: spaceCount
    };
  }

  function scoreFieldTable(n) {
    if (n <= 1) return -1;
    if (n === 2) return 1;
    if (n === 3) return 2;
    if (n === 4) return 3;
    return 4;
  }

  function scorePastureTable(n) {
    if (n <= 0) return -1;
    if (n === 1) return 1;
    if (n === 2) return 2;
    if (n === 3) return 3;
    return 4;
  }

  function scoreGrainOrSheepTable(n) {
    if (n <= 0) return -1;
    if (n <= 3) return 1;
    if (n <= 5) return 2;
    if (n <= 7) return 3;
    return 4;
  }

  function scoreVegTable(n) {
    if (n <= 0) return -1;
    if (n === 1) return 1;
    if (n === 2) return 2;
    if (n === 3) return 3;
    return 4;
  }

  function scoreBoarTable(n) {
    if (n <= 0) return -1;
    if (n <= 2) return 1;
    if (n <= 4) return 2;
    if (n <= 6) return 3;
    return 4;
  }

  function scoreCowTable(n) {
    if (n <= 0) return -1;
    if (n === 1) return 1;
    if (n <= 3) return 2;
    if (n <= 5) return 3;
    return 4;
  }

  function tierBonus357(count) {
    if (count >= 7) return 3;
    if (count >= 5) return 2;
    if (count >= 3) return 1;
    return 0;
  }

  function tierBonus245(count) {
    if (count >= 5) return 3;
    if (count >= 4) return 2;
    if (count >= 2) return 1;
    return 0;
  }

  function calculateMajorImprovementDetails(farm, rawMajors, rawExtraBonus) {
    var majors = normalizeMajorImprovements(rawMajors);
    var extraBonus = Math.floor(Number(rawExtraBonus) || 0);

    var woodCount = 0;
    var clayCount = 0;
    var stoneCount = 0;
    for (var i = 0; i < farm.length; i++) {
      if (farm[i].type === "wood-house") woodCount++;
      else if (farm[i].type === "clay-house") clayCount++;
      else if (farm[i].type === "stone-house") stoneCount++;
    }

    var selectedCount = 0;
    var basePoints = 0;
    var cardBonusPoints = 0;
    var perCard = {};

    for (var k = 0; k < MAJOR_KEYS.length; k++) {
      var key = MAJOR_KEYS[k];
      var active = Boolean(majors[key]);
      if (active) selectedCount++;

      var pts = 0;
      if (active) {
        if (key === "stove_2" || key === "stove_3" || key === "hearth_4" || key === "hearth_5") {
          pts = 1;
          basePoints += 1;
        } else if (key === "well") {
          pts = 4;
          basePoints += 4;
        } else if (key === "bakehouse") {
          pts = 2;
          basePoints += 2;
        } else if (key === "fireplace") {
          pts = 3;
          basePoints += 3;
        } else if (key === "joinery") {
          var bJoinery = tierBonus357(woodCount);
          pts = 2 + bJoinery;
          basePoints += 2;
          cardBonusPoints += bJoinery;
        } else if (key === "pottery") {
          var bPottery = tierBonus357(clayCount);
          pts = 2 + bPottery;
          basePoints += 2;
          cardBonusPoints += bPottery;
        } else if (key === "basketry") {
          var bBasketry = tierBonus245(stoneCount);
          pts = 2 + bBasketry;
          basePoints += 2;
          cardBonusPoints += bBasketry;
        }
      }
      perCard[key] = { active: active, points: pts };
    }

    var totalBonus = basePoints + cardBonusPoints + extraBonus;

    return {
      majors: majors,
      selectedCount: selectedCount,
      basePoints: basePoints,
      cardBonusPoints: cardBonusPoints,
      extraBonus: extraBonus,
      totalBonus: totalBonus,
      perCard: perCard
    };
  }

  function calculateFarmStatsWithAll(farm, rawCounters, rawMajors, rawExtraBonus) {
    var woodCount = 0;
    var clayCount = 0;
    var stoneCount = 0;
    var fieldCount = 0;
    var fencedStableCount = 0;
    var totalStableCount = 0;
    var emptyCount = 0;

    var pastureInfo = analyzeClosedPastures(farm);
    var closedPastureSet = pastureInfo.closedCellSet;
    var pastureSpaceCount = pastureInfo.spaceCount;

    for (var i = 0; i < farm.length; i++) {
      var cell = farm[i];
      var isInClosedPasture = Boolean(closedPastureSet[i]);

      if (cell.stable) totalStableCount++;

      if (cell.type === "wood-house") {
        woodCount++;
      } else if (cell.type === "clay-house") {
        clayCount++;
      } else if (cell.type === "stone-house") {
        stoneCount++;
      } else if (cell.type === "field") {
        fieldCount++;
      } else if (isInClosedPasture) {
        if (cell.stable) fencedStableCount++;
      } else {
        emptyCount++;
        if (cell.stable) {
          emptyCount--;
        }
      }
    }

    var housePoints = clayCount * 1 + stoneCount * 2;
    var totalRooms = woodCount + clayCount + stoneCount;
    var fieldPoints = scoreFieldTable(fieldCount);
    var pasturePoints = scorePastureTable(pastureSpaceCount);
    var stablePoints = Math.min(4, fencedStableCount);

    var cnt = normalizeCounters(rawCounters);
    var personPoints = cnt.person * PERSON_POINTS;
    var grainPoints = scoreGrainOrSheepTable(cnt.grain);
    var vegPoints = scoreVegTable(cnt.veg);
    var sheepPoints = scoreGrainOrSheepTable(cnt.sheep);
    var boarPoints = scoreBoarTable(cnt.boar);
    var cowPoints = scoreCowTable(cnt.cow);

    var emptyPoints = -emptyCount;
    var majorDetails = calculateMajorImprovementDetails(farm, rawMajors, rawExtraBonus);

    var total =
      housePoints +
      fieldPoints +
      pasturePoints +
      stablePoints +
      personPoints +
      grainPoints +
      vegPoints +
      sheepPoints +
      boarPoints +
      cowPoints +
      emptyPoints +
      majorDetails.totalBonus;

    return {
      totalRooms: totalRooms,
      housePoints: housePoints,
      fieldCount: fieldCount,
      fieldPoints: fieldPoints,
      pastureSpaceCount: pastureSpaceCount,
      pasturePoints: pasturePoints,
      totalStableCount: totalStableCount,
      fencedStableCount: fencedStableCount,
      stablePoints: stablePoints,
      counters: cnt,
      personPoints: personPoints,
      grainPoints: grainPoints,
      vegPoints: vegPoints,
      sheepPoints: sheepPoints,
      boarPoints: boarPoints,
      cowPoints: cowPoints,
      emptyCount: emptyCount,
      emptyPoints: emptyPoints,
      majorDetails: majorDetails,
      total: total
    };
  }

  function computeInitialAutoScore(farm, counters, majors, extraBonus) {
    var stats = calculateFarmStatsWithAll(farm, counters, majors, extraBonus);
    return stats.total;
  }

  global.BoardScoring = {
    ROWS: ROWS,
    COLS: COLS,
    MAX_FENCES: MAX_FENCES,
    MAX_STABLES: MAX_STABLES,
    MIN_PERSON: MIN_PERSON,
    MAX_PERSON: MAX_PERSON,
    MAJOR_KEYS: MAJOR_KEYS,
    scoreGrainOrSheepTable: scoreGrainOrSheepTable,
    scoreVegTable: scoreVegTable,
    scoreBoarTable: scoreBoarTable,
    scoreCowTable: scoreCowTable,
    createInitialFarm: createInitialFarm,
    createDefaultCounters: createDefaultCounters,
    createDefaultMajorImprovements: createDefaultMajorImprovements,
    normalizeMajorImprovements: normalizeMajorImprovements,
    normalizeCounters: normalizeCounters,
    ensureFarm: ensureFarm,
    getHorizontalFenceState: getHorizontalFenceState,
    getVerticalFenceState: getVerticalFenceState,
    countTotalFences: countTotalFences,
    countTotalStables: countTotalStables,
    toggleHorizontalFence: toggleHorizontalFence,
    toggleVerticalFence: toggleVerticalFence,
    analyzeClosedPastures: analyzeClosedPastures,
    calculateFarmStatsWithAll: calculateFarmStatsWithAll,
    computeInitialAutoScore: computeInitialAutoScore
  };
})(window);
