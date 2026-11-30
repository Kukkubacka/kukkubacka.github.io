/* Padel Americano / Mexicano – match scheduler and score keeper.
 * Plain browser JavaScript, no build step. State is kept in localStorage.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'americano-app-v1';
  const PLAYER_COUNTS = [4, 8, 12, 16];
  const DEFAULT_POINTS = { 4: 32, 8: 32, 12: 20, 16: 16 };
  const MAX_PLAYERS = 16;
  const MAX_COURTS = 4;
  const MODES = { americano: 'Americano', mexicano: 'Mexicano' };
  const DEFAULT_MODE = 'americano';
  /**
   * Pair selection within each group of four in the ranking (indices 0..3 = places 1..4).
   * Americano uses it for the final round, Mexicano for every round.
   */
  const FINAL_ORDERS = {
    '14-23': { a: [0, 3], b: [1, 2], label: '1 & 4 vs 2 & 3', notice: '1 + 4 vs 2 + 3, 5 + 8 vs 6 + 7' },
    '13-24': { a: [0, 2], b: [1, 3], label: '1 & 3 vs 2 & 4', notice: '1 + 3 vs 2 + 4, 5 + 7 vs 6 + 8' },
  };
  const DEFAULT_FINAL_ORDER = '14-23';
  /** Pair selection of the tournament; tournaments saved before the option existed use the default. */
  const finalOrder = () => FINAL_ORDERS[state.finalOrder] || FINAL_ORDERS[DEFAULT_FINAL_ORDER];
  /** Tournaments saved before the mode option existed are Americano. */
  const isMexicano = () => !!state && state.mode === 'mexicano';

  /** Persistent tournament state (null when no tournament has been started). */
  let state = load();
  /** UI-only state. selected === null means "follow the current round". */
  const ui = { mode: state ? 'play' : 'setup', selected: null, showAll: false, draft: null };
  if (!state) ui.draft = newDraft();

  const app = document.getElementById('app');
  const topbar = document.getElementById('topbar-actions');

  // ------------------------------------------------------------------ storage
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const s = raw ? JSON.parse(raw) : null;
      return s && s.version === 1 ? s : null;
    } catch (e) {
      return null;
    }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
  }

  // ------------------------------------------------------------------ helpers
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function defaultPlayerName(i) { return 'Player ' + (i + 1); }
  function defaultCourtName(i) { return 'Court ' + (i + 1); }
  /** Value for a name field: default names are left empty so they show as the placeholder. */
  function customName(name, def) { return name && name !== def ? name : ''; }
  const playerName = i => state.players[i];
  /**
   * Pair for the match tables: both names on one line when they fit, otherwise one name per
   * line; a name longer than the column is cut with an ellipsis (full pair in the tooltip).
   */
  const pairNames = pair => `<div class="pair-names" title="${esc(playerName(pair[0]) + ' & ' + playerName(pair[1]))}">
      <span class="pn"><span class="pn-text">${esc(playerName(pair[0]))}</span><span class="amp">&amp;</span></span>
      <span class="pn"><span class="pn-text">${esc(playerName(pair[1]))}</span></span></div>`;

  function shuffled(n) {
    const a = [...Array(n).keys()];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Setup form with default values (Americano, 8 players, default points, shuffle on, empty names). */
  function newDraft() {
    const n = 8;
    return {
      name: '',
      mode: DEFAULT_MODE,
      n,
      points: DEFAULT_POINTS[n],
      shuffle: true,
      finalOrder: DEFAULT_FINAL_ORDER,
      players: new Array(MAX_PLAYERS).fill(''),
      courts: new Array(MAX_COURTS).fill(''),
    };
  }

  // ------------------------------------------------------------------ tournament model
  /**
   * Americano: the n-1 rounds come from the pre-computed schedule.
   * Mexicano: every round is paired from the standings (see computeFinal); round 1, with no
   * scores yet, follows the player order (shuffled when chosen), kept in `seed`.
   */
  function startTournament(d) {
    const n = d.n;
    const slotToPlayer = d.shuffle ? shuffled(n) : [...Array(n).keys()];
    const mexicano = d.mode === 'mexicano';
    const template = mexicano ? null : buildRegularRounds(n, slotToPlayer);
    if (template && !verifySchedule(n, template)) throw new Error('Schedule verification failed');
    state = {
      version: 1,
      name: cleanName(d.name),
      mode: mexicano ? 'mexicano' : 'americano',
      seed: mexicano ? slotToPlayer : undefined,
      n,
      points: d.points,
      finalOrder: d.finalOrder,
      players: d.players.slice(0, n).map((p, i) => effectivePlayerName(p, i)),
      courts: d.courts.slice(0, n / 4).map((c, i) => c.trim() || defaultCourtName(i)),
      template, // Americano: the n-1 regular rounds; re-used when play continues
      rounds: [],
      ended: false,
    };
    for (let k = 0; k < n - 1; k++) appendRegularRound();
    save();
  }

  /**
   * Appends the next regular round. The first n-1 rounds are the schedule; any further
   * ("extra") rounds repeat the schedule from round 1 onwards.
   */
  function appendRegularRound() {
    const played = state.rounds.filter(r => r.kind === 'regular').length;
    // Mexicano: no fixed matches; the round is paired from the standings (ranked).
    if (isMexicano()) {
      state.rounds.push({ kind: 'regular', ranked: true, no: played + 1, extra: played >= state.n - 1, matches: null });
      return;
    }
    const k = played % state.template.length;
    state.rounds.push({
      kind: 'regular',
      cycle: Math.floor(played / state.template.length) + 1,
      no: k + 1,
      extra: played >= state.template.length,
      matches: state.template[k].map(m => ({ court: m.court, a: m.a.slice(), b: m.b.slice(), sa: null, sb: null })),
    });
  }

  /** Final round: pairings are derived from the standings and frozen once a score is entered. */
  function appendFinalRound() {
    state.rounds.push({ kind: 'final', matches: null });
  }

  const hasFinal = () => state.rounds.some(r => r.kind === 'final');
  /** Rounds paired from the standings: the final, and every Mexicano round. */
  const isRanked = r => r.kind === 'final' || !!r.ranked;

  const matchDone = m => m.sa !== null && m.sb !== null;
  const roundDone = i => !!state.rounds[i].matches && state.rounds[i].matches.every(matchDone);
  const allBeforeDone = i => state.rounds.slice(0, i).every((_, k) => roundDone(k));

  /** Index of the first round that is not finished, or -1 when everything is played. */
  function currentRoundIndex() {
    for (let i = 0; i < state.rounds.length; i++) if (!roundDone(i)) return i;
    return -1;
  }

  /** Matches of a round; for an unfrozen ranked round they are computed from the standings. */
  function roundMatches(i) {
    const r = state.rounds[i];
    return r.matches || computeFinal(i);
  }

  /** Player statistics over rounds [0, upto). */
  function computeStats(upto) {
    const stats = state.players.map((name, i) => ({ i, name, pf: 0, pa: 0, played: 0, w: 0, d: 0, l: 0 }));
    state.rounds.slice(0, upto).forEach(r => {
      (r.matches || []).forEach(m => {
        if (!matchDone(m)) return;
        const upd = (pair, f, a) => pair.forEach(p => {
          const s = stats[p];
          s.pf += f; s.pa += a; s.played++;
          if (f > a) s.w++; else if (f < a) s.l++; else s.d++;
        });
        upd(m.a, m.sa, m.sb);
        upd(m.b, m.sb, m.sa);
      });
    });
    return stats;
  }

  /**
   * Ranking: points, then wins, then point difference, then original order
   * (in Mexicano the starting order, so round 1 follows the shuffled player order).
   */
  function ranking(upto) {
    const order = i => (state.seed ? state.seed.indexOf(i) : i);
    return computeStats(upto).sort((x, y) =>
      (y.pf - x.pf) || (y.w - x.w) || ((y.pf - y.pa) - (x.pf - x.pa)) || (order(x.i) - order(y.i)));
  }

  /**
   * Ranked round (final, and every Mexicano round): per group of four in the ranking, either
   * 1+4 vs 2+3 (5+8 vs 6+7, ...) or 1+3 vs 2+4 (5+7 vs 6+8, ...), as chosen in the setup.
   */
  function computeFinal(i) {
    const rank = ranking(i).map(s => s.i);
    const o = finalOrder();
    const matches = [];
    for (let c = 0; c < state.n / 4; c++) {
      const g = rank.slice(c * 4, c * 4 + 4);
      matches.push({ court: c, a: o.a.map(k => g[k]), b: o.b.map(k => g[k]), sa: null, sb: null });
    }
    return matches;
  }

  /** A round that has some scores but is not complete yet. */
  const roundStarted = i => !!state.rounds[i].matches && state.rounds[i].matches.some(m => m.sa !== null) && !roundDone(i);
  /** Index of the round being scored (started, not complete) other than round i, or -1. */
  const otherRoundInProgress = i => state.rounds.findIndex((_, k) => k !== i && roundStarted(k));

  /**
   * Scores can be entered when no other round is half-finished (once a round's first score is in,
   * that round must be completed before any other round can be scored) and, for ranked rounds,
   * when every earlier round is complete.
   */
  const canEnterScores = i => otherRoundInProgress(i) === -1
    && (!isRanked(state.rounds[i]) || !!state.rounds[i].matches || allBeforeDone(i));

  /** Parses a score; returns an integer 0..points, null for empty, or NaN when invalid. */
  function parseScore(text) {
    const t = text.trim();
    if (t === '') return null;
    if (!/^\d{1,3}$/.test(t)) return NaN;
    const v = parseInt(t, 10);
    return v >= 0 && v <= state.points ? v : NaN;
  }

  function setScore(ri, mi, side, value) {
    const r = state.rounds[ri];
    if (!r.matches) r.matches = computeFinal(ri); // freeze ranked pairings on first entry
    const m = r.matches[mi];
    if (value === null) {
      m.sa = m.sb = null;
    } else if (side === 'a') {
      m.sa = value; m.sb = state.points - value;
    } else {
      m.sb = value; m.sa = state.points - value;
    }
    // An untouched ranked round follows the standings again.
    if (isRanked(r) && r.matches.every(x => x.sa === null)) r.matches = null;
    save();
  }

  const anyScores = () => !!state && state.rounds.some(r => r.matches && r.matches.some(m => m.sa !== null));

  function roundLabel(i) {
    const r = state.rounds[i];
    if (r.kind === 'final') return 'Final round';
    const regularBefore = state.rounds.slice(0, i).filter(x => x.kind === 'regular').length;
    return 'Round ' + (regularBefore + 1);
  }
  function chipLabel(i) {
    const r = state.rounds[i];
    if (r.kind === 'final') return 'F';
    return String(state.rounds.slice(0, i).filter(x => x.kind === 'regular').length + 1);
  }

  // ------------------------------------------------------------------ rendering
  function render() {
    const active = document.activeElement;
    const focusKey = active && active.dataset && active.dataset.key;
    const wasScore = !!(active && active.classList && active.classList.contains('score'));

    renderTopbar();
    renderTitle();
    if (ui.mode === 'play') (state.ended ? renderResults : renderPlay)(); else renderSetup();

    if (focusKey) {
      const el = app.querySelector(`[data-key="${focusKey}"]`);
      if (el && !el.disabled) { el.focus(); if (el.select) el.select(); return; }
    }
    if (wasScore) {
      // The focused round moved on (e.g. it was completed) – focus the first open score field.
      const first = app.querySelector('.score:not(:disabled)');
      if (first && first.value === '') first.focus();
    }
  }

  /**
   * Tournament name and mode next to the app name, in the tab title, and the page theme:
   * Mexicano has red backgrounds (also while Mexicano is selected in the setup).
   */
  function renderTitle() {
    const fromDraft = ui.mode !== 'play' || !state;
    const name = fromDraft ? (ui.draft ? cleanName(ui.draft.name) : '') : state.name || '';
    const mode = fromDraft ? (ui.draft ? ui.draft.mode : DEFAULT_MODE) : state.mode || DEFAULT_MODE;
    document.body.classList.toggle('mode-mexicano', mode === 'mexicano');
    const el = document.getElementById('tournament-title');
    if (el) {
      el.innerHTML = `${name ? `<span class="tournament-name" title="${esc(name)}">${esc(name)}</span>` : ''}
        <span class="mode-badge">${MODES[mode]}</span>`;
    }
    document.title = name ? `${name} – Padel App` : 'Padel App';
  }

  function renderTopbar() {
    if (ui.mode === 'play' && state.ended) {
      topbar.innerHTML = `
        <button class="btn" data-action="reopen">Back to scoring</button>
        <button class="btn" data-action="print">Print</button>
        <button class="btn" data-action="new">New tournament</button>`;
    } else if (ui.mode === 'play') {
      topbar.innerHTML = `
        <button class="btn" data-action="edit">Edit names</button>
        <button class="btn" data-action="new">New tournament</button>`;
    } else if (ui.mode === 'edit') {
      topbar.innerHTML = `<button class="btn" data-action="cancel-edit">Back to tournament</button>`;
    } else {
      topbar.innerHTML = state ? `<button class="btn" data-action="cancel-edit">Back to tournament</button>` : '';
    }
  }

  // ---- setup / edit
  function renderSetup() {
    const d = ui.draft;
    const editing = ui.mode === 'edit';
    const pointsLocked = editing && anyScores();
    const mexicano = d.mode === 'mexicano';
    // Americano: the pair selection is used for the final only, so it can change until the final
    // starts. Mexicano: it pairs every round, so it is fixed once the first score is entered.
    const orderLocked = editing && (mexicano ? anyScores() : hasFinal());
    const orderLockedMsg = mexicano
      ? 'The pair selection cannot be changed after scores have been entered'
      : 'The pair selection cannot be changed after the final round has been started';
    const courts = d.n / 4;
    const hint = mexicano
      ? `${d.n - 1} rounds + final round. Round 1 follows the player order; every later round is paired
          from the current standings (${FINAL_ORDERS[d.finalOrder].notice}, …).`
      : `${d.n - 1} rounds (Every player partners every other player exactly once
          and meets every opponent exactly twice) + final round.`;

    app.innerHTML = `
      <section class="card setup">
        <h2>${editing ? 'Edit tournament' : 'New tournament'}</h2>
        <div class="field-row">
          <div class="field field-wide">
            <label for="tournament-name">Tournament name</label>
            <input id="tournament-name" class="text-input" maxlength="60" placeholder="e.g. Friday Padel"
              value="${esc(d.name)}" autocomplete="off">
          </div>
          <div class="field">
            <span class="label">Playing mode</span>
            <div class="segmented" role="group" aria-label="Playing mode">
              ${Object.entries(MODES).map(([key, label]) => `<button type="button" data-action="mode" data-mode="${key}"
                  class="${key === d.mode ? 'active' : ''}" ${editing ? 'disabled title="The playing mode cannot be changed after the tournament has started"' : ''}>${label}</button>`).join('')}
            </div>
          </div>
        </div>
        <div class="field-row align-top">
          <div class="field">
            <span class="label">Players</span>
            <div class="segmented" role="group" aria-label="Number of players">
              ${PLAYER_COUNTS.map(n => `<button type="button" data-action="count" data-n="${n}"
                  class="${n === d.n ? 'active' : ''}" ${editing ? 'disabled' : ''}>${n}</button>`).join('')}
            </div>
            ${editing ? '' : `
            <label class="checkbox"><input type="checkbox" id="shuffle" ${d.shuffle ? 'checked' : ''}> Shuffle players randomly</label>`}
          </div>
          <div class="field">
            <label for="points">Points per match</label>
            <input id="points" class="text-input points-input" inputmode="numeric" value="${d.points}"
              ${pointsLocked ? 'disabled title="Points cannot be changed after scores have been entered"' : ''}>
          </div>
          <div class="field">
            <span class="label">Pair selection${mexicano ? ' (every round)' : ' (final round)'}</span>
            <div class="segmented" role="group" aria-label="Pair selection">
              ${Object.entries(FINAL_ORDERS).map(([key, o]) => `<button type="button" data-action="final-order" data-order="${key}"
                  class="${key === d.finalOrder ? 'active' : ''}" ${orderLocked ? `disabled title="${orderLockedMsg}"` : ''}>${o.label}</button>`).join('')}
            </div>
          </div>
          <div class="field"><span class="label">Courts</span><div class="static-value">${courts}</div></div>
        </div>
        <p class="hint">${hint}</p>

        <h3>Players</h3>
        <div class="name-grid">
          ${d.players.slice(0, d.n).map((p, i) => `
            <div class="numbered"><span>${i + 1}</span>
              <input class="text-input" data-player="${i}" maxlength="30" placeholder="${defaultPlayerName(i)}" value="${esc(p)}">
            </div>`).join('')}
        </div>

        <h3>Courts</h3>
        <div class="name-grid">
          ${d.courts.slice(0, courts).map((c, i) => `
            <div class="numbered"><span>${i + 1}</span>
              <input class="text-input" data-court="${i}" maxlength="30" placeholder="${defaultCourtName(i)}" value="${esc(c)}">
            </div>`).join('')}
        </div>

        <div class="error-msg" id="setup-error"></div>
        <div class="actions">
          ${state ? `<button class="btn" data-action="cancel-edit">Cancel</button>` : ''}
          <button class="btn primary" data-action="${editing ? 'save-edit' : 'start'}">${editing ? 'Save' : 'Generate schedule'}</button>
        </div>
      </section>`;
    updateNameValidation();
  }

  /** Trimmed, single spaces. */
  const cleanName = t => String(t || '').trim().replace(/\s+/g, ' ');
  /** Name as used in the tournament: trimmed, single spaces, empty -> default name. */
  const effectivePlayerName = (p, i) => p.trim().replace(/\s+/g, ' ') || defaultPlayerName(i);

  /** Indices of player fields whose name (case-insensitive) is used more than once. */
  function duplicatePlayers(d) {
    const keys = d.players.slice(0, d.n).map((p, i) => effectivePlayerName(p, i).toLowerCase());
    const dups = new Set();
    keys.forEach((k, i) => { if (keys.indexOf(k) !== i) { dups.add(i); dups.add(keys.indexOf(k)); } });
    return dups;
  }

  /**
   * Live check while names are typed: duplicates are marked red, a message names them and
   * the Generate/Save button stays disabled until every name is unique.
   */
  function updateNameValidation() {
    const d = ui.draft;
    const dups = duplicatePlayers(d);
    app.querySelectorAll('input[data-player]').forEach(el => {
      const bad = dups.has(+el.dataset.player);
      el.classList.toggle('invalid', bad);
      el.setAttribute('aria-invalid', bad ? 'true' : 'false');
      el.title = bad ? 'This name is already used by another player' : '';
    });
    // One entry per duplicated name (case-insensitive), spelled as in the first field using it.
    const byKey = new Map();
    [...dups].sort((a, b) => a - b).forEach(i => {
      const name = effectivePlayerName(d.players[i], i);
      if (!byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
    });
    const names = [...byKey.values()];
    const msg = document.getElementById('setup-error');
    if (msg) {
      msg.textContent = names.length
        ? `Each player needs a unique name – used more than once: ${names.map(n => `"${n}"`).join(', ')}.`
        : '';
    }
    const btn = app.querySelector('.setup .btn.primary');
    if (btn) btn.disabled = names.length > 0;
  }

  function validateDraft(d) {
    const pts = String(d.points).trim();
    if (!/^\d+$/.test(pts) || +pts < 1 || +pts > 999) return 'Points per match must be a whole number between 1 and 999.';
    d.points = +pts;
    if (duplicatePlayers(d).size) return 'Each player needs a unique name.';
    return null;
  }

  // ---- play
  function renderPlay() {
    const cur = currentRoundIndex();
    const sel = displayedRound();
    const last = state.rounds.length - 1;
    const blocks = ui.showAll ? state.rounds.map((_, i) => roundBlock(i, cur)).join('') : roundBlock(sel, cur);

    app.innerHTML = `
      <div class="layout">
        <section class="card pairs-col">
          <div class="pairs-head">
            <h2>Pairings &amp; scores</h2>
            <button class="btn small" data-action="toggle-all">${ui.showAll ? 'Show one round' : 'Show all rounds'}</button>
          </div>
          ${ui.showAll ? '' : `<nav class="round-nav" id="round-nav">${roundNav(cur, sel)}</nav>`}
          ${blocks}
          <div id="round-actions">${roundActions(ui.showAll ? last : sel)}</div>
        </section>
        <aside class="card standings-col">
          <h2>Standings</h2>
          <div id="standings">${standingsTable()}</div>
        </aside>
      </div>`;
  }

  /** Round shown in the single-round view. */
  function displayedRound() {
    const cur = currentRoundIndex();
    const sel = ui.selected === null ? (cur === -1 ? state.rounds.length - 1 : cur) : ui.selected;
    return Math.min(sel, state.rounds.length - 1);
  }

  /**
   * Buttons under a round. They appear as soon as every match of the round has a valid score:
   *  - rounds still unplayed:               "Next round: <next unplayed round>"
   *  - every round played (whichever round was completed last, so also when the rounds were
   *    played out of order):
   *      after the scheduled rounds:        "Continue playing" or "Start final round"
   *      after an extra round:              "Next extra round" or "Start final round"
   *      after the final:                   "End tournament"
   *  - the last extra round, not complete:  "Start final round" (disabled) with a hint
   * Every completed round also offers "End tournament", so play can be stopped at any time.
   * After "Back to scoring" on the results page it is called "Save" (returns to the results)
   * until play continues with a new round or the final.
   */
  function roundActions(i) {
    const r = state.rounds[i];
    const done = roundDone(i);
    const last = state.rounds.length - 1;
    const lastRound = state.rounds[last];
    const open = currentRoundIndex(); // first unplayed round, -1 when every round is played
    const wrap = (inner, hint) => `<div class="actions">${hint ? `<span class="hint actions-hint">${hint}</span>` : ''}${inner}</div>`;
    // Reopened with "Back to scoring": the tournament was already ended, so the button saves the
    // corrections and returns to the results.
    const endLabel = state.reopened ? 'Save' : 'End tournament';
    const endTitle = state.reopened ? ' title="Save the changes and return to the results"' : '';
    const endBtn = `<button class="btn${state.reopened ? ' primary' : ''}" id="end-tournament" data-action="end-tournament"${endTitle}>${endLabel}</button>`;
    // While reopened, "Save" is the main button; the others are shown as normal buttons.
    const main = state.reopened ? 'btn' : 'btn primary';

    if (!done) {
      return i === last && r.extra
        ? wrap('<button class="btn primary" id="start-final" data-action="start-final" disabled>Start final round</button>',
          'Enter all scores of this round to start the final.')
        : '';
    }
    if (open !== -1) {
      // Rounds still unplayed: go to the next one after this round (or the first one before it).
      const next = state.rounds.findIndex((_, k) => k > i && !roundDone(k));
      const target = next === -1 ? open : next;
      return wrap(`${endBtn}<button class="${main}" id="next-round" data-action="next-round" data-r="${target}">Next round: ${roundLabel(target)} →</button>`);
    }
    if (lastRound.kind === 'final') {
      return wrap(`<button class="btn primary" id="end-tournament" data-action="end-tournament"${endTitle}>${endLabel}</button>`);
    }
    if (lastRound.extra) {
      return wrap(`
        ${endBtn}
        <button class="btn" id="next-round" data-action="next-round" data-r="${last + 1}">Next extra round →</button>
        <button class="${main}" id="start-final" data-action="start-final">Start final round</button>`);
    }
    return wrap(`
        ${endBtn}
        <button class="btn" id="continue" data-action="continue">Continue playing${isMexicano() ? '' : ' (restart from round 1)'}</button>
        <button class="${main}" id="start-final" data-action="start-final">Start final round →</button>`);
  }

  function roundNav(cur, sel) {
    return state.rounds.map((r, i) => {
      const cls = ['chip', roundDone(i) ? 'done' : '', i === cur ? 'current' : '', i === sel ? 'selected' : ''].join(' ');
      return `<button class="${cls}" data-action="select" data-r="${i}" title="${roundLabel(i)}">${chipLabel(i)}</button>`;
    }).join('');
  }

  function statusBadge(i, cur) {
    if (roundDone(i)) return `<span class="badge done" data-badge="${i}">Completed</span>`;
    if (i === cur) return `<span class="badge live" data-badge="${i}">Now playing</span>`;
    return `<span class="badge" data-badge="${i}">Upcoming</span>`;
  }

  function roundBlock(i, cur) {
    const r = state.rounds[i];
    const matches = roundMatches(i);
    const editable = canEnterScores(i);
    const badge = statusBadge(i, cur);
    const cycle = r.extra
      ? `<span class="badge">Extra round${isMexicano() ? '' : ` · schedule round ${r.no}`}</span>` : '';
    let notice = '';
    const busy = otherRoundInProgress(i);
    if (busy !== -1) {
      notice = `<p class="notice">${esc(roundLabel(busy))} is being scored – finish it before entering scores here.
        <button type="button" class="link-btn" data-action="select" data-r="${busy}">Go to ${esc(roundLabel(busy))}</button></p>`;
    } else if (isRanked(r) && !r.matches) {
      const what = r.kind === 'final' ? 'Final pairings' : 'Pairings';
      notice = editable
        ? `<p class="notice">${what} from the standings: ${finalOrder().notice}, … They are fixed once the first score is entered.</p>`
        : '<p class="notice">Provisional pairings – this round is set from the standings once all previous rounds are complete.</p>';
    }

    const rows = matches.map((m, mi) => {
      const done = matchDone(m);
      const aCls = done ? (m.sa > m.sb ? 'win' : m.sa < m.sb ? 'loss' : '') : '';
      const bCls = done ? (m.sb > m.sa ? 'win' : m.sb < m.sa ? 'loss' : '') : '';
      // inputmode="none": tapping opens the score picker instead of the on-screen keyboard;
      // a physical keyboard can still type the score.
      const inp = (side, v) => `<input class="score" inputmode="none" autocomplete="off" maxlength="3"
          data-r="${i}" data-m="${mi}" data-s="${side}" data-key="${i}-${mi}-${side}"
          value="${v === null ? '' : v}" placeholder="–" ${editable ? '' : 'disabled'}
          aria-label="${esc(state.courts[m.court])}, score for ${side === 'a' ? 'left' : 'right'} pair">`;
      return `<tr>
          <td class="court">${esc(state.courts[m.court])}</td>
          <td class="pair ${aCls}">${pairNames(m.a)}</td>
          <td class="scores">${inp('a', m.sa)}<span class="dash">–</span>${inp('b', m.sb)}</td>
          <td class="pair right ${bCls}">${pairNames(m.b)}</td>
        </tr>`;
    }).join('');

    return `
      <div class="round-block">
        <div class="round-title"><h3>${roundLabel(i)}</h3>${badge}${cycle}</div>
        ${notice}
        <table class="match-table scoring">
          <colgroup><col class="col-court"><col><col class="col-scores"><col></colgroup>
          <thead><tr><th>Court</th><th>Pair</th><th class="center">Score</th><th class="num">Pair</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${roundStarted(i) ? `<div class="actions cancel-scoring">
          <span class="hint actions-hint">Started the wrong round? Cancel clears this round's scores.</span>
          <button class="btn danger" data-action="cancel-scoring" data-r="${i}">Cancel scoring</button>
        </div>` : ''}
      </div>`;
  }

  // ---- results (after "End tournament")
  function renderResults() {
    const rank = ranking(state.rounds.length);
    const podium = rank.slice(0, 3).map((s, k) => `
        <div class="podium-place p${k + 1}">
          <div class="podium-rank">${['1st', '2nd', '3rd'][k]}</div>
          <div class="podium-name" title="${esc(s.name)}">${esc(s.name)}</div>
          <div class="podium-pts">${s.pf} pts</div>
        </div>`).join('');

    const games = state.rounds.map((r, i) => {
      const rows = (r.matches || []).filter(matchDone).map(m => {
        const aCls = m.sa > m.sb ? 'win' : m.sa < m.sb ? 'loss' : '';
        const bCls = m.sb > m.sa ? 'win' : m.sb < m.sa ? 'loss' : '';
        return `<tr>
            <td class="court">${esc(state.courts[m.court])}</td>
            <td class="pair ${aCls}">${pairNames(m.a)}</td>
            <td class="scores result-score">${m.sa}<span class="dash">–</span>${m.sb}</td>
            <td class="pair right ${bCls}">${pairNames(m.b)}</td>
          </tr>`;
      }).join('');
      if (!rows) return '';
      const extra = r.extra ? '<span class="badge">Extra round</span>' : '';
      return `<div class="round-block">
          <div class="round-title"><h3>${roundLabel(i)}</h3>${extra}</div>
          <table class="match-table scoring results">
            <colgroup><col class="col-court"><col><col class="col-scores"><col></colgroup>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    }).join('');

    app.innerHTML = `
      <div class="layout results-layout">
        <section class="card pairs-col">
          <h2>Played games</h2>
          ${games}
        </section>
        <aside class="card standings-col">
          <h2>Final results</h2>
          <div class="podium">${podium}</div>
          <div id="standings">${standingsTable()}</div>
        </aside>
      </div>`;
  }

  /**
   * Standings column header with a tooltip. It opens on hover, and on keyboard focus or tap
   * (tabindex makes the header focusable, so it also works on touch screens).
   */
  const tipHeader = (label, tip) => `<th class="num"><span class="tip" tabindex="0" aria-label="${esc(label)}: ${esc(tip)}"
      data-tip="${esc(tip)}">${esc(label)}</span></th>`;

  function standingsTable() {
    const rank = ranking(state.rounds.length);
    const rows = rank.map((s, k) => {
      const diff = s.pf - s.pa;
      return `<tr class="${k === 0 && s.played > 0 ? 'top' : ''}">
          <td class="rank">${k + 1}.</td>
          <td class="player">${esc(s.name)}</td>
          <td class="num pts">${s.pf}</td>
          <td class="num">${s.played}</td>
          <td class="num sub">${s.w}-${s.d}-${s.l}</td>
          <td class="num sub">${diff > 0 ? '+' : ''}${diff}</td>
        </tr>`;
    }).join('');
    return `<table class="standings">
        <thead><tr><th>#</th><th>Player</th>
          ${tipHeader('Pts', "Points: total of the points scored by the player's pair in each match")}
          ${tipHeader('M', 'Matches played')}
          ${tipHeader('W-D-L', 'Won – drawn – lost matches')}
          ${tipHeader('+/-', 'Point difference: points scored minus points conceded')}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="hint">${state.points} points per match · ties broken by wins, then point difference.</p>
      <div class="storage-actions">
        <button class="btn small danger" id="clear-storage" data-action="clear-storage">Clear saved data</button>
      </div>`;
  }

  // ------------------------------------------------------------------ events
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;

    switch (action) {
      case 'final-order':
        ui.draft.finalOrder = btn.dataset.order;
        render();
        break;
      case 'mode':
        ui.draft.mode = btn.dataset.mode;
        render();
        break;
      case 'count': {
        const n = +btn.dataset.n;
        ui.draft.n = n;
        ui.draft.points = DEFAULT_POINTS[n];
        render();
        break;
      }
      case 'start': {
        const err = validateDraft(ui.draft);
        if (err) { document.getElementById('setup-error').textContent = err; return; }
        if (state && !confirm('Start a new tournament? The current tournament and its scores will be lost.')) return;
        startTournament(ui.draft);
        ui.mode = 'play'; ui.selected = null; ui.showAll = false;
        render();
        break;
      }
      case 'edit':
        ui.draft = {
          name: state.name || '', mode: state.mode || DEFAULT_MODE,
          n: state.n, points: state.points, shuffle: false, finalOrder: state.finalOrder || DEFAULT_FINAL_ORDER,
          players: Array.from({ length: MAX_PLAYERS }, (_, i) => customName(state.players[i], defaultPlayerName(i))),
          courts: Array.from({ length: MAX_COURTS }, (_, i) => customName(state.courts[i], defaultCourtName(i))),
        };
        ui.mode = 'edit';
        render();
        break;
      case 'save-edit': {
        const err = validateDraft(ui.draft);
        if (err) { document.getElementById('setup-error').textContent = err; return; }
        state.players = ui.draft.players.slice(0, state.n).map((p, i) => effectivePlayerName(p, i));
        state.courts = ui.draft.courts.slice(0, state.n / 4).map((c, i) => c.trim() || defaultCourtName(i));
        state.name = cleanName(ui.draft.name);
        if (!anyScores()) state.points = ui.draft.points;
        if (isMexicano() ? !anyScores() : !hasFinal()) state.finalOrder = ui.draft.finalOrder;
        save();
        ui.mode = 'play';
        render();
        break;
      }
      case 'cancel-edit':
        ui.mode = 'play';
        render();
        break;
      case 'new':
        ui.draft = newDraft();
        ui.mode = 'setup';
        render();
        break;
      case 'toggle-all':
        ui.showAll = !ui.showAll;
        render();
        break;
      case 'next-round': {
        // data-r: the round to go to; past the last round a new extra round is added.
        const next = btn.dataset.r !== undefined ? +btn.dataset.r
          : (ui.showAll ? state.rounds.length - 1 : displayedRound()) + 1;
        if (next >= state.rounds.length) { appendRegularRound(); delete state.reopened; save(); }
        goToRound(next);
        break;
      }
      case 'continue':
        appendRegularRound();
        delete state.reopened; // playing on: "End tournament" again instead of "Save"
        save();
        goToRound(state.rounds.length - 1);
        break;
      case 'start-final':
        if (!hasFinal() && allBeforeDone(state.rounds.length)) {
          appendFinalRound();
          delete state.reopened;
          save();
          goToRound(state.rounds.length - 1);
        }
        break;
      case 'end-tournament':
        state.ended = true;
        delete state.reopened;
        save();
        window.scrollTo(0, 0);
        render();
        break;
      case 'reopen':
        state.ended = false;
        state.reopened = true; // the round buttons show "Save" instead of "End tournament"
        save();
        ui.selected = null;
        render();
        break;
      case 'clear-storage':
        if (!confirm('Are you sure you want to clear the saved data?\n\n'
          + 'The current tournament, its players and all scores will be deleted. This cannot be undone.')) return;
        try { localStorage.removeItem(STORAGE_KEY); sessionStorage.clear(); } catch (e) { /* storage unavailable */ }
        state = null;
        ui.mode = 'setup'; ui.selected = null; ui.showAll = false;
        ui.draft = newDraft();
        window.scrollTo(0, 0);
        render();
        break;
      case 'print':
        window.print();
        break;
      case 'cancel-scoring': {
        // Clears every score of a half-scored round (e.g. scores started in the wrong round),
        // which unlocks the other rounds again.
        const i = +btn.dataset.r;
        const r = state.rounds[i];
        if (!r || !roundStarted(i)) return;
        if (!confirm(`Cancel scoring ${roundLabel(i)}? All scores entered in this round will be cleared.`)) return;
        r.matches.forEach(m => { m.sa = m.sb = null; });
        if (isRanked(r)) r.matches = null; // an untouched ranked round follows the standings again
        save();
        render();
        break;
      }
      case 'select': {
        const i = +btn.dataset.r;
        ui.selected = i === currentRoundIndex() ? null : i;
        render();
        break;
      }
    }
  });

  /** Shows round i and puts the cursor in its first empty score field. */
  function goToRound(i) {
    ui.selected = i === currentRoundIndex() ? null : i;
    render();
    const block = ui.showAll ? app.querySelectorAll('.round-block')[i] : app;
    const first = block && block.querySelector('.score:not(:disabled)');
    if (first && first.value === '') first.focus();
  }

  document.addEventListener('input', e => {
    const t = e.target;
    if (ui.mode !== 'play') {
      if (t.dataset.player !== undefined) { ui.draft.players[+t.dataset.player] = t.value; updateNameValidation(); }
      else if (t.dataset.court !== undefined) ui.draft.courts[+t.dataset.court] = t.value;
      else if (t.id === 'points') ui.draft.points = t.value;
      else if (t.id === 'tournament-name') { ui.draft.name = t.value; renderTitle(); }
      else if (t.id === 'shuffle') ui.draft.shuffle = t.checked;
      return;
    }
    if (!t.classList.contains('score')) return;

    const ri = +t.dataset.r, mi = +t.dataset.m, side = t.dataset.s;
    if (!canEnterScores(ri)) { scheduleRender(); return; } // another round is being scored
    const v = parseScore(t.value);
    const other = app.querySelector(`[data-key="${ri}-${mi}-${side === 'a' ? 'b' : 'a'}"]`);
    if (Number.isNaN(v)) {
      t.classList.add('invalid');
      t.title = `Enter a whole number between 0 and ${state.points}`;
      return; // invalid input is never stored; it is reverted when the field loses focus
    }
    t.classList.remove('invalid');
    t.title = '';
    if (other) { other.classList.remove('invalid'); other.value = v === null ? '' : String(state.points - v); }
    // Stay on the round being scored; moving on is done with the "Next round" button.
    if (!ui.showAll && ui.selected === null) ui.selected = ri;
    setScore(ri, mi, side, v);
    // Live update of the standings and the round navigation; the full redraw happens on change.
    document.getElementById('standings').innerHTML = standingsTable();
    const badge = app.querySelector(`[data-badge="${ri}"]`);
    if (badge) badge.outerHTML = statusBadge(ri, currentRoundIndex());
    const slot = document.getElementById('round-actions');
    if (slot) slot.innerHTML = roundActions(ui.showAll ? state.rounds.length - 1 : ri);
  });

  // A score field fires "change" when it loses focus – which also happens on mousedown when the
  // user clicks a button. Redrawing at that moment would replace the button before mouseup and
  // the click would be lost, so while a pointer is pressed the redraw waits until it is released
  // (the click handler runs first).
  let pointerDown = false;
  let renderPending = false;
  function scheduleRender() {
    if (pointerDown) { renderPending = true; return; }
    setTimeout(render, 0);
  }
  document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
  const release = () => {
    pointerDown = false;
    if (renderPending) { renderPending = false; setTimeout(render, 0); }
  };
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);

  // ---- score picker: clicking/tapping a score field opens a dialog with a button for every
  // possible score (0 ... points). The other pair's score is filled in automatically.
  let picker = null; // { ri, mi, side, returnFocus }

  function openScorePicker(input) {
    const ri = +input.dataset.r, mi = +input.dataset.m, side = input.dataset.s;
    if (!canEnterScores(ri)) { render(); return; } // another round is being scored
    const m = roundMatches(ri)[mi];
    const current = side === 'a' ? m.sa : m.sb;
    const own = side === 'a' ? m.a : m.b;
    const opp = side === 'a' ? m.b : m.a;
    const names = pair => pair.map(p => esc(state.players[p])).join(' &amp; ');
    const buttons = Array.from({ length: state.points + 1 }, (_, v) => `
        <button type="button" class="pick ${v * 2 === state.points ? 'draw' : v * 2 < state.points ? 'low' : 'high'} ${v === current ? 'active' : ''}" data-pick="${v}"
          aria-label="${v} – ${state.points - v}">${v}<span class="pick-opp">${state.points - v}</span></button>`).join('');
    input.blur();
    closeScorePicker(false);
    picker = { ri, mi, side, returnFocus: input.dataset.key };
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.id = 'score-modal';
    el.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="score-modal-title" tabindex="-1">
        <div class="modal-head">
          <h3 id="score-modal-title">${esc(roundLabel(ri))} · ${esc(state.courts[m.court])}</h3>
          <button type="button" class="modal-close" data-pick-close aria-label="Close">×</button>
        </div>
        <p class="modal-pairs"><strong class="picked-team">${names(own)}</strong> <span class="vs">vs</span> ${names(opp)}</p>
        <p class="hint">Points for <strong class="picked-team">${names(own)}</strong> · the other pair gets the rest of ${state.points}.</p>
        <div class="score-grid">${buttons}</div>
        <div class="modal-actions">
          ${current !== null ? '<button type="button" class="btn danger" data-pick-clear>Clear score</button>' : ''}
          <button type="button" class="btn" data-pick-close>Cancel</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    document.body.classList.add('modal-open');
    // Focus the dialog itself (no button looks highlighted); Tab moves to the buttons.
    el.querySelector('.modal').focus();
  }

  function closeScorePicker(restoreFocus = true) {
    const el = document.getElementById('score-modal');
    if (el) el.remove();
    document.body.classList.remove('modal-open');
    if (restoreFocus && picker) {
      const input = app.querySelector(`[data-key="${picker.returnFocus}"]`);
      if (input && !input.disabled) input.focus({ preventScroll: true });
    }
    picker = null;
  }

  function pickScore(v) {
    const { ri, mi, side } = picker;
    closeScorePicker(false);
    // Stay on the round being scored; moving on is done with the "Next round" button.
    if (!ui.showAll && ui.selected === null) ui.selected = ri;
    setScore(ri, mi, side, v);
    render();
  }

  document.addEventListener('click', e => {
    const t = e.target;
    if (picker) {
      const pick = t.closest('[data-pick]');
      if (pick) pickScore(+pick.dataset.pick);
      else if (t.closest('[data-pick-clear]')) pickScore(null);
      else if (t.closest('[data-pick-close]') || t.id === 'score-modal') closeScorePicker();
      return;
    }
    if (ui.mode === 'play' && t.classList && t.classList.contains('score') && !t.disabled) openScorePicker(t);
  });

  document.addEventListener('keydown', e => {
    if (!picker) return;
    if (e.key === 'Escape') { e.preventDefault(); closeScorePicker(); return; }
    if (e.key === 'Tab') {
      // Keep the keyboard focus inside the dialog.
      const items = [...document.querySelectorAll('#score-modal button')];
      // From the dialog itself, Tab starts at the current score (or the first button).
      const current = document.querySelector('#score-modal .pick.active') || document.querySelector('#score-modal .pick');
      const i = document.activeElement.classList.contains('modal') && current
        ? items.indexOf(current) - (e.shiftKey ? -1 : 1)
        : items.indexOf(document.activeElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i === items.length - 1 ? 0 : i + 1);
      e.preventDefault();
      items[next].focus();
    }
  }, true);

  document.addEventListener('change', e => {
    if (ui.mode === 'play' && e.target.classList.contains('score')) scheduleRender();
    if (e.target.id === 'shuffle') ui.draft.shuffle = e.target.checked;
  });

  // ---- name fields: the old name is cleared as soon as the user starts writing.
  // Focusing selects the text (visual cue). The first typed character, paste or
  // Backspace/Delete replaces the whole name. Moving the cursor first (arrow keys,
  // Home/End or a second click) means "edit the existing name" and keeps it.
  const isNameField = t => t && t.matches && t.matches('input[data-player], input[data-court]');
  const freshNameFields = new WeakSet();
  document.addEventListener('focusin', e => {
    const t = e.target;
    if (!isNameField(t)) return;
    freshNameFields.add(t);
    t.select();
  });
  document.addEventListener('mousedown', e => {
    // A click inside an already focused field places the cursor -> edit mode.
    if (isNameField(e.target) && document.activeElement === e.target) freshNameFields.delete(e.target);
  });
  document.addEventListener('mouseup', e => {
    // Keep the selection made on focus (some browsers collapse it on mouseup).
    if (isNameField(e.target) && freshNameFields.has(e.target)) e.preventDefault();
  });
  document.addEventListener('beforeinput', e => {
    const t = e.target;
    if (!isNameField(t) || !freshNameFields.has(t)) return;
    freshNameFields.delete(t);
    if (t.value !== '') t.value = '';
    if (e.inputType.startsWith('delete')) {
      e.preventDefault(); // Backspace/Delete just clears the field
      t.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  document.addEventListener('keydown', e => {
    if (isNameField(e.target) && /^(Arrow|Home|End)/.test(e.key)) freshNameFields.delete(e.target);
  });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (t.classList && t.classList.contains('score')) {
      // Enter jumps to the next match's first score field.
      e.preventDefault();
      const all = [...app.querySelectorAll('.score[data-s="a"]:not(:disabled)')];
      const idx = all.findIndex(x => x.dataset.r === t.dataset.r && x.dataset.m === t.dataset.m);
      const next = all[idx + 1];
      if (next) next.focus();
      else {
        t.blur();
        // After the redraw, Enter on the last score moves focus to the main round button.
        setTimeout(() => { const b = app.querySelector('#round-actions .btn.primary:not(:disabled)'); if (b) b.focus(); }, 10);
      }
    } else if (ui.mode !== 'play' && t.classList && t.classList.contains('text-input')) {
      e.preventDefault();
      const btn = app.querySelector('.btn.primary');
      if (btn) btn.click();
    }
  });

  // ---- print / save as PDF: browsers suggest the page title as the PDF file name, so while
  // printing the title becomes e.g. "Friday Padel - Mexicano results 2026-11-23".
  // Characters that are not allowed in file names are replaced.
  let titleBeforePrint = null;
  function printTitle() {
    const now = new Date();
    const pad = v => String(v).padStart(2, '0');
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (!state || ui.mode !== 'play') return `Padel App ${date}`;
    const what = state.ended ? 'results' : 'standings';
    const title = `${state.name ? state.name + ' - ' : ''}${MODES[state.mode || DEFAULT_MODE]} ${what} ${date}`;
    return toFileName(title);
  }
  /**
   * Plain ASCII file name: Nordic and other accented letters lose their accents (ä → a, å → a,
   * ø → o, æ → ae), emojis and other non-ASCII characters are removed, and characters not
   * allowed in file names become " - ".
   */
  function toFileName(text) {
    const special = { 'ø': 'o', 'Ø': 'O', 'æ': 'ae', 'Æ': 'Ae', 'ß': 'ss', 'đ': 'd', 'Đ': 'D', 'ł': 'l', 'Ł': 'L', '–': '-', '—': '-' };
    return text
      .replace(/[øØæÆßđĐłŁ–—]/g, c => special[c])
      .normalize('NFD').replace(/[̀-ͯ]/g, '') // ä -> a + combining mark -> a
      .replace(/[^\x20-\x7e]/g, '')                     // emojis and anything else non-ASCII
      .replace(/\s*[\\/:*?"<>|]+\s*/g, ' - ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.-]+|[\s.-]+$/g, '') || 'Padel App';
  }
  window.addEventListener('beforeprint', () => {
    titleBeforePrint = document.title;
    document.title = printTitle();
  });
  window.addEventListener('afterprint', () => {
    if (titleBeforePrint !== null) document.title = titleBeforePrint;
    titleBeforePrint = null;
  });

  render();
})();
