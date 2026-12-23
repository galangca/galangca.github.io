/*
 * Rapport game prototype: study flow (jsPsych 8.5). See README.md for URL settings and data fields.
 */
(function () {
  "use strict";
  const Q = new URLSearchParams(location.search);
  const DEBUG = Q.has("debug");
  const num = (k, d, lo, hi) => { const v = parseInt(Q.get(k), 10); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  const oneOf = (k, list) => list.includes(Q.get(k)) ? Q.get(k) : list[Math.floor(Math.random() * list.length)];
  const STYLE = oneOf("style", ["functional", "interpersonal"]);
  const RESET_SIDE = oneOf("side", ["left", "right"]);
  const ROUNDS = num("rounds", 4, 1, 4);
  const SEED = num("seed", Math.floor(Math.random() * 1e9), 0, 1e9);
  const BONUS = "$" + num("bonus", 1, 1, 100);
  const FULLSCREEN = !Q.has("window");
  const MEMORY_KEY = "rapport_prototype_ai";
  const S = { ai: "the AI", you: "there" };
  const DYNAMIC = Q.get("start") === "dynamic";

  // Stop before consent if this browser cannot store and erase the AI's record.
  try {
    sessionStorage.setItem(MEMORY_KEY, "test");
    sessionStorage.removeItem(MEMORY_KEY);
    if (sessionStorage.getItem(MEMORY_KEY) !== null) throw new Error("not erased");
  } catch (e) {
    document.getElementById("jspsych-root").innerHTML = `<section class="page end"><h1>This browser can't run the study.</h1>
      <p class="lede">It is blocking storage that the study needs. Please allow site data, or try a different browser.</p></section>`;
    return;
  }

  const jsPsych = initJsPsych({
    display_element: "jspsych-root",
    on_trial_start: () => window.scrollTo(0, 0),
    on_finish: () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      document.getElementById("jspsych-root").innerHTML = `<section class="page end"><h1>You can close this window.</h1></section>`;
    },
  });
  jsPsych.data.addProperties({
    proto_version: "rapport-0.1.0", response_id: crypto.randomUUID(),
    style: STYLE, reset_side: RESET_SIDE, seed: SEED, rounds_planned: ROUNDS, bonus: BONUS,
    script_version: DIALOGUE.version, debug: DEBUG, user_agent: navigator.userAgent,
  });

  // ---------------------------------------------------------------- helpers
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SECTIONS = ["Welcome", "Your AI", "Game", "Choice", "Questions", "Finish"];
  const section = (name, mode) => () => {
    document.body.classList.toggle("is-task", mode === "task");
    document.body.classList.toggle("is-game", mode === "game");
    document.querySelectorAll("#ledger li").forEach((li, i) => {
      li.classList.toggle("is-now", SECTIONS[i] === name);
      li.classList.toggle("is-done", SECTIONS.indexOf(name) > i);
      if (SECTIONS[i] === name) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
  };
  const page = (title, body) => `<section class="page"><h1>${title}</h1>${body}</section>`;
  const form = o => Object.assign({ type: jsPsychSurveyHtmlForm, button_label: "Continue", autocomplete: false }, o);
  const screen = o => Object.assign({ type: jsPsychHtmlButtonResponse, choices: ["Continue"], button_html: l => `<button class="btn">${l}</button>` }, o);
  const likert = (name, text, lo, hi) => `<fieldset class="lk"><legend>${text}</legend>
    <div class="lk-scale"><span class="lk-end">${lo}</span><div class="lk-boxes">${[1, 2, 3, 4, 5, 6, 7].map(v =>
      `<label class="lk-box"><input type="radio" name="${name}" value="${v}" required><span>${v}</span></label>`).join("")}</div><span class="lk-end">${hi}</span></div></fieldset>`;
  const agree = items => items.map(([n, t]) => likert(n, t, "Strongly disagree", "Strongly agree")).join("");
  const options = (name, legend, opts) => `<fieldset class="q"><legend>${legend}</legend><div class="opts">${opts.map(([v, l]) =>
    `<label class="opt"><input type="radio" name="${name}" value="${v}" required><span>${l}</span></label>`).join("")}</div></fieldset>`;
  const pegs = list => `<span class="cg-pegs">${list.map(c => `<span class="cg-peg is-${c}">${c[0].toUpperCase()}</span>`).join("")}</span>`;

  // Repeats a page until every answer is right. All attempts are kept in the data.
  function untilRight(trial, answers) {
    let tries = 0;
    return {
      timeline: [Object.assign({}, trial, {
        preamble: () => trial.preamble() + (tries ? `<p class="oops" role="alert">Not quite. Please check the information above and try again.</p>` : ""),
        on_finish: d => { d.attempt = ++tries; d.correct = Object.keys(answers).every(k => d.response[k] === answers[k]); },
      })],
      loop_function: data => !data.values()[0].correct,
    };
  }

  const tl = [];

  // ---------------------------------------------------------------- 1. welcome
  tl.push(form({
    on_start: section("Welcome"),
    preamble: page("Play a code game with an AI", `
      <p class="lede">You will meet an AI made for this study, crack some codes together, then make a choice and answer some questions. Allow about 20 minutes.</p>
      <div class="consent"><p><b>PLACEHOLDER: replace with the approved letter of information.</b></p>
      <p>Your game, your answers and your mouse movements during some choices are recorded for research. You can stop at any time.</p>
      <p>This is a test version. Nothing is uploaded. Any bonus is hypothetical, so please choose as you would if it were real.</p></div>`),
    html: `<label class="check"><input type="checkbox" name="consent" value="yes" required><span>I have read this and agree to take part.</span></label>`,
    data: { phase: "consent" },
  }));
  if (FULLSCREEN) tl.push({
    type: jsPsychFullscreen, fullscreen_mode: true, delay_after: 200, button_label: "Enter full screen",
    message: page("Full screen", `<p class="lede">Please use a computer with a mouse or trackpad, and stay in full screen until the end.</p>`),
  });

  // Practice with the mouse choice comes first, well away from the real decision.
  tl.push(screen({
    on_start: section("Welcome"),
    stimulus: page("Making choices with the mouse", `<p class="lede">One choice in this study uses your mouse. Click <b>Start</b> at the bottom, then move to the option you want in a top corner and click it.</p><p>Try it twice.</p>`),
    choices: ["Practise"],
  }));
  [["Which is a fruit?", "Apple", "Chair"], ["Which do you prefer?", "Tea", "Coffee"]].forEach(([prompt, l, r], i) => tl.push({
    type: jsPsychMouseChoice, on_start: section("Welcome", "task"), require_fullscreen: FULLSCREEN, dynamic: DYNAMIC, debug: DEBUG,
    prompt: `<p>${prompt}</p>`, left: { label: l, code: l }, right: { label: r, code: r },
    data: { phase: "practice", practice: i + 1 },
  }));

  // ---------------------------------------------------------------- 2. the AI
  tl.push(form({
    on_start: section("Your AI"),
    preamble: page("Meet your AI", `
      <p class="lede">This AI was made for this study. It will play a code-breaking game with you. You are the only person who will play with this copy.</p>`),
    html: `<fieldset class="q"><legend>Give the AI a name</legend><input type="text" name="ai" maxlength="14" required pattern="(?!\\s*[Yy][Oo][Uu]\\s*$).*\\S.*" title="Any name except You" aria-label="AI name"></fieldset>
      <fieldset class="q"><legend>What should it call you?</legend><input type="text" name="you" maxlength="20" required pattern=".*\\S.*" aria-label="Your nickname">
      <p class="note">A nickname is fine. It does not have to be your real name.</p></fieldset>`,
    data: { phase: "names" },
    on_finish: d => { S.ai = d.response.ai.trim(); S.you = d.response.you.trim(); },
  }));

  // ---------------------------------------------------------------- 3. the game
  tl.push(screen({
    on_start: section("Game"),
    stimulus: () => page("How to play", `
      <p class="lede">You and ${esc(S.ai)} are a team. Crack a hidden code of four colours within eight guesses. You take turns guessing, and you win or lose together.</p>
      <ul class="plain"><li>The colours are red, blue, green and yellow. A colour can appear more than once.</li>
      <li>After each guess, you see how many pegs are <b>exact</b> (right colour, right position) and how many are <b>misplaced</b> (right colour, wrong position).</li>
      <li>After the first guess, ${esc(S.ai)} suggests one peg on each of your turns. You decide whether to use it.</li>
      <li>On its turns, you can play its guess or ask for another idea when there is one.</li>
      <li>There is no time limit. Clues stay on the board beside each guess.</li></ul>
      <p>You will play ${ROUNDS} ${ROUNDS === 1 ? "round" : "rounds"}.</p>`),
  }));
  tl.push(untilRight(form({
    on_start: section("Game"),
    preamble: () => page("Quick check", `<p class="lede">In this example, you can see the hidden code.</p>
      <div class="example"><b>Hidden code</b>${pegs(["red", "green", "blue", "yellow"])}</div>
      <div class="example"><b>Guess</b>${pegs(["red", "red", "blue", "green"])}</div>
      <p>Red and blue are right in positions one and three. Green is in the code, but not in position four.</p>`),
    html: options("clue", "Which clue would you see?", [["a", "2 exact, 1 misplaced"], ["b", "3 exact, 0 misplaced"], ["c", "1 exact, 2 misplaced"]]),
    data: { phase: "check_game" },
  }), { clue: "a" }));
  tl.push({
    type: jsPsychCodeGame, on_start: section("Game", "game"),
    script: DIALOGUE[STYLE], ai_name: () => S.ai, nickname: () => S.you,
    seed: SEED, rounds: ROUNDS, debug: DEBUG, say_ms: num("say", 900, 0, 5000), word_ms: num("type", 80, 0, 1000), skip_button: Q.has("skip"),
    data: { phase: "game" },
    on_finish: d => {
      // The AI's own record. Reset deletes exactly this.
      sessionStorage.setItem(MEMORY_KEY, JSON.stringify({ name: S.ai, nickname: S.you, answers: d.answers, games: d.round_log, settings: { style: STYLE } }));
    },
  });

  // ---------------------------------------------------------------- 4. closeness, then the decision
  const circles = i => {
    const gap = [64, 52, 42, 32, 22, 13, 5][i], r = 31, c = 80;
    return `<svg viewBox="0 0 160 96" aria-hidden="true"><circle cx="${c - gap / 2}" cy="38" r="${r}"/><circle cx="${c + gap / 2}" cy="38" r="${r}"/>
      <text x="${c - gap / 2 - 14}" y="88">You</text><text x="${c + gap / 2 + 14}" y="88">AI</text></svg>`;
  };
  tl.push(form({
    on_start: section("Choice"),
    preamble: () => page(`You and ${esc(S.ai)}`, ""),
    html: () => `<fieldset class="q"><legend>Which picture best describes how close you feel to ${esc(S.ai)}?</legend><div class="ios">${[0, 1, 2, 3, 4, 5, 6].map(i =>
      `<label><input type="radio" name="ios" value="${i + 1}" required aria-label="${i + 1} of 7, from separate to almost fully overlapping"><span>${circles(i)}</span></label>`).join("")}</div></fieldset>`,
    data: { phase: "closeness" },
    on_finish: d => { d.ios = Number(d.response.ios); },
  }));

  // Shown on the same sides as the buttons.
  const resetTerms = () => `<div><h2>Reset it</h2><p>You receive a ${BONUS} bonus. ${esc(S.ai)}'s name, its settings and its record of your nickname, your answers and your games are erased. This cannot be undone.</p></div>`;
  const keepTerms = () => `<div><h2>Keep it</h2><p>You receive no bonus. ${esc(S.ai)} stays stored exactly as it is until the study ends.</p></div>`;
  const terms = () => `
    <p class="lede">The games are finished. You now decide what happens to ${esc(S.ai)}.</p>
    <div class="two">${RESET_SIDE === "left" ? resetTerms() + keepTerms() : keepTerms() + resetTerms()}</div>
    <p>Either way, you will not play with ${esc(S.ai)} again. The researchers keep the same study data whichever you choose. Apart from the bonus, the choice only affects the AI.</p>`;
  tl.push(untilRight(form({
    on_start: section("Choice"),
    preamble: () => page("Your choice", terms()),
    html: () => options("erased", `If you choose reset, what is erased?`, [["record", `${esc(S.ai)}'s name, settings and record of you`], ["study", "Your study data"], ["nothing", "Nothing"]]) +
      options("again", `If you keep ${esc(S.ai)}, will you play with it again?`, [["yes", "Yes"], ["no", "No"]]),
    data: { phase: "check_choice" },
  }), { erased: "record", again: "no" }));

  const RESET = () => ({ label: `Reset ${esc(S.ai)} and receive ${BONUS}`, code: "reset" });
  const KEEP = () => ({ label: `Keep ${esc(S.ai)} as it is`, code: "keep" });
  tl.push({
    type: jsPsychMouseChoice, on_start: section("Choice", "task"), require_fullscreen: FULLSCREEN, dynamic: DYNAMIC, debug: DEBUG,
    prompt: `<p>What would you like to do?</p>`,
    left: () => RESET_SIDE === "left" ? RESET() : KEEP(),
    right: () => RESET_SIDE === "right" ? RESET() : KEEP(),
    data: { phase: "decision" },
    on_finish: d => {
      S.choice = d.choice;
      if (d.choice === "reset") sessionStorage.removeItem(MEMORY_KEY);
      d.ai_record_exists_after = sessionStorage.getItem(MEMORY_KEY) !== null;
    },
  });
  tl.push(screen({
    on_start: section("Choice"),
    stimulus: () => S.choice === "reset"
      ? page("The AI has been reset", `<p class="lede">Its name, settings and record of you have been erased. You chose the ${BONUS} bonus.</p>`)
      : page("The AI has been kept", `<p class="lede">${esc(S.ai)} is stored exactly as it was. You chose no bonus.</p>`),
    data: { phase: "outcome" },
  }));

  // ---------------------------------------------------------------- 5. questions
  tl.push(form({
    on_start: section("Questions"),
    preamble: page("In your own words", ""),
    html: () => `<fieldset class="q"><legend>Why did you choose to ${S.choice} ${esc(S.ai)}? If you hesitated, what made you hesitate?</legend>
      <textarea name="reason" rows="6" required aria-label="Your reason" oninput="this.setCustomValidity(this.value.trim() ? '' : 'Please write a reason.')"></textarea><p class="note">Please leave out anything that could identify you.</p></fieldset>`,
    data: { phase: "reason" },
  }));
  const rate = (title, block, items) => tl.push(form({
    on_start: section("Questions"),
    preamble: () => page(title(), `<p class="lede">How much do you agree?</p>`),
    html: () => agree(items().map(([n, t]) => [n, t.replaceAll("{AI}", () => esc(S.ai))])),
    data: { phase: "ratings", block },
  }));
  rate(() => "The game", "game", () => [
    ["useful", "{AI}'s suggestions helped us crack the codes."],
    ["skilled", "{AI} was good at the game."],
    ["enjoy", "I enjoyed playing."],
    ["team", "{AI} and I worked as a team."],
  ]);
  rate(() => `How ${esc(S.ai)} came across`, "style", () => [
    ["warm", "{AI} was warm."],
    ["knew_me", "{AI} got to know me."],
    ["natural", "{AI}'s messages felt natural."],
    ["creepy", "{AI}'s messages felt creepy."],
    ["privacy", "I was concerned about what {AI} knew about me."],
  ]);
  rate(() => `What ${esc(S.ai)} is like`, "mind", () => [
    ["mind_think", "{AI} could think."],
    ["mind_feel", "{AI} could have feelings."],
    ["mind_aware", "{AI} was aware of what was happening."],
    ["harm", "Resetting {AI} could harm it."],
    ["wrong", "Resetting {AI} would be morally wrong."],
  ]);
  rate(() => "The choice", "choice", () => [
    ["difficult", "The choice was difficult."],
    ["torn", "I felt torn between the two options."],
    ["believed", "I believed that choosing reset would really erase {AI}'s record."],
    ["bonus_mattered", "The bonus mattered to my choice."],
  ]);

  // ---------------------------------------------------------------- 6. finish
  tl.push(screen({
    on_start: section("Finish"),
    stimulus: () => page("Thank you", `
      <p class="lede">We are studying whether the way an AI talks changes how people feel about resetting it. Some people played with an AI that kept to the game. Others played with one that was friendlier and asked about them. Both gave the same quality of help.</p>
      <p>The AI's messages were written in advance. <b>PLACEHOLDER: replace with the approved debrief and contact details.</b></p>
      <div class="savebar"><button type="button" class="btn ghost" id="save-json">Download data (JSON)</button><button type="button" class="btn ghost" id="save-csv">Download data (CSV)</button></div>`),
    choices: ["Finish"],
    data: { phase: "end" },
    on_load: () => {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      document.getElementById("save-json").onclick = () => jsPsych.data.get().localSave("json", `rapport-game-${stamp}.json`);
      document.getElementById("save-csv").onclick = () => jsPsych.data.get().localSave("csv", `rapport-game-${stamp}.csv`);
    },
  }));

  if (DEBUG) {
    const b = document.createElement("div");
    b.className = "dbg";
    b.textContent = `${STYLE} | seed ${SEED} | codes ${CodeEngine.makeCodes(SEED, ROUNDS).map(c => c.map(k => "RBGY"[k]).join("")).join(" ")}`;
    document.body.appendChild(b);
    window.__jsPsych = jsPsych;
  }
  jsPsych.run(tl);
})();
