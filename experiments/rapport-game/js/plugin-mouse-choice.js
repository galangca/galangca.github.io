/*
 * jsPsych plugin: mouse-choice  (v0.3.0)
 * A two-option choice made by moving the cursor from a Start button (bottom centre)
 * to one of two buttons in the top corners of a fixed-size stage. Records the full
 * cursor trajectory from the Start click to the response click.
 *
 * Sequence within a trial (Study 1 protocol, section 7.2):
 *   0. gate: the window must be at least min_window_w x min_window_h and (if
 *      require_fullscreen) in full screen; otherwise a panel asks the participant
 *      to fix it, and the sequence restarts from step 1 once fixed
 *   1. blank screen for `blank_ms`
 *   2. stage appears with the prompt only
 *   3. after `reveal_ms`, Start appears (with targets in the static arm)
 *   4. Start click begins recording; dynamic targets appear after upward movement
 *   5. if no movement within `move_warn_ms`, a reminder appears (trial is kept)
 *   6. click on a response button ends the trial
 * Keyboard activation and touch input are refused (with a message) at steps 4 and 6.
 *
 * Coordinates are in CSS pixels relative to the stage's top-left corner (y grows
 * downward; flip for mousetrap if needed). Samples are [t_ms_since_start_click, x, y].
 * Pointer events are recorded on every move, plus a fixed poll that repeats the last
 * position so pauses are captured. Sampling diagnostics are reported separately for
 * real pointer events (n_move_events, move_hz, max_move_gap_ms) and for the combined
 * series (n_samples, sampling_hz, max_gap_ms).
 */
var jsPsychMouseChoice = (function (jspsych) {
  "use strict";

  const P = jspsych.ParameterType;

  const info = {
    name: "mouse-choice",
    version: "0.3.0",
    parameters: {
      prompt: { type: P.HTML_STRING, default: "" },
      left: { type: P.OBJECT, default: { label: "Left", code: "left" } },
      right: { type: P.OBJECT, default: { label: "Right", code: "right" } },
      stage_width: { type: P.INT, default: 960 },
      stage_height: { type: P.INT, default: 640 },
      min_window_w: { type: P.INT, default: 1000 },
      min_window_h: { type: P.INT, default: 700 },
      require_fullscreen: { type: P.BOOL, default: true },
      blank_ms: { type: P.INT, default: 500 },
      reveal_ms: { type: P.INT, default: 1000 },
      move_warn_ms: { type: P.INT, default: 1000 },
      dynamic: { type: P.BOOL, default: false },
      upward_px: { type: P.INT, default: 12 },
      init_px: { type: P.INT, default: 3 },
      poll_ms: { type: P.INT, default: 10 },
      debug: { type: P.BOOL, default: false },
      debug_hold_ms: { type: P.INT, default: 2200 },
    },
    data: {
      choice: { type: P.STRING },
      choice_side: { type: P.STRING },
      rt_start: { type: P.INT },
      init_time: { type: P.INT },
      movement_time: { type: P.INT },
      total_time: { type: P.INT },
      samples: { type: P.COMPLEX },
    },
  };

  const MSG = {
    keyboard: "Please use the mouse or trackpad to click.",
    touch: "Please use a mouse or trackpad — touch input can't be used for this task.",
    prestart: "Click Start at the bottom first.",
    move: "Please start moving as soon as you can.",
  };

  class MouseChoicePlugin {
    constructor(jsPsych) {
      this.jsPsych = jsPsych;
    }

    trial(display_element, trial) {
      const W = trial.stage_width;
      const H = trial.stage_height;
      const now = () => performance.now();
      const fsSupported = !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);

      // ---------- state ----------
      let started = false;
      let tStart = null; // performance.now() at Start click
      let tReady = null; // Start enabled, common time origin in both arms
      let tTargets = null;
      let tBlank, tPrompt;
      let revealPoint = null;
      let x0 = null, y0 = null; // start position (stage-relative)
      let lastXY = null; // stage-relative
      let lastSampleT = -Infinity;
      let firstMoveT = null;
      let moveEvents = 0;
      let lastMoveT = 0;
      let maxMoveGap = 0;
      let leftWindow = false;
      let downType = null; // pointerType of the most recent pointerdown
      let startPointerType = null;
      let warned = false;
      let fsExits = 0;
      let fsDeclined = false;
      let gateShows = 0;
      let resizedDuring = false;
      let fsExitDuring = false;
      let prestartClicks = 0;
      let blockedClicks = 0;
      const samples = [];
      const timers = []; // all timers
      let seqTimers = []; // the blank/reveal sequence only (reset by the gate)
      let pollId = null;

      const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
      const seq = (fn, ms) => seqTimers.push(later(fn, ms));
      const cleanup = () => {
        timers.forEach(clearTimeout);
        if (pollId) clearInterval(pollId);
        document.removeEventListener("pointermove", onMove, true);
        document.removeEventListener("pointerdown", onDown, true);
        document.documentElement.removeEventListener("pointerleave", onLeave);
        document.removeEventListener("fullscreenchange", onFs);
        window.removeEventListener("resize", onResize);
      };

      // ---------- markup ----------
      display_element.innerHTML = "";
      const room = document.createElement("div");
      room.className = "mc-room";
      display_element.appendChild(room);

      const stage = document.createElement("div");
      stage.className = "mc-stage";
      stage.style.width = W + "px";
      stage.style.height = H + "px";
      stage.style.visibility = "hidden";
      stage.innerHTML = `
        <div class="mc-prompt">${trial.prompt}</div>
        <button type="button" class="mc-btn mc-left" data-side="left" aria-disabled="true" hidden><span>${trial.left.label}</span></button>
        <button type="button" class="mc-btn mc-right" data-side="right" aria-disabled="true" hidden><span>${trial.right.label}</span></button>
        <div class="mc-nudge" role="status" aria-live="polite"></div>
        <button type="button" class="mc-start" hidden>Start</button>
        <canvas class="mc-debug" width="${W}" height="${H}" hidden></canvas>
        <div class="mc-debug-read" hidden></div>`;
      room.appendChild(stage);

      const btnL = stage.querySelector(".mc-left");
      const btnR = stage.querySelector(".mc-right");
      const btnStart = stage.querySelector(".mc-start");
      const nudge = stage.querySelector(".mc-nudge");
      const say = (m) => { nudge.textContent = m; };

      const panel = document.createElement("div");
      panel.className = "mc-toosmall";
      panel.setAttribute("role", "alert");

      const sizeOK = () => window.innerWidth >= trial.min_window_w && window.innerHeight >= trial.min_window_h;
      const fsOK = () => !trial.require_fullscreen || !fsSupported || fsDeclined || !!document.fullscreenElement;

      const stageRect = () => stage.getBoundingClientRect();
      const rel = (el) => {
        const s = stageRect();
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left - s.left), y: Math.round(r.top - s.top), w: Math.round(r.width), h: Math.round(r.height) };
      };

      // ---------- listeners ----------
      function showTargets() {
        btnL.style.visibility = btnR.style.visibility = "visible";
        tTargets = now();
        if (started) {
          btnL.removeAttribute("aria-disabled");
          btnR.removeAttribute("aria-disabled");
          say("");
        }
      }
      function onMove(e) {
        if (!started || e.pointerType === "touch" || !e.isPrimary) return;
        const s = stageRect();
        lastXY = [e.clientX - s.left, e.clientY - s.top];
        const t = now() - tStart;
        moveEvents += 1;
        maxMoveGap = Math.max(maxMoveGap, t - lastMoveT);
        lastMoveT = t;
        if (firstMoveT === null && Math.hypot(lastXY[0] - x0, lastXY[1] - y0) >= trial.init_px) {
          firstMoveT = t;
          if (nudge.textContent === MSG.move) say("");
        }
        if (trial.dynamic && tTargets === null && y0 - lastXY[1] >= trial.upward_px) {
          revealPoint = lastXY.slice();
          showTargets();
        }
        samples.push([+t.toFixed(1), +lastXY[0].toFixed(1), +lastXY[1].toFixed(1)]);
        lastSampleT = t;
      }
      function onDown(e) { downType = e.pointerType || null; }
      function onLeave() { if (started) leftWindow = true; }
      function onFs() {
        if (!document.fullscreenElement) {
          fsExits += 1;
          if (started) fsExitDuring = true;
        }
        if (!started) gate();
      }
      function onResize() {
        if (started) resizedDuring = true;
        else gate();
      }

      document.addEventListener("pointermove", onMove, true);
      document.addEventListener("pointerdown", onDown, true);
      document.documentElement.addEventListener("pointerleave", onLeave);
      document.addEventListener("fullscreenchange", onFs);
      window.addEventListener("resize", onResize);

      // Refuse keyboard activation (detail 0) and touch; returns true if refused.
      const refused = (e) => {
        const type = e.pointerType || downType;
        if (type === "touch") { blockedClicks += 1; say(MSG.touch); return true; }
        if (e.detail === 0) { blockedClicks += 1; say(MSG.keyboard); return true; }
        return false;
      };

      // ---------- sequence ----------
      let shown = false;
      const resetSequence = () => {
        seqTimers.forEach(clearTimeout);
        seqTimers = [];
        shown = false;
        tReady = tTargets = null;
        tBlank = tPrompt = null;
        btnL.style.visibility = btnR.style.visibility = "hidden";
        stage.style.visibility = "hidden";
        btnL.hidden = btnR.hidden = btnStart.hidden = true;
        say("");
      };

      const showPanel = () => {
        gateShows += 1;
        const needFs = !fsOK();
        panel.innerHTML = needFs
          ? `<p class="mono">FULL SCREEN</p><p>This part of the study needs full screen.</p>
             <button type="button" class="btn mc-fs">Return to full screen</button>`
          : `<p class="mono">WINDOW TOO SMALL</p><p>Please make your browser window larger
             (at least ${trial.min_window_w} × ${trial.min_window_h}). The task continues automatically.</p>
             ${fsSupported && !document.fullscreenElement ? '<button type="button" class="btn mc-fs">Enter full screen</button>' : ""}`;
        const b = panel.querySelector(".mc-fs");
        if (b) {
          b.addEventListener("click", () => {
            document.documentElement.requestFullscreen().catch(() => { fsDeclined = true; gate(); });
          });
        }
        if (!panel.isConnected) room.appendChild(panel);
      };

      const gate = () => {
        if (started) return true;
        if (!sizeOK() || !fsOK()) {
          resetSequence();
          stage.style.display = "none";
          showPanel();
          return false;
        }
        panel.remove();
        stage.style.display = "";
        if (!shown) {
          shown = true;
          tBlank = now();
          seq(showStage, trial.blank_ms);
        }
        return true;
      };

      const showStage = () => {
        btnL.style.visibility = btnR.style.visibility = "hidden";
        btnL.hidden = btnR.hidden = false;
        stage.style.visibility = "visible";
        tPrompt = now();
        seq(() => {
          btnStart.hidden = false;
          tReady = now();
          if (trial.dynamic) say("Click Start, then move upwards to see both options.");
          else showTargets();
        }, trial.reveal_ms);
      };

      btnStart.addEventListener("click", (e) => {
        if (started || tReady === null || refused(e)) return;
        started = true;
        tStart = now();
        startPointerType = e.pointerType || downType;
        const s = stageRect();
        x0 = e.clientX - s.left;
        y0 = e.clientY - s.top;
        lastXY = [x0, y0];
        samples.push([0, +x0.toFixed(1), +y0.toFixed(1)]);
        lastSampleT = 0;
        say("");
        btnStart.classList.add("is-spent");
        stage.classList.add("is-live");
        if (!trial.dynamic) {
          btnL.removeAttribute("aria-disabled");
          btnR.removeAttribute("aria-disabled");
        }
        pollId = setInterval(() => {
          const t = now() - tStart;
          if (lastXY && t - lastSampleT >= trial.poll_ms) {
            samples.push([+t.toFixed(1), +lastXY[0].toFixed(1), +lastXY[1].toFixed(1)]);
            lastSampleT = t;
          }
        }, trial.poll_ms);
        later(() => {
          if (firstMoveT === null || tTargets === null) {
            warned = true;
            say(tTargets === null ? "Move upwards to see both options." : MSG.move);
          }
        }, trial.move_warn_ms);
      });

      const respond = (side, e) => {
        if (!started) { prestartClicks += 1; say(MSG.prestart); return; }
        if (tTargets === null || refused(e)) return;
        const tEnd = now();
        const t = tEnd - tStart;
        const s = stageRect();
        const endXY = [+(e.clientX - s.left).toFixed(1), +(e.clientY - s.top).toFixed(1)];
        const last = samples[samples.length - 1];
        // avoid duplicate timestamps (dt = 0 breaks velocity calculations)
        if (last && +t.toFixed(1) <= last[0]) samples[samples.length - 1] = [last[0], endXY[0], endXY[1]];
        else samples.push([+t.toFixed(1), endXY[0], endXY[1]]);
        maxMoveGap = Math.max(maxMoveGap, t - lastMoveT);
        const chosen = side === "left" ? trial.left : trial.right;

        let maxGap = 0;
        for (let i = 1; i < samples.length; i++) maxGap = Math.max(maxGap, samples[i][0] - samples[i - 1][0]);
        const dur = t / 1000;

        const data = {
          choice: chosen.code,
          choice_label: chosen.label,
          choice_side: side,
          left_code: trial.left.code,
          right_code: trial.right.code,
          start_mode: trial.dynamic ? "dynamic" : "static",
          stage_times_ms: {
            blank: 0, prompt: tPrompt - tBlank, ready: tReady - tBlank,
            start: tStart - tBlank, targets: tTargets - tBlank, response: tEnd - tBlank,
          },
          upward_threshold_px: trial.dynamic ? trial.upward_px : null,
          targets_after_start_ms: +(tTargets - tStart).toFixed(2),
          targets_to_click_ms: +(tEnd - tTargets).toFixed(2),
          reveal_xy: revealPoint,
          motion_duration_ms: firstMoveT === null ? null : Math.round(t - firstMoveT),
          rt_start: tReady === null ? null : Math.round(tStart - tReady),
          init_time: firstMoveT === null ? null : Math.round(firstMoveT),
          movement_time: Math.round(t),
          total_time: tReady === null ? null : Math.round(tEnd - tReady),
          start_x: +x0.toFixed(1),
          start_y: +y0.toFixed(1),
          end_x: endXY[0],
          end_y: endXY[1],
          samples: samples,
          n_samples: samples.length,
          sampling_hz: dur > 0 ? +(samples.length / dur).toFixed(1) : null,
          max_gap_ms: +maxGap.toFixed(1),
          n_move_events: moveEvents,
          move_hz: dur > 0 ? +(moveEvents / dur).toFixed(1) : null,
          max_move_gap_ms: +maxMoveGap.toFixed(1),
          left_window: leftWindow,
          move_warning_shown: warned,
          prestart_clicks: prestartClicks,
          blocked_clicks: blockedClicks,
          start_pointer_type: startPointerType,
          response_pointer_type: e.pointerType || downType,
          fullscreen_at_response: !!document.fullscreenElement,
          fullscreen_exits: fsExits,
          fullscreen_declined: fsDeclined,
          fullscreen_exit_during_trial: fsExitDuring,
          resized_during_trial: resizedDuring,
          gate_shown: gateShows,
          stage_w: W,
          stage_h: H,
          rect_left: rel(btnL),
          rect_right: rel(btnR),
          rect_start: rel(btnStart),
          window_w: window.innerWidth,
          window_h: window.innerHeight,
          screen_w: window.screen.width,
          screen_h: window.screen.height,
          dpr: window.devicePixelRatio,
          blank_ms: trial.blank_ms,
          reveal_ms: trial.reveal_ms,
        };
        // quality flags: based on real pointer events, not on the poll
        data.flag_no_movement = firstMoveT === null;
        data.flag_few_samples = moveEvents < 10;
        data.flag_gap = data.max_gap_ms > 100; // main-thread stall (poll could not run)
        data.flag_slow = data.movement_time > 10000;
        data.flag_layout = resizedDuring || fsExitDuring;

        // Signed stage-coordinate summaries. Preserve the raw path for normalized analyses.
        const stats = trajectoryStats(data);
        data.auc_px2 = stats.auc;
        data.mad_px = stats.mad;
        data.x_flips = stats.flips;
        data.opposite_excursion = stats.excursion;
        cleanup();
        btnL.disabled = btnR.disabled = true;

        if (trial.debug) {
          drawDebug(stage, data, chosen);
          setTimeout(() => this.finish(display_element, data), trial.debug_hold_ms);
        } else {
          this.finish(display_element, data);
        }
      };

      btnL.addEventListener("click", (e) => respond("left", e));
      btnR.addEventListener("click", (e) => respond("right", e));

      gate();
    }

    finish(display_element, data) {
      display_element.innerHTML = "";
      this.jsPsych.finishTrial(data);
    }
  }

  // ---------- provisional pilot summaries and debug overlay ----------
  // Reference line runs from the first to the last sample, as in mousetrap.
  function trajectoryStats(d) {
    const s = d.samples;
    if (!s || s.length < 2) return { auc: null, mad: null };
    const x0 = s[0][1], y0 = s[0][2];
    const end = s[s.length - 1];
    const x1 = end[1] - x0, y1 = end[2] - y0;
    const len = Math.hypot(x1, y1) || 1;
    // unit normal pointing toward the UNCHOSEN side
    let nx = -y1 / len, ny = x1 / len;
    const towardUnchosen = d.choice_side === "left" ? 1 : -1; // +x is toward right
    if (Math.sign(nx) !== towardUnchosen) { nx = -nx; ny = -ny; }
    let mad = 0, area = 0, prevP = null, prevD = null;
    for (const [, x, y] of s) {
      const px = x - x0, py = y - y0;
      const along = (px * x1 + py * y1) / len;
      const dev = px * nx + py * ny;
      if (Math.abs(dev) > Math.abs(mad)) mad = dev;
      if (prevP !== null) area += ((dev + prevD) / 2) * (along - prevP);
      prevP = along; prevD = dev;
    }
    // Count reversals only after 3 px of accumulated horizontal movement
    // away from the last extremum. Stationary poll samples cannot add flips.
    let direction = 0, extreme = x0, flips = 0, excursion = false;
    for (const [, x] of s) {
      if ((x - x0) * towardUnchosen >= 24) excursion = true;
      const delta = x - extreme;
      if (direction && direction * delta > 0) extreme = x;
      else if (Math.abs(delta) >= 3) {
        if (direction) flips++;
        direction = Math.sign(delta);
        extreme = x;
      }
    }
    return { auc: Math.round(area), mad: Math.round(mad), flips, excursion };
  }

  function drawDebug(stage, d, chosen) {
    const c = stage.querySelector(".mc-debug");
    const out = stage.querySelector(".mc-debug-read");
    c.hidden = false; out.hidden = false;
    const g = c.getContext("2d");
    g.clearRect(0, 0, c.width, c.height);
    const s = d.samples;
    const end = s[s.length - 1];
    g.setLineDash([4, 4]); g.strokeStyle = "rgba(27,26,23,.35)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(s[0][1], s[0][2]); g.lineTo(end[1], end[2]); g.stroke();
    g.setLineDash([]); g.strokeStyle = "#B8432B"; g.lineWidth = 2;
    g.beginPath(); s.forEach(([, x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    const st = trajectoryStats(d);
    out.textContent =
      `DEBUG  choice=${chosen.code}  moves=${d.n_move_events} (~${d.move_hz} Hz)  ` +
      `init=${d.init_time} ms  move=${d.movement_time} ms  ` +
      `AUC≈${st.auc} px²  MAD≈${st.mad} px`;
  }

  MouseChoicePlugin.info = info;
  MouseChoicePlugin.trajectoryStats = trajectoryStats;
  return MouseChoicePlugin;
})(jsPsychModule);
