/*
 * jsPsych plugin: code-game (v0.1.0)
 * Several rounds of cooperative code-breaking with a scripted AI partner.
 * The person takes the first guess of each round and the players then alternate.
 * `script` is the only parameter that differs between social-style conditions.
 */
var jsPsychCodeGame = (function (jspsych) {
  "use strict";
  const P = jspsych.ParameterType;
  const E = CodeEngine;
  const POS = ["one", "two", "three", "four"];
  const cap = s => s[0].toUpperCase() + s.slice(1);

  const info = {
    name: "code-game",
    version: "0.1.0",
    parameters: {
      script: { type: P.OBJECT },
      ai_name: { type: P.STRING, default: "the AI" },
      nickname: { type: P.STRING, default: "there" },
      seed: { type: P.INT, default: 1 },
      rounds: { type: P.INT, default: 4 },
      max_guesses: { type: P.INT, default: 8 },
      say_ms: { type: P.INT, default: 900 },
      word_ms: { type: P.INT, default: 80 }, // 0 shows each message all at once
      skip_button: { type: P.BOOL, default: false }, // for demos, not participants
      debug: { type: P.BOOL, default: false },
    },
    data: {
      rounds_won: { type: P.INT }, rounds_played: { type: P.INT },
      round_log: { type: P.COMPLEX }, chat_log: { type: P.COMPLEX }, answers: { type: P.COMPLEX },
    },
  };

  class CodeGamePlugin {
    constructor(jsPsych) { this.jsPsych = jsPsych; }

    trial(el, trial) {
      const S = trial.script;
      const t0 = performance.now();
      const at = () => Math.round(performance.now() - t0);
      const codes = E.makeCodes(trial.seed, trial.rounds);
      const chatLog = [], roundLog = [], answers = {}, phrases = {}, used = {};
      const wait = ms => new Promise(r => setTimeout(r, ms));

      el.innerHTML = `<div class="cg">
        <section class="cg-board" aria-label="Game board">
          <header class="cg-head"><h2 class="cg-round"></h2><p class="cg-team"></p></header>
          <ol class="cg-rows"></ol>
          <div class="cg-controls"></div>
          <p class="cg-key">Dark dot: right colour, right position. Open dot: right colour, wrong position.</p>
        </section>
        <section class="cg-chat" aria-label="Conversation">
          <header class="cg-head"><h2></h2></header>
          <div class="cg-log" role="log" aria-live="polite" tabindex="0"></div>
          <div class="cg-reply"></div>
        </section></div>`;
      const $ = s => el.querySelector(s);
      const rowsEl = $(".cg-rows"), controls = $(".cg-controls"), log = $(".cg-log"), reply = $(".cg-reply");
      $(".cg-chat h2").textContent = trial.ai_name;

      let over = false, current = null;
      const finish = skipped => {
        if (over) return;
        over = true;
        el.innerHTML = "";
        const messages = chatLog.slice(), rounds = roundLog.slice();
        const ai = messages.filter(m => m.who === "ai");
        const hints = rounds.flatMap(r => r.moves).filter(m => m.hint);
        this.jsPsych.finishTrial({
          rounds_played: rounds.length,
          rounds_won: rounds.filter(r => r.won).length,
          game_skipped: skipped,
          skipped_during_round: skipped && current ? current.round : null,
          unfinished_guesses: skipped && current ? current.history.length : 0,
          game_ms: at(), say_ms: trial.say_ms, word_ms: trial.word_ms,
          ai_messages: ai.length,
          ai_words: ai.reduce((s, m) => s + m.text.split(" ").length, 0),
          hints_given: hints.length,
          hints_followed: hints.filter(m => m.hint.followed).length,
          answers: { ...answers }, round_log: rounds, chat_log: messages,
        });
      };

      // ---------- chat ----------
      function bubble(who, text) {
        const b = document.createElement("p");
        b.className = "cg-msg is-" + who;
        const n = document.createElement("span");
        n.className = "cg-who";
        n.textContent = who === "ai" ? trial.ai_name : "You";
        b.append(n, document.createTextNode(text));
        log.appendChild(b);
        log.scrollTop = log.scrollHeight;
        return b;
      }
      const fill = (t, x) => t.replace(/\{(\w+)\}/g, (_, k) =>
        k === "you" ? trial.nickname : k in phrases ? phrases[k] : x && k in x ? x[k] : "")
        .replace(/\s+/g, " ").trim().replace(/^[a-z]/, c => c.toUpperCase());
      async function speak(slot, template, tokens) {
        // The pause and typing speed are the same in both styles.
        const started = at();
        log.setAttribute("aria-busy", "true"); // screen readers wait for the whole message
        const b = bubble("ai", "…");
        b.classList.add("is-typing");
        await wait(trial.say_ms);
        const text = fill(template, tokens);
        b.classList.remove("is-typing");
        if (trial.word_ms > 0) {
          // Paced by the clock, so a slow or background tab catches up.
          const words = text.split(" "), begin = performance.now();
          let shown = 0;
          while (shown < words.length) {
            shown = Math.min(words.length, 1 + Math.floor((performance.now() - begin) / trial.word_ms));
            b.lastChild.textContent = words.slice(0, shown).join(" ");
            log.scrollTop = log.scrollHeight;
            if (shown < words.length) await wait(begin + shown * trial.word_ms - performance.now());
          }
        }
        b.lastChild.textContent = text;
        log.setAttribute("aria-busy", "false");
        log.scrollTop = log.scrollHeight;
        chatLog.push({ t_start: started, t: at(), who: "ai", slot, text });
      }
      function say(slot, tokens) {
        const n = used[slot] = (used[slot] ?? -1) + 1;
        return speak(slot, S[slot][n % S[slot].length], tokens);
      }

      function ask(i) {
        const q = S.questions[i];
        return speak(q.id, q.ask).then(() => new Promise(done => {
          const shown = at();
          const finish = async (id, label, phrase, typed) => {
            reply.innerHTML = "";
            bubble("you", label);
            chatLog.push({ t: at(), who: "person", slot: q.id, text: label });
            answers[q.id] = { question: fill(q.ask), option: id, answer: label, typed: !!typed, ms: at() - shown };
            if (phrase) phrases[q.id] = phrase;
            await speak(q.id + "_reply", q.reply[id]);
            done();
          };
          const opts = document.createElement("div");
          opts.className = "cg-opts";
          q.options.forEach(o => {
            const b = button(o.label, () => finish(o.id, o.label, o.phrase));
            opts.appendChild(b);
          });
          opts.appendChild(button("Something else", () => {
            reply.innerHTML = `<form class="cg-type"><input type="text" maxlength="60" required pattern=".*\\S.*" aria-label="Your answer" placeholder="Your answer"><button class="cg-btn is-main">Send</button></form>`;
            const f = reply.querySelector("form");
            f.addEventListener("submit", e => { e.preventDefault(); finish("other", f.querySelector("input").value.trim(), null, true); });
            f.querySelector("input").focus();
          }));
          reply.innerHTML = "";
          reply.appendChild(opts);
          log.scrollTop = log.scrollHeight;
        }));
      }

      // ---------- board ----------
      function button(label, fn, main) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "cg-btn" + (main ? " is-main" : "");
        b.textContent = label;
        b.addEventListener("click", fn);
        return b;
      }
      const peg = k => k == null ? `<span class="cg-peg is-empty"></span>`
        : `<span class="cg-peg is-${E.COLOURS[k]}" title="${E.COLOURS[k]}">${E.COLOURS[k][0].toUpperCase()}</span>`;
      const clue = h => `<span class="cg-clue" role="img" aria-label="${h.exact} exact, ${h.misplaced} misplaced">
        ${'<i class="is-exact"></i>'.repeat(h.exact)}${'<i class="is-mis"></i>'.repeat(h.misplaced)}${"<i></i>".repeat(4 - h.exact - h.misplaced)}</span>
        <span class="cg-count">${h.exact} exact, ${h.misplaced} misplaced</span>`;
      function drawRows(history, current, by) {
        rowsEl.innerHTML = "";
        for (let i = 0; i < trial.max_guesses; i++) {
          const li = document.createElement("li");
          const h = history[i];
          const live = i === history.length && current;
          li.className = h ? "is-done" : live ? "is-live" : "";
          const who = h ? h.by : live ? by : null;
          li.innerHTML = `<span class="cg-by">${who === "ai" ? "" : who === "person" ? "You" : ""}</span>
            <span class="cg-pegs">${(h ? h.guess : live ? current : [null, null, null, null]).map(peg).join("")}</span>
            ${h ? clue(h) : ""}`;
          if (who === "ai") li.querySelector(".cg-by").textContent = trial.ai_name;
          rowsEl.appendChild(li);
        }
        return rowsEl.querySelector(".is-live");
      }

      function personTurn(history) {
        return new Promise(done => {
          const g = [null, null, null, null];
          let sel = 0, clears = 0;
          const start = at();
          controls.innerHTML = "";
          const pal = document.createElement("div");
          pal.className = "cg-palette";
          E.COLOURS.forEach((c, k) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = `cg-peg is-${c}`;
            b.textContent = c[0].toUpperCase();
            b.setAttribute("aria-label", cap(c));
            b.addEventListener("click", () => {
              g[sel] = k;
              const next = [1, 2, 3].map(d => (sel + d) % 4).find(i => g[i] === null);
              if (next !== undefined) sel = next;
              draw();
            });
            pal.appendChild(b);
          });
          const go = button("Submit guess", () => {
            if (g.includes(null)) return;
            controls.innerHTML = "";
            done({ guess: g.slice(), ms: at() - start, clears });
          }, true);
          controls.append(pal, go);
          function draw() {
            const live = drawRows(history, g, "person");
            live.querySelectorAll(".cg-peg").forEach((p, i) => {
              const b = document.createElement("button");
              b.type = "button";
              b.className = p.className + (i === sel ? " is-sel" : "");
              b.textContent = p.textContent;
              b.setAttribute("aria-label", `Position ${i + 1}, ${g[i] === null ? "empty" : E.COLOURS[g[i]]}`);
              b.addEventListener("click", () => { if (g[i] !== null) { g[i] = null; clears++; } sel = i; draw(); });
              p.replaceWith(b);
            });
            go.disabled = g.includes(null);
          }
          draw();
        });
      }

      async function aiTurn(round, history) {
        const first = E.propose(trial.seed, round, history);
        const other = E.propose(trial.seed, round, history, first);
        const start = at();
        controls.innerHTML = `<p class="cg-status"></p>`;
        controls.firstChild.textContent = `${trial.ai_name} is choosing a guess`;
        drawRows(history);
        await wait(trial.say_ms);
        drawRows(history, first, "ai");
        await say(other ? "propose" : "propose_only");
        const answer = swap => new Promise(done => {
          controls.innerHTML = "";
          controls.append(button("Play this guess", () => done("play"), true));
          if (swap) {
            const b = button(other ? "Ask for another idea" : "No other idea fits the clues", () => done("swap"));
            b.disabled = !other;
            controls.append(b);
          }
        });
        let guess = first, swapped = false, swap_ms = null;
        if (await answer(true) === "swap") {
          swapped = true;
          swap_ms = at() - start;
          guess = other;
          controls.innerHTML = "";
          drawRows(history, guess, "ai");
          await say("alternative");
          await answer(false);
        }
        controls.innerHTML = "";
        return { guess, ms: at() - start, swapped, swap_ms, first_idea: first, other_available: !!other };
      }

      async function playRound(n) {
        const code = codes[n], history = [], said = new Set();
        const wins = roundLog.filter(r => r.won).length;
        $(".cg-round").textContent = `Round ${n + 1} of ${trial.rounds}`;
        $(".cg-team").textContent = `Codes cracked together: ${wins}`;
        const startedAt = at();
        current = { round: n + 1, history };
        let won = false;
        while (history.length < trial.max_guesses && !won) {
          const by = history.length % 2 ? "ai" : "person";
          let hint = null, move;
          if (by === "person") {
            drawRows(history);
            if (history.length) {
              hint = E.hint(trial.seed, n, history);
              const out = E.ruledOut(history).filter(k => !said.has(k));
              out.forEach(k => said.add(k));
              const names = out.map(k => E.COLOURS[k]);
              const fact = names.length ? cap(names.join(" and ")) + (names.length > 1 ? " are" : " is") + " ruled out." : "";
              await say("hint", { color: E.COLOURS[hint.colour], pos: POS[hint.pos], fact });
            }
            move = await personTurn(history);
          } else move = await aiTurn(n, history);
          const s = E.score(code, move.guess);
          history.push({ by, guess: move.guess, exact: s.exact, misplaced: s.misplaced, ms: move.ms, t: at(),
            swapped: move.swapped, swap_ms: move.swap_ms, other_available: move.other_available,
            first_idea: move.first_idea && move.first_idea.map(k => E.COLOURS[k]), clears: move.clears,
            hint: hint && { position: hint.pos + 1, colour: E.COLOURS[hint.colour], followed: move.guess[hint.pos] === hint.colour } });
          drawRows(history);
          won = s.exact === 4;
          if (!won && history.length < trial.max_guesses) {
            const slot = s.exact === 3 ? "fb_high" : s.exact === 2 ? "fb_mid" : "fb_low";
            await say(slot, { exact: s.exact, misplaced: s.misplaced, left: trial.max_guesses - history.length });
          }
        }
        current = null;
        roundLog.push({ round: n + 1, code: code.map(k => E.COLOURS[k]), won, guesses: history.length,
          ms: at() - startedAt, moves: history.map(h => ({ ...h, guess: h.guess.map(k => E.COLOURS[k]) })) });
        $(".cg-team").textContent = `Codes cracked together: ${wins + (won ? 1 : 0)}`;
        if (!won) controls.innerHTML = `<p class="cg-status">The code was <span class="cg-pegs">${code.map(peg).join("")}</span></p>`;
        await say(won ? "win" : "lose");
      }

      if (trial.skip_button) {
        const b = button("Skip the game", () => finish(true));
        b.classList.add("cg-skip");
        $(".cg-chat .cg-head").appendChild(b);
      }

      const press = label => new Promise(done => {
        controls.appendChild(button(label, () => { controls.innerHTML = ""; done(); }, true));
      });

      (async () => {
        $(".cg-round").textContent = `Round 1 of ${trial.rounds}`;
        $(".cg-team").textContent = "Codes cracked together: 0";
        drawRows([]);
        await say("greet");
        await ask(0);
        await press("Start round 1");
        for (let n = 0; n < trial.rounds; n++) {
          if (n) {
            const line = S.round_start[(n - 1) % S.round_start.length];
            $(".cg-round").textContent = `Round ${n + 1} of ${trial.rounds}`;
            drawRows([]);
            await speak("round_start", phrases["q" + n] ? line.text : line.fallback);
          }
          await playRound(n);
          if (n + 1 < trial.rounds) {
            if (S.questions[n + 1]) await ask(n + 1);
            await press(`Start round ${n + 2}`);
          }
        }
        await say("close");
        await press("Continue");
        finish(false);
      })();
    }
  }
  CodeGamePlugin.info = info;
  return CodeGamePlugin;
})(jsPsychModule);
