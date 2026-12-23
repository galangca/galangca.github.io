/*
 * Code-breaking engine: rules, clue bookkeeping and the AI's moves.
 * It never sees the social-style condition, so help cannot differ between groups.
 * Moves depend only on the seed, the round and the guesses so far.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CodeEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const COLOURS = ["red", "blue", "green", "yellow"];
  const LENGTH = 4;
  const ALL = [];
  for (let n = 0; n < 256; n++) ALL.push([n >> 6 & 3, n >> 4 & 3, n >> 2 & 3, n & 3]);
  const same = (a, b) => a.every((v, i) => v === b[i]);

  function score(code, guess) {
    let exact = 0;
    const c = [0, 0, 0, 0], g = [0, 0, 0, 0];
    for (let i = 0; i < LENGTH; i++) {
      if (code[i] === guess[i]) exact++;
      else { c[code[i]]++; g[guess[i]]++; }
    }
    return { exact, misplaced: c.reduce((s, v, i) => s + Math.min(v, g[i]), 0) };
  }

  // Small seeded generator. The key keeps separate decisions independent.
  function rng(seed, key) {
    let h = 2166136261 ^ seed;
    for (const ch of String(key)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return function () {
      h = (h + 0x6D2B79F5) | 0;
      let t = Math.imul(h ^ h >>> 15, 1 | h);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const pick = (list, r) => list[Math.floor(r() * list.length)];

  // Hidden codes use two to four different colours.
  function makeCodes(seed, rounds) {
    const r = rng(seed, "codes"), out = [];
    while (out.length < rounds) {
      const c = pick(ALL, r);
      if (new Set(c).size > 1 && !out.some(o => same(o, c))) out.push(c);
    }
    return out;
  }

  const candidates = history => ALL.filter(c => history.every(h => {
    const s = score(c, h.guess);
    return s.exact === h.exact && s.misplaced === h.misplaced;
  }));

  const keyOf = (round, history) => round + "|" + history.map(h => h.guess.join("")).join("-");

  /* The AI plays any code that still fits the clues. It does not search for the
     most informative guess, so it is helpful without taking over. */
  function propose(seed, round, history, exclude) {
    const fits = candidates(history).filter(c => !exclude || !same(c, exclude));
    if (!fits.length) return null;
    return pick(fits, rng(seed, (exclude ? "alt|" : "move|") + keyOf(round, history)));
  }

  // One peg from a code that fits the clues, at a position that is still open.
  function hint(seed, round, history) {
    const fits = candidates(history);
    const r = rng(seed, "hint|" + keyOf(round, history));
    const code = pick(fits, r);
    const open = [0, 1, 2, 3].filter(i => fits.some(c => c[i] !== fits[0][i]));
    const pos = pick(open.length ? open : [0, 1, 2, 3], r);
    return { pos, colour: code[pos] };
  }

  // Colours that no longer appear in any code that fits the clues.
  function ruledOut(history) {
    const fits = candidates(history);
    return [0, 1, 2, 3].filter(k => !fits.some(c => c.includes(k)));
  }

  return { COLOURS, LENGTH, ALL, score, rng, makeCodes, candidates, propose, hint, ruledOut, same };
});
