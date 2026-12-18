(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var LETTERS = ["A", "B", "C", "D"];

  var storage = {
    ok: true,
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { this.ok = false; return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { this.ok = false; } }
  };
  function loadState(id) {
    var raw = storage.get("csca-mock:v1:" + id);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function saveState() {
    if (exam && state) storage.set("csca-mock:v1:" + exam.id, JSON.stringify(state));
  }

  var exam = null, state = null, iv = null, currentFilter = "all";

  function showView(name) {
    $("homeView").hidden = name !== "home";
    $("examView").hidden = name !== "exam";
    $("resultView").hidden = name !== "result";
    document.querySelector(".topbar").style.display = name === "exam" ? "none" : "";
    window.scrollTo(0, 0);
  }

  function fmtTime(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = String(Math.floor(s / 3600)).padStart(2, "0");
    var m = String(Math.floor(s % 3600 / 60)).padStart(2, "0");
    var ss = String(s % 60).padStart(2, "0");
    return h + ":" + m + ":" + ss;
  }
  function fmtUsed(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60), ss = s % 60;
    return (m > 0 ? m + " dəq " : "") + ss + " san";
  }

  function cleanTex(tex) {
    var out = tex, prev;
    do { prev = out; out = out.replace(/\\text\{([^{}]*)\}/g, "$1"); } while (out !== prev);
    do { prev = out; out = out.replace(/\\[dt]?frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)"); } while (out !== prev);
    var map = { "\\sqrt": "√", "\\pi": "π", "\\theta": "θ", "\\alpha": "α", "\\beta": "β", "\\cdot": "·", "\\le": "≤", "\\ge": "≥", "\\infty": "∞", "\\rightarrow": "→", "\\times": "×", "\\div": "÷", "\\pm": "±", "\\circ": "°", "\\sin": "sin", "\\cos": "cos", "\\tan": "tan", "\\ln": "ln", "\\log": "log", "\\lim": "lim" };
    Object.keys(map).forEach(function (k) { out = out.split(k).join(map[k]); });
    return out.replace(/\\[a-zA-Z]+/g, "").replace(/[{}^_]/g, function (c) { return c === "^" ? "^(" : c === "_" ? "_(" : ""; }).replace(/\$/g, "");
  }
  function plainFallback(container) {
    var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (n) {
      if (n.nodeValue.indexOf("$") !== -1) n.nodeValue = n.nodeValue.replace(/\$([^$]+)\$/g, function (_, tex) { return cleanTex(tex); });
    });
  }
  function renderMath(container) {
    if (!container) return;
    if (window.renderMathInElement) {
      try {
        window.renderMathInElement(container, {
          delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "$", right: "$", display: false }
          ],
          throwOnError: false
        });
        return;
      } catch (e) { /* fall through to plain text */ }
    }
    plainFallback(container);
  }

  /* ---------- HOME ---------- */
  function renderHome() {
    var list = $("examList");
    var nameInput = $("candName");
    if (!window.EXAMS) {
      $("homeError").hidden = false;
      list.innerHTML = "";
      return;
    }
    $("homeError").hidden = true;
    var savedName = storage.get("csca-mock:v1:name");
    if (savedName && !nameInput.value) nameInput.value = savedName;

    list.innerHTML = "";
    Object.keys(window.EXAMS).forEach(function (id) {
      var e = window.EXAMS[id];
      var saved = loadState(id);
      var row = document.createElement("div");
      row.className = "exam-row";
      var meta = "<span><b>" + e.count + "</b> sual</span><span><b>" + e.minutes + "</b> dəqiqə</span><span><b>" + e.totalPoints + "</b> bal</span>";
      row.innerHTML =
        '<div class="subject"><div class="t">' + e.subtitleAz + "</div>" +
        '<div class="s">' + e.title + "</div></div>" +
        '<div class="meta">' + meta + "</div>" +
        '<div class="actions"></div>';
      var actions = row.querySelector(".actions");
      function mkBtn(cls, text, fn) {
        var b = document.createElement("button");
        b.type = "button"; b.className = cls; b.textContent = text;
        b.addEventListener("click", fn);
        actions.appendChild(b);
        return b;
      }
      if (saved && !saved.submitted) {
        mkBtn("resume-btn", "Davam et", function () { startExam(id, false); });
        mkBtn("new-btn", "Yeni cəhd", function () {
          if (window.confirm("Yarım qalmış cəhd silinib yeni imtahan başlayacaq. Davam edilsin?")) startExam(id, true);
        });
        var info = document.createElement("div");
        info.className = "resume-info";
        var left = saved.endsAt - Date.now();
        info.textContent = left > 0 ? "Yarım qalmış cəhd var. Qalan vaxt " + fmtTime(left) + "." : "Yarım qalmış cəhdin vaxtı bitib, davam etsən avtomatik təhvil veriləcək.";
        row.appendChild(info);
      } else {
        var label = saved && saved.submitted ? "Yenidən başla" : "İmtahana başla";
        mkBtn("start-btn", label, function () { startExam(id, true); });
        if (saved && saved.submitted && saved.result) {
          var info2 = document.createElement("div");
          info2.className = "resume-info";
          info2.textContent = "Son nəticə: " + saved.result.score + " / " + saved.result.total + " bal.";
          row.appendChild(info2);
        }
      }
      list.appendChild(row);
    });
  }

  /* ---------- EXAM ---------- */
  function newState(e, name) {
    var now = Date.now();
    var n = e.questions.length;
    return {
      name: name,
      answers: new Array(n).fill(null),
      marks: new Array(n).fill(false),
      cur: 0,
      fs: 18,
      startedAt: now,
      endsAt: now + e.minutes * 60000,
      submitted: false,
      submittedAt: null,
      timedOut: false,
      result: null
    };
  }

  function startExam(id, fresh) {
    exam = window.EXAMS[id];
    var name = (($("candName").value || "").trim()) || "Namizəd";
    storage.set("csca-mock:v1:name", name);
    var saved = loadState(id);
    if (!fresh && saved && !saved.submitted && saved.answers && saved.answers.length === exam.questions.length) {
      state = saved;
      if (!state.name || state.name === "Namizəd") state.name = name;
    } else {
      state = newState(exam, name);
    }
    $("examTitle").textContent = exam.title;
    $("candLabel").textContent = state.name;
    $("panelExam").textContent = exam.title;
    $("totCount").textContent = exam.questions.length;
    $("topbarRight").textContent = exam.title;
    saveState();
    showView("exam");
    applyFont();
    renderQuestion();
    clearInterval(iv);
    iv = setInterval(tick, 500);
    tick();
  }

  function applyFont() {
    document.documentElement.style.setProperty("--qfs", (state ? state.fs : 18) + "px");
  }

  function updateCounts() {
    var answered = state.answers.filter(function (a) { return a !== null; }).length;
    $("ansCount").textContent = answered;
    $("progressBar").style.width = Math.round(answered / exam.questions.length * 100) + "%";
  }

  function buildNav() {
    var nav = $("navGrid");
    nav.innerHTML = "";
    exam.questions.forEach(function (_, k) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = k + 1;
      var cls = "";
      if (state.marks[k]) cls += " mark";
      if (state.answers[k] !== null) cls += " done";
      if (k === state.cur) cls += " cur";
      b.className = cls.trim();
      b.setAttribute("aria-label", "Sual " + (k + 1));
      if (k === state.cur) b.setAttribute("aria-current", "page");
      b.addEventListener("click", function () { goTo(k); });
      nav.appendChild(b);
    });
  }

  function renderQuestion() {
    var i = state.cur, Q = exam.questions[i];
    $("qLabel").textContent = "Sual " + (i + 1) + " / " + exam.questions.length;
    var meta = $("qMeta");
    if (Q.diff) { meta.hidden = false; meta.textContent = Q.diff + " · " + Q.pts + " bal"; }
    else { meta.hidden = false; meta.textContent = Q.pts + " bal"; }
    $("instr").textContent = "Hər sualın dörd variantı var, yalnız biri doğrudur. (" + Q.pts + " bal)";
    $("qText").innerHTML = Q.q;

    var opts = $("opts");
    opts.innerHTML = "";
    Q.o.forEach(function (optHtml, k) {
      var label = document.createElement("label");
      label.className = "opt" + (state.answers[i] === k ? " sel" : "");
      label.innerHTML = '<input type="radio" name="opt" value="' + k + '"' + (state.answers[i] === k ? " checked" : "") + '><em>' + LETTERS[k] + ')</em><span class="opt-body">' + optHtml + "</span>";
      var input = label.querySelector("input");
      input.addEventListener("change", function () {
        state.answers[i] = k;
        saveState();
        opts.querySelectorAll(".opt").forEach(function (el) { el.classList.remove("sel"); });
        label.classList.add("sel");
        updateCounts();
        buildNav();
      });
      opts.appendChild(label);
    });

    $("markBtn").className = "star" + (state.marks[i] ? " on" : "");
    $("markBtn").setAttribute("aria-pressed", state.marks[i] ? "true" : "false");
    $("prevBtn").disabled = i === 0;
    $("nextBtn").disabled = i === exam.questions.length - 1;
    updateCounts();
    buildNav();
    renderMath($("qText"));
    renderMath(opts);
  }

  function goTo(k) {
    state.cur = Math.max(0, Math.min(exam.questions.length - 1, k));
    saveState();
    renderQuestion();
  }

  function tick() {
    if (!state || state.submitted) return;
    var left = state.endsAt - Date.now();
    var t = $("timer");
    t.textContent = fmtTime(left);
    t.classList.toggle("warn", left > 0 && left <= 5 * 60000);
    if (left <= 0) grade(true);
  }

  function grade(timedOut) {
    if (!state || state.submitted) return;
    clearInterval(iv);
    var score = 0, correct = 0, wrong = 0, skip = 0;
    exam.questions.forEach(function (Q, k) {
      var got = state.answers[k];
      if (got === null) skip++;
      else if (got === Q.a) { correct++; score += Q.pts; }
      else wrong++;
    });
    state.submitted = true;
    state.submittedAt = Date.now();
    state.timedOut = !!timedOut;
    state.result = { score: score, total: exam.totalPoints, correct: correct, wrong: wrong, skip: skip };
    saveState();
    currentFilter = "all";
    document.querySelectorAll(".filter-btn").forEach(function (b) {
      var on = b.dataset.filter === "all";
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    renderResult();
    showView("result");
  }

  /* ---------- RESULT ---------- */
  function statusOf(Q, got) {
    if (got === null) return "skip";
    return got === Q.a ? "correct" : "wrong";
  }

  function renderResult() {
    var r = state.result;
    var pct = (r.score / r.total * 100).toFixed(2);
    var used = state.timedOut ? exam.minutes * 60000 : (state.submittedAt - state.startedAt);
    var dateStr = new Date(state.submittedAt).toLocaleString("az-AZ");
    $("resultBox").innerHTML =
      '<div class="score">' + r.score + " / " + r.total + '</div>' +
      '<div class="pct">' + pct + "%</div>" +
      '<div class="rows">' +
      '<span class="pill good">✓ ' + r.correct + " doğru</span>" +
      '<span class="pill bad">✕ ' + r.wrong + " yanlış</span>" +
      '<span class="pill skip">○ ' + r.skip + " cavabsız</span>" +
      (state.timedOut ? '<span class="pill timeout">Vaxt bitdi, avtomatik təhvil verildi</span>' : "") +
      "<br>İmtahan: <b>" + exam.title + "</b> (" + exam.subtitleAz + ")" +
      "<br>Namizəd: <b>" + escName(state.name) + "</b>" +
      "<br>İstifadə olunan vaxt: <b>" + fmtUsed(used) + "</b>" +
      "<br>Təhvil tarixi: <b>" + dateStr + "</b></div>";
    renderReview(currentFilter);
  }

  function escName(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  }

  function renderReview(filter) {
    var list = $("reviewList");
    var html = "", shown = 0;
    exam.questions.forEach(function (Q, k) {
      var got = state.answers[k];
      var st = statusOf(Q, got);
      if (filter !== "all" && st !== filter) return;
      shown++;
      var pill = st === "correct" ? '<span class="pill good">✓ Doğru</span>'
        : st === "wrong" ? '<span class="pill bad">✕ Yanlış</span>'
        : '<span class="pill skip">○ Cavabsız</span>';
      var optsHtml = Q.o.map(function (o, j) {
        var cls = "ropt";
        var tag = "";
        if (j === Q.a) { cls += " correct"; tag = '<span class="tag correct">✓ Doğru cavab</span>'; }
        else if (j === got) { cls += " wrongpick"; tag = '<span class="tag wrongpick">✕ Sənin cavabın</span>'; }
        return '<div class="' + cls + '"><span class="lab">' + LETTERS[j] + '</span><span class="opt-body">' + o + "</span>" + tag + "</div>";
      }).join("");
      html += '<div class="rq"><div class="rhead"><span class="rnum">Sual ' + (k + 1) + "</span>" +
        (Q.diff ? "<span>" + Q.diff + " · " + Q.pts + " bal</span>" : "<span>" + Q.pts + " bal</span>") +
        pill + '</div><div class="rqtext">' + Q.q + "</div>" + optsHtml +
        '<div class="expl"><b>İzah.</b> ' + Q.w + "</div></div>";
    });
    if (!shown) {
      var msg = filter === "correct" ? "Doğru cavabın yoxdur. Yanlışların izahını oxuyub yenidən cəhd edə bilərsən."
        : filter === "wrong" ? "Yanlış cavabın yoxdur. Təbrik edirik, bu kateqoriya boşdur."
        : filter === "skip" ? "Cavabsız sualın yoxdur. Hamısını cavablamısan."
        : "Sual yoxdur.";
      html = '<div class="empty-note">' + msg + "</div>";
    }
    list.innerHTML = html;
    renderMath(list);
  }

  /* ---------- EVENTS ---------- */
  $("prevBtn").addEventListener("click", function () { goTo(state.cur - 1); });
  $("nextBtn").addEventListener("click", function () { goTo(state.cur + 1); });
  $("markBtn").addEventListener("click", function () {
    state.marks[state.cur] = !state.marks[state.cur];
    saveState();
    renderQuestion();
  });
  $("fontUp").addEventListener("click", function () { state.fs = Math.min(28, state.fs + 2); saveState(); applyFont(); });
  $("fontDown").addEventListener("click", function () { state.fs = Math.max(14, state.fs - 2); saveState(); applyFont(); });
  $("submitBtn").addEventListener("click", function () {
    var un = state.answers.filter(function (a) { return a === null; }).length;
    if (un > 0 && !window.confirm(un + " sual cavabsızdır. Yenə də təhvil vermək istəyirsən?")) return;
    grade(false);
  });
  $("againBtn").addEventListener("click", function () { startExam(exam.id, true); });
  $("homeBtn").addEventListener("click", function () { clearInterval(iv); showView("home"); renderHome(); });
  $("printBtn").addEventListener("click", function () { window.print(); });
  document.querySelectorAll(".filter-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      currentFilter = b.dataset.filter;
      document.querySelectorAll(".filter-btn").forEach(function (x) {
        var on = x === b;
        x.classList.toggle("on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      renderReview(currentFilter);
    });
  });
  $("candName").addEventListener("input", function (e) { storage.set("csca-mock:v1:name", e.target.value.trim()); });
  document.addEventListener("keydown", function (e) {
    if ($("examView").hidden) return;
    if (e.target && (e.target.tagName === "INPUT" && e.target.type === "text")) return;
    if (e.key === "ArrowRight") goTo(state.cur + 1);
    else if (e.key === "ArrowLeft") goTo(state.cur - 1);
  });

  renderHome();
  showView("home");
})();
