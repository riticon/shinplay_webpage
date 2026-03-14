/* =============================================================
   SHINPLAY TOURNAMENT BUILDER — Logic
   Pure vanilla JS — no frameworks.
   ============================================================= */

// ---- STATE ----
const state = {
    teams: [],
    numPools: 0,
    pools: [],          // array of { name, letter, teams[] }
    fixtures: [],       // array of { poolIndex, matches[] }
    results: [],        // array of { poolIndex, standings[] }
    qualifiedTeams: [], // teams advancing to next stage
    currentStep: 1,
    // Knockout tracking
    knockoutRounds: [],   // array of rounds, each round = array of { teamA, teamB, winner }
    knockoutTeams: [],    // seeded bracket teams
    // New pool stage tracking
    newPoolStageData: null, // { pools, fixtures, results }
    currentStageNumber: 1,  // tracks which pool stage we're on
    // Tournament history for mindmap
    tournamentHistory: [],  // array of { stage, type, data }
    champion: null,
    // Auto-populate mode
    autoPopulate: false,
    // Tournament format: 'pool' or 'knockout'
    tournamentFormat: 'pool',
};

// ---- POOL COLORS ----
const POOL_COLORS = ['#6366f1', '#14b8a6', '#f59e0b', '#f43f5e', '#3b82f6', '#22c55e',
                      '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#e11d48', '#0ea5e9'];

// ---- POOL LETTERS ----
const poolLetter = i => String.fromCharCode(65 + i);

// ---- DOM REFS ----
const $ = id => document.getElementById(id);

const dom = {
    numTeams:           $('numTeams'),
    numPools:           $('numPools'),
    numPoolsGroup:      $('numPoolsGroup'),
    setupFormatOptions: $('setupFormatOptions'),
    btnGenerate:        $('btnGenerate'),
    btnAllocatePools:   $('btnAllocatePools'),
    btnStartKnockout:   $('btnStartKnockout'),
    btnGenerateFixtures:$('btnGenerateFixtures'),
    btnCalculateResults:$('btnCalculateResults'),
    btnNextStage:       $('btnNextStage'),
    btnExecuteStage:    $('btnExecuteStage'),
    btnReset:           $('btnReset'),
    teamsGrid:          $('teamsGrid'),
    poolsContainer:     $('poolsContainer'),
    fixturesContainer:  $('fixturesContainer'),
    resultsContainer:   $('resultsContainer'),
    stageOptions:       $('stageOptions'),
    poolStageConfig:    $('poolStageConfig'),
    numNewPools:        $('numNewPools'),
    bracketContainer:   $('bracketContainer'),
    newPoolsContainer:  $('newPoolsContainer'),
    stepIndicator:      $('stepIndicator'),
    // Qualification config
    numQualifying:      $('numQualifying'),
    qualPreview:        $('qualPreview'),
    qualConfig:         $('qualConfig'),
    stageFormatSection: $('stageFormatSection'),
    seedingPreview:     $('seedingPreview'),
};

// ================================================================
//  AUTO-POPULATE TOGGLE
// ================================================================

const autoToggleEl = document.getElementById('autoToggle');
autoToggleEl.addEventListener('click', () => {
    state.autoPopulate = !state.autoPopulate;
    autoToggleEl.classList.toggle('active', state.autoPopulate);
});

// ================================================================
//  AUTO-POPULATE HELPERS
// ================================================================

/**
 * Randomly auto-populate all pool fixture winners and update the DOM selects.
 */
function autoPopulateFixtureWinners() {
    state.fixtures.forEach((pg, pi) => {
        pg.matches.forEach((m, mi) => {
            // Pick a random winner
            m.winner = Math.random() < 0.5 ? m.teamA : m.teamB;
            // Update the DOM select
            const sel = document.querySelector(
                `.fixture-winner-select[data-pool="${pi}"][data-match="${mi}"]`
            );
            if (sel) {
                sel.value = m.winner;
                sel.classList.add('selected');
            }
        });
    });
}

/**
 * Auto-populate Stage 2 pool fixture winners randomly.
 */
function autoPopulateStage2Fixtures() {
    if (!state.newPoolStageData) return;
    state.newPoolStageData.fixtures.forEach((pg) => {
        pg.matches.forEach((m) => {
            m.winner = Math.random() < 0.5 ? m.teamA : m.teamB;
        });
    });
    renderNewPoolStage();
}

/**
 * Auto-advance through the knockout bracket, picking random winners
 * at each round with a staggered delay for visual impact.
 */
function autoPopulateKnockoutBracket() {
    // Collect all undecided matches across all rounds
    const pending = [];
    state.knockoutRounds.forEach((round, ri) => {
        round.forEach((match, mi) => {
            if (!match.winner && match.teamA && match.teamB
                && match.teamA !== 'BYE' && match.teamB !== 'BYE') {
                pending.push({ ri, mi });
            }
        });
    });

    let delay = 0;
    function pickNext() {
        // Find the next undecided match that has both teams ready
        for (let ri = 0; ri < state.knockoutRounds.length; ri++) {
            for (let mi = 0; mi < state.knockoutRounds[ri].length; mi++) {
                const m = state.knockoutRounds[ri][mi];
                if (!m.winner && m.teamA && m.teamB
                    && m.teamA !== 'BYE' && m.teamB !== 'BYE') {
                    const side = Math.random() < 0.5 ? 'A' : 'B';
                    selectKnockoutWinner(ri, mi, side);
                    return true;
                }
            }
        }
        return false;
    }

    function autoStep() {
        if (pickNext()) {
            setTimeout(autoStep, 350);
        }
    }

    setTimeout(autoStep, 500);
}

// ================================================================
//  STEP NAVIGATION
// ================================================================

/**
 * Show a specific step and update the step indicator.
 * @param {number} step — 1-based step number
 */
function goToStep(step) {
    state.currentStep = step;

    // Toggle section visibility
    document.querySelectorAll('.wizard-section').forEach(sec => {
        const s = parseInt(sec.dataset.step, 10);
        sec.classList.toggle('visible', s === step);
    });

    // Update step indicator dots
    document.querySelectorAll('.step-item').forEach(item => {
        const s = parseInt(item.dataset.step, 10);
        item.classList.remove('active', 'completed');
        if (s === step) item.classList.add('active');
        else if (s < step) item.classList.add('completed');
    });

    // Update connectors
    document.querySelectorAll('.step-connector').forEach((conn, idx) => {
        // connector at index i connects step (i+1) to step (i+2)
        if (idx + 1 < step) conn.style.background = 'var(--success)';
        else conn.style.background = 'var(--border)';
    });

    // Smooth scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Allow clicking step dots to navigate (only to completed or current step)
dom.stepIndicator.addEventListener('click', e => {
    const item = e.target.closest('.step-item');
    if (!item) return;
    const s = parseInt(item.dataset.step, 10);
    if (s <= state.currentStep) goToStep(s);
});

// ================================================================
//  STEP 1 — GENERATE TEAMS
// ================================================================

// Format selection in Step 1
dom.setupFormatOptions.addEventListener('click', e => {
    const card = e.target.closest('.stage-radio-card');
    if (!card) return;
    dom.setupFormatOptions.querySelectorAll('.stage-radio-card').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');
    card.querySelector('input').checked = true;
    const val = card.dataset.value;
    state.tournamentFormat = val;

    // Show/hide pool count input
    dom.numPoolsGroup.classList.toggle('hidden', val === 'knockout');
});

dom.btnGenerate.addEventListener('click', () => {
    const n = parseInt(dom.numTeams.value, 10);
    const format = state.tournamentFormat;

    // Validation
    if (isNaN(n) || n < 4 || n > 64) {
        shake(dom.numTeams);
        return;
    }

    if (format === 'pool') {
        const p = parseInt(dom.numPools.value, 10);
        if (isNaN(p) || p < 2 || p > 16 || p > n) {
            shake(dom.numPools);
            return;
        }
        state.numPools = p;
    }

    // Generate team names
    state.teams = Array.from({ length: n }, (_, i) => `Team ${i + 1}`);

    renderTeams();
    updateStep2Buttons();
    updateStepLabels();
    goToStep(2);
});

/**
 * Show the correct button on Step 2 depending on format.
 */
function updateStep2Buttons() {
    if (state.tournamentFormat === 'knockout') {
        dom.btnAllocatePools.classList.add('hidden');
        dom.btnStartKnockout.classList.remove('hidden');
    } else {
        dom.btnAllocatePools.classList.remove('hidden');
        dom.btnStartKnockout.classList.add('hidden');
    }
}

/**
 * Dynamically update step indicator labels based on the tournament format.
 */
function updateStepLabels() {
    const labels = document.querySelectorAll('.step-item .step-label');
    if (state.tournamentFormat === 'knockout') {
        // Steps: 1-Setup, 2-Teams, 3-Bracket, 7-Champion
        // We'll relabel steps 3-6 but only step 3 & 7 will be used
        if (labels[2]) labels[2].textContent = 'Bracket';
        if (labels[3]) labels[3].textContent = 'Fixtures';
        if (labels[4]) labels[4].textContent = 'Results';
        if (labels[5]) labels[5].textContent = 'Next Stage';
    } else {
        if (labels[2]) labels[2].textContent = 'Pools';
        if (labels[3]) labels[3].textContent = 'Fixtures';
        if (labels[4]) labels[4].textContent = 'Results';
        if (labels[5]) labels[5].textContent = 'Next Stage';
    }
}

// ================================================================
//  STEP 2 — RENDER TEAM CHIPS
// ================================================================

function renderTeams() {
    dom.teamsGrid.innerHTML = state.teams.map((name, i) => `
        <div class="team-chip" style="animation-delay:${i * 40}ms">
            <span class="team-chip-dot"></span>
            ${name}
        </div>
    `).join('');
}

// ================================================================
//  STEP 3 — ALLOCATE POOLS
// ================================================================

dom.btnAllocatePools.addEventListener('click', () => {
    allocatePools();
    renderPools();
    goToStep(3);
});

// ================================================================
//  DIRECT KNOCKOUT — from Step 2 when "Direct Knockout" is chosen
// ================================================================

dom.btnStartKnockout.addEventListener('click', () => {
    generateDirectKnockout();
});

/**
 * Generate a direct knockout bracket from all teams.
 * Shuffles teams randomly, pads to nearest power of 2 with BYEs,
 * then uses the existing bracket rendering in Step 6.
 */
function generateDirectKnockout() {
    // Shuffle teams randomly
    const shuffled = [...state.teams];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    // Pad to nearest power of 2
    let targetSize = 2;
    while (targetSize < shuffled.length) targetSize *= 2;
    while (shuffled.length < targetSize) {
        shuffled.push('BYE');
    }

    // Build bracket seed order
    const bracketOrder = getBracketSeedOrder(targetSize);
    const ordered = bracketOrder.map(seed => shuffled[seed - 1]);

    // Build first round
    state.knockoutRounds = [];
    const firstRound = [];
    for (let i = 0; i < ordered.length; i += 2) {
        const match = {
            teamA: ordered[i],
            teamB: ordered[i + 1],
            poolA: '',
            poolB: '',
            winner: null,
        };
        if (match.teamB === 'BYE') match.winner = match.teamA;
        if (match.teamA === 'BYE') match.winner = match.teamB;
        firstRound.push(match);
    }
    state.knockoutRounds.push(firstRound);

    // Pre-create subsequent rounds
    let numMatches = firstRound.length;
    while (numMatches > 1) {
        const nextRound = [];
        for (let i = 0; i < numMatches; i += 2) {
            nextRound.push({ teamA: null, teamB: null, poolA: '', poolB: '', winner: null });
        }
        state.knockoutRounds.push(nextRound);
        numMatches = nextRound.length;
    }

    // Propagate BYE winners
    propagateKnockoutWinners(0);

    // Go to Step 6 and render the bracket there
    dom.bracketContainer.classList.remove('hidden');
    dom.newPoolsContainer.classList.add('hidden');
    dom.qualConfig.classList.add('hidden');
    dom.stageFormatSection.classList.add('hidden');

    renderInteractiveBracket();
    goToStep(6);

    // Auto-populate if enabled
    if (state.autoPopulate) {
        autoPopulateKnockoutBracket();
    }
}

/**
 * Snake-style distribution: teams go 1→2→3→3→2→1→...
 * This ensures balanced pools.
 */
function allocatePools() {
    const p = state.numPools;
    state.pools = Array.from({ length: p }, (_, i) => ({
        name: `Pool ${poolLetter(i)}`,
        letter: poolLetter(i),
        teams: [],
    }));

    state.teams.forEach((team, idx) => {
        // snake index
        const cycle = Math.floor(idx / p);
        const pos = idx % p;
        const poolIdx = cycle % 2 === 0 ? pos : (p - 1 - pos);
        state.pools[poolIdx].teams.push(team);
    });
}

function renderPools() {
    dom.poolsContainer.innerHTML = state.pools.map((pool, pi) => {
        const colorClass = `pool-color-${pi % 6}`;
        const color = POOL_COLORS[pi % POOL_COLORS.length];
        return `
        <div class="pool-card ${colorClass}" style="animation-delay:${pi * 100}ms">
            <div class="pool-card-header">
                <span class="pool-letter" style="background:${color}">${pool.letter}</span>
                ${pool.name}
                <span style="margin-left:auto;font-size:0.8rem;color:var(--text-muted);font-weight:400">
                    ${pool.teams.length} teams
                </span>
            </div>
            <div class="pool-card-body">
                ${pool.teams.map((t, ti) => `
                    <div class="pool-team-item">
                        <span class="pool-team-num">${ti + 1}</span>
                        ${t}
                    </div>
                `).join('')}
            </div>
        </div>`;
    }).join('');
}

// ================================================================
//  STEP 4 — GENERATE FIXTURES
// ================================================================

dom.btnGenerateFixtures.addEventListener('click', () => {
    generateFixtures();
    renderFixtures();
    goToStep(4);

    // Auto-populate: fill all match winners randomly on this step
    if (state.autoPopulate) {
        setTimeout(() => autoPopulateFixtureWinners(), 300);
    }
});

/**
 * Generate round-robin fixtures for each pool.
 */
function generateFixtures() {
    state.fixtures = state.pools.map((pool, pi) => {
        const matches = [];
        const teams = pool.teams;
        for (let i = 0; i < teams.length; i++) {
            for (let j = i + 1; j < teams.length; j++) {
                matches.push({
                    teamA: teams[i],
                    teamB: teams[j],
                    winner: null,
                });
            }
        }
        return { poolIndex: pi, matches };
    });
}

function renderFixtures() {
    dom.fixturesContainer.innerHTML = state.fixtures.map((pg, pi) => {
        const pool = state.pools[pi];
        const color = POOL_COLORS[pi % POOL_COLORS.length];
        return `
        <div class="fixture-pool-group" style="animation-delay:${pi * 120}ms">
            <div class="fixture-pool-title">
                <span class="fixture-pool-badge" style="background:${color}">${pool.letter}</span>
                ${pool.name} Fixtures
            </div>
            <div class="fixture-list">
                ${pg.matches.map((m, mi) => `
                    <div class="fixture-match">
                        <span class="fixture-match-num">${mi + 1}</span>
                        <span class="fixture-team">${m.teamA}</span>
                        <span class="fixture-vs">vs</span>
                        <span class="fixture-team">${m.teamB}</span>
                        <select class="fixture-winner-select"
                                data-pool="${pi}" data-match="${mi}"
                                onchange="onWinnerSelect(this)">
                            <option value="">Winner</option>
                            <option value="${m.teamA}">${m.teamA}</option>
                            <option value="${m.teamB}">${m.teamB}</option>
                        </select>
                    </div>
                `).join('')}
            </div>
        </div>`;
    }).join('');
}

/**
 * Handle winner selection in fixture dropdown.
 */
function onWinnerSelect(selectEl) {
    const pi = parseInt(selectEl.dataset.pool, 10);
    const mi = parseInt(selectEl.dataset.match, 10);
    state.fixtures[pi].matches[mi].winner = selectEl.value || null;

    // Visual feedback
    selectEl.classList.toggle('selected', !!selectEl.value);
}

// ================================================================
//  STEP 5 — CALCULATE RESULTS
// ================================================================

dom.btnCalculateResults.addEventListener('click', () => {
    // Check if all winners are selected
    const allSelected = state.fixtures.every(pg =>
        pg.matches.every(m => m.winner !== null && m.winner !== '')
    );
    if (!allSelected) {
        alert('Please select a winner for every match before calculating results.');
        return;
    }

    calculateResults();
    renderResults();
    goToStep(5);
});

function calculateResults() {
    state.results = state.pools.map((pool, pi) => {
        const winsMap = {};
        pool.teams.forEach(t => winsMap[t] = 0);

        state.fixtures[pi].matches.forEach(m => {
            if (m.winner) winsMap[m.winner]++;
        });

        const standings = pool.teams.map(t => ({ team: t, wins: winsMap[t] }));
        standings.sort((a, b) => b.wins - a.wins);

        return { poolIndex: pi, standings };
    });

    // Qualification is now configured by the user in Step 6
    state.qualifiedTeams = [];
}

function renderResults() {
    dom.resultsContainer.innerHTML = state.results.map((res, pi) => {
        const pool = state.pools[res.poolIndex];
        const color = POOL_COLORS[res.poolIndex % POOL_COLORS.length];
        return `
        <div class="result-pool-group" style="animation-delay:${pi * 120}ms">
            <div class="result-pool-title">
                <span class="fixture-pool-badge" style="background:${color}">${pool.letter}</span>
                ${pool.name} Standings
            </div>
            <table class="results-table">
                <thead>
                    <tr>
                        <th style="width:40px">#</th>
                        <th>Team</th>
                        <th style="width:60px">Wins</th>
                    </tr>
                </thead>
                <tbody>
                    ${res.standings.map((s, si) => {
                        const rankClass = si === 0 ? 'rank-1' : si === 1 ? 'rank-2' : si === 2 ? 'rank-3' : 'rank-other';
                        const winnerRow = si === 0 ? 'winner-row' : '';
                        return `
                        <tr class="${winnerRow}">
                            <td><span class="rank-badge ${rankClass}">${si + 1}</span></td>
                            <td>${s.team}</td>
                            <td><span class="wins-count">${s.wins}</span></td>
                        </tr>`;
                    }).join('')}
                </tbody>
            </table>
        </div>`;
    }).join('');
}

// ================================================================
//  STEP 6 — QUALIFICATION + NEXT STAGE
// ================================================================

dom.btnNextStage.addEventListener('click', () => {
    // Save pool stage history
    state.tournamentHistory.push({
        stage: `Pool Stage ${state.currentStageNumber}`,
        type: 'pools',
        pools: JSON.parse(JSON.stringify(state.pools)),
        results: JSON.parse(JSON.stringify(state.results)),
    });

    // Reset qualification UI state
    dom.stageFormatSection.classList.add('hidden');
    dom.qualPreview.classList.add('hidden');
    dom.qualPreview.innerHTML = '';
    dom.seedingPreview.classList.add('hidden');
    dom.seedingPreview.innerHTML = '';
    dom.bracketContainer.classList.add('hidden');
    dom.newPoolsContainer.classList.add('hidden');
    dom.qualConfig.classList.remove('hidden');

    // Set max for numQualifying based on smallest pool
    const minPoolSize = Math.min(...state.pools.map(p => p.teams.length));
    dom.numQualifying.max = minPoolSize;
    dom.numQualifying.value = Math.min(2, minPoolSize);

    goToStep(6);

    // Auto-show qualification preview
    setTimeout(() => updateQualificationPreview(), 100);
});

/**
 * Build `qualifiedTeams` from user's "top N" selection and render the preview.
 */
function updateQualificationPreview() {
    const n = parseInt(dom.numQualifying.value, 10);
    const minPoolSize = Math.min(...state.pools.map(p => p.teams.length));

    if (isNaN(n) || n < 1 || n > minPoolSize) {
        shake(dom.numQualifying);
        return;
    }

    // Build qualified teams
    state.qualifiedTeams = [];
    state.results.forEach(res => {
        for (let i = 0; i < n && i < res.standings.length; i++) {
            const s = res.standings[i];
            const tags = ['Winner', 'Runner-up', '3rd', '4th', '5th', '6th', '7th', '8th'];
            state.qualifiedTeams.push({
                team: s.team,
                tag: tags[i] || `#${i + 1}`,
                rank: i + 1,
                poolIndex: res.poolIndex,
                wins: s.wins,
            });
        }
    });

    // Render preview
    const totalQual = state.qualifiedTeams.length;
    let html = `
        <div class="qual-preview-heading">
            Qualified Teams <span class="qual-count">${totalQual}</span>
        </div>
    `;

    state.results.forEach(res => {
        const pool = state.pools[res.poolIndex];
        const color = POOL_COLORS[res.poolIndex % POOL_COLORS.length];

        html += `<div class="qual-pool-group">`;
        html += `<div class="qual-pool-label">
                    <span class="qual-pool-dot" style="background:${color}"></span>
                    ${pool.name}
                 </div>`;
        html += `<div class="qual-teams-row">`;

        res.standings.forEach((s, si) => {
            const isQual = si < n;
            html += `
                <div class="qual-team-chip ${isQual ? 'qualified' : 'eliminated'}"
                     style="animation-delay:${si * 60}ms">
                    <span class="qual-team-rank">${si + 1}</span>
                    <span>${s.team}</span>
                </div>
            `;
        });

        html += `</div></div>`;
    });

    // Confirm button
    html += `
        <div class="qual-actions">
            <button class="btn btn-primary" onclick="confirmQualification()">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                    <polyline points="22 4 12 14.01 9 11.01"/>
                </svg>
                Confirm ${totalQual} Qualified Teams
            </button>
        </div>
    `;

    dom.qualPreview.innerHTML = html;
    dom.qualPreview.classList.remove('hidden');

    // Hide format section until confirmed
    dom.stageFormatSection.classList.add('hidden');
}

/**
 * Lock in qualification and show format + seeding options.
 */
function confirmQualification() {
    dom.stageFormatSection.classList.remove('hidden');

    // Update seeding preview based on current format selection
    updateSeedingPreview();

    // Scroll to format section
    dom.stageFormatSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Build cross-pool seeded bracket matchups preview.
 * Seeding pattern: interleave ranks across pools so same-pool teams
 * are separated as much as possible.
 * e.g. 2 pools, top 2:  PA#1, PB#1, PB#2, PA#2
 *   → Matches: PA#1 vs PA#2 (seed 1 vs 4), PB#1 vs PB#2? No—
 * Actually for cross-pool: PA#1 vs PB#2, PB#1 vs PA#2
 */
function buildCrossPoolSeeding() {
    const numPools = state.pools.length;
    const n = parseInt(dom.numQualifying.value, 10);

    // Group qualifiers by rank
    const byRank = {};
    state.qualifiedTeams.forEach(q => {
        if (!byRank[q.rank]) byRank[q.rank] = [];
        byRank[q.rank].push(q);
    });

    // Build seeded list: rank 1 from all pools in order, then rank 2 reversed, etc. (snake)
    const seeded = [];
    for (let rank = 1; rank <= n; rank++) {
        const group = byRank[rank] || [];
        if (rank % 2 === 1) {
            // Forward order
            group.forEach(q => seeded.push(q));
        } else {
            // Reverse order for snake seeding
            [...group].reverse().forEach(q => seeded.push(q));
        }
    }

    // Pad to nearest power of 2
    let targetSize = 2;
    while (targetSize < seeded.length) targetSize *= 2;
    while (seeded.length < targetSize) {
        seeded.push({ team: 'BYE', tag: '', rank: 0, poolIndex: -1, wins: 0 });
    }

    // Standard bracket pairing: 1v(N), 2v(N-1), etc.
    // But rearranged so that in a single-elimination bracket,
    // top seeds don't meet until later rounds.
    // We'll use proper bracket seeding order.
    const bracketOrder = getBracketSeedOrder(targetSize);
    const ordered = bracketOrder.map(seed => seeded[seed - 1]);

    return ordered;
}

/**
 * Generate standard tournament bracket seed order.
 * For size 4: [1, 4, 2, 3] → matches: 1v4, 2v3
 * For size 8: [1, 8, 4, 5, 2, 7, 3, 6] → matches: 1v8, 4v5, 2v7, 3v6
 */
function getBracketSeedOrder(size) {
    if (size === 1) return [1];
    if (size === 2) return [1, 2];

    const half = getBracketSeedOrder(size / 2);
    const result = [];
    for (let i = 0; i < half.length; i++) {
        result.push(half[i]);
        result.push(size + 1 - half[i]);
    }
    return result;
}

/**
 * Show/hide the seeding preview when knockout is selected.
 */
function updateSeedingPreview() {
    const stageType = document.querySelector('input[name="nextStage"]:checked').value;

    if (stageType !== 'knockout') {
        dom.seedingPreview.classList.add('hidden');
        return;
    }

    const seeded = buildCrossPoolSeeding();

    let html = `
        <div class="seeding-title">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
            </svg>
            Cross-Pool Seeded Matchups
        </div>
        <div class="seeding-matchups">
    `;

    for (let i = 0; i < seeded.length; i += 2) {
        const a = seeded[i];
        const b = seeded[i + 1];
        if (a.team === 'BYE' && b.team === 'BYE') continue;

        const poolA = a.poolIndex >= 0 ? state.pools[a.poolIndex] : null;
        const poolB = b.poolIndex >= 0 ? state.pools[b.poolIndex] : null;
        const colorA = a.poolIndex >= 0 ? POOL_COLORS[a.poolIndex % POOL_COLORS.length] : '#999';
        const colorB = b.poolIndex >= 0 ? POOL_COLORS[b.poolIndex % POOL_COLORS.length] : '#999';

        html += `
            <div class="seeding-match">
                <span class="seeding-match-num">${Math.floor(i / 2) + 1}</span>
                <span class="seeding-match-team">
                    ${a.team}
                    ${poolA ? `<span class="seeding-match-pool-tag" style="background:${colorA}20;color:${colorA}">${poolA.letter}#${a.rank}</span>` : ''}
                </span>
                <span class="seeding-match-vs">vs</span>
                <span class="seeding-match-team">
                    ${b.team}
                    ${poolB ? `<span class="seeding-match-pool-tag" style="background:${colorB}20;color:${colorB}">${poolB.letter}#${b.rank}</span>` : ''}
                </span>
            </div>
        `;
    }

    html += `</div>`;
    dom.seedingPreview.innerHTML = html;
    dom.seedingPreview.classList.remove('hidden');
}

// Listen for numQualifying changes
dom.numQualifying.addEventListener('input', () => {
    updateQualificationPreview();
});

// Radio card switching
dom.stageOptions.addEventListener('click', e => {
    const card = e.target.closest('.stage-radio-card');
    if (!card) return;
    document.querySelectorAll('.stage-radio-card').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');
    card.querySelector('input').checked = true;

    const val = card.dataset.value;
    dom.poolStageConfig.classList.toggle('hidden', val !== 'pool');
    updateSeedingPreview();
});

dom.btnExecuteStage.addEventListener('click', () => {
    const stageType = document.querySelector('input[name="nextStage"]:checked').value;

    if (stageType === 'knockout') {
        generateKnockout();
    } else {
        generateNewPoolStage();
    }
});

// ================================================================
//  KNOCKOUT BRACKET (interactive)
// ================================================================

function generateKnockout() {
    dom.bracketContainer.classList.remove('hidden');
    dom.newPoolsContainer.classList.add('hidden');

    // Use cross-pool seeded order
    const seeded = buildCrossPoolSeeding();

    state.knockoutTeams = seeded;

    // Build first round
    state.knockoutRounds = [];
    const firstRound = [];
    for (let i = 0; i < seeded.length; i += 2) {
        const match = {
            teamA: seeded[i].team,
            teamB: seeded[i + 1].team,
            poolA: seeded[i].poolIndex >= 0 ? state.pools[seeded[i].poolIndex].name : '',
            poolB: seeded[i + 1].poolIndex >= 0 ? state.pools[seeded[i + 1].poolIndex].name : '',
            winner: null,
        };
        // Auto resolve BYE matches
        if (match.teamB === 'BYE') match.winner = match.teamA;
        if (match.teamA === 'BYE') match.winner = match.teamB;
        firstRound.push(match);
    }
    state.knockoutRounds.push(firstRound);

    // Pre-create empty subsequent rounds
    let numMatches = firstRound.length;
    while (numMatches > 1) {
        const nextRound = [];
        for (let i = 0; i < numMatches; i += 2) {
            nextRound.push({ teamA: null, teamB: null, poolA: '', poolB: '', winner: null });
        }
        state.knockoutRounds.push(nextRound);
        numMatches = nextRound.length;
    }

    // Propagate BYE winners into round 2
    propagateKnockoutWinners(0);
    renderInteractiveBracket();

    // Auto-populate: auto-pick winners through bracket
    if (state.autoPopulate) {
        autoPopulateKnockoutBracket();
    }
}

/**
 * After a winner is set in round `ri`, propagate into the next round.
 */
function propagateKnockoutWinners(ri) {
    if (ri + 1 >= state.knockoutRounds.length) return;
    const round = state.knockoutRounds[ri];
    const nextRound = state.knockoutRounds[ri + 1];

    for (let mi = 0; mi < round.length; mi += 2) {
        const nextIdx = Math.floor(mi / 2);
        nextRound[nextIdx].teamA = round[mi].winner;
        if (mi + 1 < round.length) {
            nextRound[nextIdx].teamB = round[mi + 1].winner;
        }
        // If one side is still null, reset winner
        if (!nextRound[nextIdx].teamA || !nextRound[nextIdx].teamB) {
            nextRound[nextIdx].winner = null;
        }
        // Auto-resolve if one side is BYE
        if (nextRound[nextIdx].teamA === 'BYE' && nextRound[nextIdx].teamB) {
            nextRound[nextIdx].winner = nextRound[nextIdx].teamB;
        } else if (nextRound[nextIdx].teamB === 'BYE' && nextRound[nextIdx].teamA) {
            nextRound[nextIdx].winner = nextRound[nextIdx].teamA;
        }
    }

    // Recurse if there are auto-resolved winners
    if (nextRound.some(m => m.winner)) {
        propagateKnockoutWinners(ri + 1);
    }
}

function getKnockoutRoundName(roundIndex) {
    const totalRounds = state.knockoutRounds.length;
    const fromEnd = totalRounds - 1 - roundIndex;
    if (fromEnd === 0) return 'Final';
    if (fromEnd === 1) return 'Semi Finals';
    if (fromEnd === 2) return 'Quarter Finals';
    return `Round ${roundIndex + 1}`;
}

function renderInteractiveBracket() {
    const totalRounds = state.knockoutRounds.length;

    dom.bracketContainer.innerHTML = `
        <div class="bracket-title">
            <span class="bracket-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                </svg>
            </span>
            Knockout Bracket — Click a team to advance them
        </div>
        <div class="bracket-rounds">
            ${state.knockoutRounds.map((round, ri) => `
                <div class="bracket-round">
                    <div class="bracket-round-title">${getKnockoutRoundName(ri)}</div>
                    <div class="bracket-matches" style="gap:${Math.pow(2, ri) * 0.75}rem">
                        ${round.map((m, mi) => {
                            const isClickableA = m.teamA && m.teamA !== 'BYE' && m.teamB && m.teamB !== 'BYE' && !m.winner;
                            const isClickableB = isClickableA;
                            const isFinal = ri === totalRounds - 1;
                            return `
                            <div class="bracket-match ${m.winner ? 'decided' : ''} ${isFinal ? 'final-match' : ''}">
                                <div class="bracket-match-label">${getKnockoutRoundName(ri)} — Match ${mi + 1}</div>
                                <div class="bracket-match-teams">
                                    <div class="bracket-match-team ${m.winner === m.teamA ? 'winner-team' : ''} ${isClickableA ? 'clickable' : ''}"
                                         ${isClickableA ? `onclick="selectKnockoutWinner(${ri},${mi},'A')"` : ''}>
                                        <span class="team-seed">${m.teamA ? '●' : '—'}</span>
                                        <span>${m.teamA || 'TBD'}</span>
                                    </div>
                                    <div class="bracket-match-team ${m.winner === m.teamB ? 'winner-team' : ''} ${isClickableB ? 'clickable' : ''}"
                                         ${isClickableB ? `onclick="selectKnockoutWinner(${ri},${mi},'B')"` : ''}>
                                        <span class="team-seed">${m.teamB ? '●' : '—'}</span>
                                        <span>${m.teamB || 'TBD'}</span>
                                    </div>
                                </div>
                            </div>`;
                        }).join('')}
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

/**
 * Called when user clicks a team in the knockout bracket.
 */
function selectKnockoutWinner(roundIdx, matchIdx, side) {
    const match = state.knockoutRounds[roundIdx][matchIdx];
    match.winner = side === 'A' ? match.teamA : match.teamB;

    // Clear downstream results that depend on this match
    clearDownstream(roundIdx, matchIdx);

    // Propagate winner forward
    propagateKnockoutWinners(roundIdx);

    // Re-render
    renderInteractiveBracket();

    // Check if we have a tournament champion (final match decided)
    const finalRound = state.knockoutRounds[state.knockoutRounds.length - 1];
    if (finalRound[0].winner) {
        // Small delay so user sees the final bracket update
        setTimeout(() => {
            declareChampion(finalRound[0].winner, 'knockout');
        }, 600);
    }
}

/**
 * Clear all downstream matches that were affected by changing a result.
 */
function clearDownstream(roundIdx, matchIdx) {
    for (let ri = roundIdx + 1; ri < state.knockoutRounds.length; ri++) {
        const prevRound = state.knockoutRounds[ri - 1];
        const round = state.knockoutRounds[ri];
        for (let mi = 0; mi < round.length; mi++) {
            const match = round[mi];
            const srcA = prevRound[mi * 2];
            const srcB = prevRound[mi * 2 + 1];
            match.teamA = srcA ? srcA.winner : null;
            match.teamB = srcB ? srcB.winner : null;
            match.winner = null;
            // Auto-resolve BYE
            if (match.teamA === 'BYE' && match.teamB) match.winner = match.teamB;
            if (match.teamB === 'BYE' && match.teamA) match.winner = match.teamA;
        }
    }
}

// ================================================================
//  NEW POOL STAGE (with interactive fixtures + winner)
// ================================================================

function generateNewPoolStage() {
    dom.newPoolsContainer.classList.remove('hidden');
    dom.bracketContainer.classList.add('hidden');

    const numNew = parseInt(dom.numNewPools.value, 10) || 2;
    const qualTeams = state.qualifiedTeams.map(q => q.team);

    if (qualTeams.length < numNew) {
        alert(`Not enough qualified teams (${qualTeams.length}) for ${numNew} pools.`);
        return;
    }

    // Advance stage number
    state.currentStageNumber++;

    // Distribute via snake
    const newPools = Array.from({ length: numNew }, (_, i) => ({
        name: `Stage ${state.currentStageNumber} Pool ${poolLetter(i)}`,
        letter: poolLetter(i),
        teams: [],
    }));

    qualTeams.forEach((team, idx) => {
        const cycle = Math.floor(idx / numNew);
        const pos = idx % numNew;
        const poolIdx = cycle % 2 === 0 ? pos : (numNew - 1 - pos);
        newPools[poolIdx].teams.push(team);
    });

    // Generate fixtures for new pools
    const newFixtures = newPools.map((pool, pi) => {
        const matches = [];
        const teams = pool.teams;
        for (let i = 0; i < teams.length; i++) {
            for (let j = i + 1; j < teams.length; j++) {
                matches.push({ teamA: teams[i], teamB: teams[j], winner: null });
            }
        }
        return { poolIndex: pi, matches };
    });

    state.newPoolStageData = { pools: newPools, fixtures: newFixtures, results: null };

    renderNewPoolStage();

    // Auto-populate: fill stage 2 match winners randomly (user still controls stage flow)
    if (state.autoPopulate) {
        setTimeout(() => autoPopulateStage2Fixtures(), 300);
    }
}

function renderNewPoolStage() {
    const { pools, fixtures, results } = state.newPoolStageData;

    const stageNum = state.currentStageNumber;
    const colorOffset = stageNum * 3;

    let html = `
        <div class="new-pools-title">Pool Stage ${stageNum} — ${pools.length} Pools</div>
        <div class="new-pools-grid" style="margin-bottom:2rem">
            ${pools.map((pool, pi) => {
                const color = POOL_COLORS[(pi + colorOffset) % POOL_COLORS.length];
                return `
                <div class="pool-card pool-color-${(pi + stageNum * 2) % 6}" style="animation-delay:${pi * 100}ms">
                    <div class="pool-card-header">
                        <span class="pool-letter" style="background:${color}">${pool.letter}</span>
                        ${pool.name}
                        <span style="margin-left:auto;font-size:0.8rem;color:var(--text-muted);font-weight:400">
                            ${pool.teams.length} teams
                        </span>
                    </div>
                    <div class="pool-card-body">
                        ${pool.teams.map((t, ti) => `
                            <div class="pool-team-item">
                                <span class="pool-team-num">${ti + 1}</span>
                                ${t}
                            </div>
                        `).join('')}
                    </div>
                </div>`;
            }).join('')}
        </div>

        <div class="new-pools-title">Stage ${stageNum} Fixtures</div>
        <div class="fixtures-container" style="margin-bottom:1.5rem">
            ${fixtures.map((pg, pi) => {
                const pool = pools[pi];
                const color = POOL_COLORS[(pi + colorOffset) % POOL_COLORS.length];
                return `
                <div class="fixture-pool-group">
                    <div class="fixture-pool-title">
                        <span class="fixture-pool-badge" style="background:${color}">${pool.letter}</span>
                        ${pool.name} Fixtures
                    </div>
                    <div class="fixture-list">
                        ${pg.matches.map((m, mi) => `
                            <div class="fixture-match">
                                <span class="fixture-match-num">${mi + 1}</span>
                                <span class="fixture-team">${m.teamA}</span>
                                <span class="fixture-vs">vs</span>
                                <span class="fixture-team">${m.teamB}</span>
                                <select class="fixture-winner-select ${m.winner ? 'selected' : ''}"
                                        data-stage2-pool="${pi}" data-stage2-match="${mi}"
                                        onchange="onStage2WinnerSelect(this)">
                                    <option value="">Winner</option>
                                    <option value="${m.teamA}" ${m.winner === m.teamA ? 'selected' : ''}>${m.teamA}</option>
                                    <option value="${m.teamB}" ${m.winner === m.teamB ? 'selected' : ''}>${m.teamB}</option>
                                </select>
                            </div>
                        `).join('')}
                    </div>
                </div>`;
            }).join('')}
        </div>
    `;

    // Show results if calculated
    if (results) {
        html += `
            <div class="new-pools-title">Stage ${stageNum} Results</div>
            <div class="results-container" style="margin-bottom:1.5rem">
                ${results.map((res, pi) => {
                    const pool = pools[pi];
                    const color = POOL_COLORS[(pi + colorOffset) % POOL_COLORS.length];
                    return `
                    <div class="result-pool-group">
                        <div class="result-pool-title">
                            <span class="fixture-pool-badge" style="background:${color}">${pool.letter}</span>
                            ${pool.name} Standings
                        </div>
                        <table class="results-table">
                            <thead><tr><th style="width:40px">#</th><th>Team</th><th style="width:60px">Wins</th></tr></thead>
                            <tbody>
                                ${res.standings.map((s, si) => {
                                    const rankClass = si === 0 ? 'rank-1' : si === 1 ? 'rank-2' : si === 2 ? 'rank-3' : 'rank-other';
                                    return `<tr class="${si === 0 ? 'winner-row' : ''}">
                                        <td><span class="rank-badge ${rankClass}">${si + 1}</span></td>
                                        <td>${s.team}</td>
                                        <td><span class="wins-count">${s.wins}</span></td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>`;
                }).join('')}
            </div>
        `;

        // Show both "Proceed to Next Stage" and "Declare Champion" buttons
        html += `
            <div class="form-actions" style="border-top:1px solid var(--border-light);padding-top:1.5rem;display:flex;gap:1rem;flex-wrap:wrap">
                <button class="btn btn-secondary" onclick="proceedFromNewPoolStage()">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
                    Proceed to Next Stage
                </button>
                <button class="btn btn-primary" onclick="declareNewPoolChampion()">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5C7 4 6 9 6 9z"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5C17 4 18 9 18 9z"/>
                        <path d="M4 22h16"/><path d="M10 22V2h4v20"/>
                    </svg>
                    Declare Champion
                </button>
            </div>
        `;
    } else {
        html += `
            <div class="form-actions" style="border-top:1px solid var(--border-light);padding-top:1.5rem">
                <button class="btn btn-primary" onclick="calculateStage2Results()">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
                    </svg>
                    Calculate Results
                </button>
            </div>
        `;
    }

    dom.newPoolsContainer.innerHTML = html;
}

function onStage2WinnerSelect(selectEl) {
    const pi = parseInt(selectEl.dataset.stage2Pool, 10);
    const mi = parseInt(selectEl.dataset.stage2Match, 10);
    state.newPoolStageData.fixtures[pi].matches[mi].winner = selectEl.value || null;
    selectEl.classList.toggle('selected', !!selectEl.value);
}

function calculateStage2Results() {
    const { pools, fixtures } = state.newPoolStageData;
    const allSelected = fixtures.every(pg => pg.matches.every(m => m.winner));
    if (!allSelected) {
        alert('Please select a winner for every Stage 2 match first.');
        return;
    }

    const results = pools.map((pool, pi) => {
        const winsMap = {};
        pool.teams.forEach(t => winsMap[t] = 0);
        fixtures[pi].matches.forEach(m => { if (m.winner) winsMap[m.winner]++; });
        const standings = pool.teams.map(t => ({ team: t, wins: winsMap[t] }));
        standings.sort((a, b) => b.wins - a.wins);
        return { poolIndex: pi, standings };
    });

    state.newPoolStageData.results = results;
    renderNewPoolStage();
}

function declareNewPoolChampion() {
    // Find the best team across all stage 2 pools
    let best = null;
    state.newPoolStageData.results.forEach(res => {
        const top = res.standings[0];
        if (!best || top.wins > best.wins) best = top;
    });

    // Save new pool stage history
    state.tournamentHistory.push({
        stage: `Pool Stage ${state.currentStageNumber}`,
        type: 'pools',
        pools: JSON.parse(JSON.stringify(state.newPoolStageData.pools)),
        results: JSON.parse(JSON.stringify(state.newPoolStageData.results)),
    });

    declareChampion(best.team, 'pool');
}

/**
 * After a new pool stage's results are calculated, this lets the user
 * loop back through the qualification → format selection flow for another stage.
 * It "promotes" the current newPoolStageData to become the active state.pools/results
 * so all existing qualification and seeding code works without modification.
 */
function proceedFromNewPoolStage() {
    // Save current pool stage to tournament history
    state.tournamentHistory.push({
        stage: `Pool Stage ${state.currentStageNumber}`,
        type: 'pools',
        pools: JSON.parse(JSON.stringify(state.newPoolStageData.pools)),
        results: JSON.parse(JSON.stringify(state.newPoolStageData.results)),
    });

    // Promote new pool stage data to the active state
    state.pools = state.newPoolStageData.pools;
    state.results = state.newPoolStageData.results;
    state.newPoolStageData = null;
    state.qualifiedTeams = [];

    // Reset qualification & format UI
    dom.stageFormatSection.classList.add('hidden');
    dom.qualPreview.classList.add('hidden');
    dom.qualPreview.innerHTML = '';
    dom.seedingPreview.classList.add('hidden');
    dom.seedingPreview.innerHTML = '';
    dom.bracketContainer.classList.add('hidden');
    dom.bracketContainer.innerHTML = '';
    dom.newPoolsContainer.classList.add('hidden');
    dom.newPoolsContainer.innerHTML = '';

    // Reset pool stage config visibility
    dom.poolStageConfig.classList.add('hidden');

    // Reset radio to knockout default
    document.querySelector('.stage-radio-card[data-value="knockout"]').classList.add('selected');
    document.querySelector('.stage-radio-card[data-value="pool"]').classList.remove('selected');
    document.querySelector('input[name="nextStage"][value="knockout"]').checked = true;

    // Set max for numQualifying based on smallest pool
    const minPoolSize = Math.min(...state.pools.map(p => p.teams.length));
    dom.numQualifying.max = minPoolSize;
    dom.numQualifying.value = Math.min(2, minPoolSize);

    // Show qualification preview
    setTimeout(() => {
        updateQualificationPreview();
        // Scroll to qualification config
        dom.qualConfig.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
}

// ================================================================
//  CHAMPION + MINDMAP
// ================================================================

function declareChampion(teamName, finaleType) {
    state.champion = teamName;

    // Save knockout history if applicable
    if (finaleType === 'knockout') {
        state.tournamentHistory.push({
            stage: state.tournamentFormat === 'knockout' ? 'Direct Knockout' : 'Knockout Stage',
            type: 'knockout',
            rounds: JSON.parse(JSON.stringify(state.knockoutRounds)),
        });
    }

    // Set champion name
    document.getElementById('championTeamName').textContent = teamName;

    goToStep(7);

    // Start confetti
    setTimeout(() => {
        startConfetti();
        renderMindmap();
    }, 300);
}

// ---- CONFETTI ----

function startConfetti() {
    const canvas = document.getElementById('confettiCanvas');
    const ctx = canvas.getContext('2d');
    let W, H;

    function resize() {
        W = canvas.width = canvas.offsetWidth;
        H = canvas.height = canvas.offsetHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    const COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#f43f5e', '#3b82f6', '#14b8a6',
                    '#a78bfa', '#ec4899', '#fbbf24', '#34d399'];
    const NUM = 150;
    const particles = [];

    for (let i = 0; i < NUM; i++) {
        particles.push({
            x: Math.random() * W,
            y: Math.random() * H - H,
            w: Math.random() * 10 + 5,
            h: Math.random() * 6 + 3,
            color: COLORS[Math.floor(Math.random() * COLORS.length)],
            vx: (Math.random() - 0.5) * 3,
            vy: Math.random() * 3 + 2,
            rot: Math.random() * 360,
            rotSpeed: (Math.random() - 0.5) * 10,
            opacity: 1,
        });
    }

    let frame = 0;
    const maxFrames = 300;

    function draw() {
        ctx.clearRect(0, 0, W, H);
        frame++;

        particles.forEach(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.rot += p.rotSpeed;
            p.vy += 0.03; // gravity
            if (frame > maxFrames * 0.7) {
                p.opacity -= 0.01;
                if (p.opacity < 0) p.opacity = 0;
            }

            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate((p.rot * Math.PI) / 180);
            ctx.globalAlpha = p.opacity;
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
        });

        if (frame < maxFrames) {
            requestAnimationFrame(draw);
        }
    }

    draw();
}

// ---- TOURNAMENT MINDMAP ----

function renderMindmap() {
    const container = document.getElementById('mindmapContainer');
    let html = '';

    // Root node
    html += `<div class="mm-tree">`;
    html += `<div class="mm-root-node">
                <div class="mm-node-badge mm-champion-badge">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20" stroke-linecap="round" stroke-linejoin="round">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                    </svg>
                </div>
                <span class="mm-node-text">Tournament</span>
                <span class="mm-node-sub">${state.teams.length} Teams</span>
             </div>`;

    html += `<div class="mm-branches">`;

    // Each history entry becomes a branch
    state.tournamentHistory.forEach((entry, ei) => {
        html += `<div class="mm-branch" style="animation-delay:${ei * 200}ms">`;
        html += `<div class="mm-branch-line"></div>`;
        html += `<div class="mm-stage-node mm-stage-color-${ei % 4}">
                    <span class="mm-node-text">${entry.stage}</span>
                 </div>`;

        if (entry.type === 'pools') {
            html += `<div class="mm-sub-branches">`;
            entry.pools.forEach((pool, pi) => {
                const result = entry.results ? entry.results.find(r => r.poolIndex === pi) : null;
                const winner = result ? result.standings[0] : null;
                const color = POOL_COLORS[pi % POOL_COLORS.length];

                html += `<div class="mm-sub-branch" style="animation-delay:${(ei * 200) + (pi * 100)}ms">`;
                html += `<div class="mm-branch-line"></div>`;
                html += `<div class="mm-pool-node" style="border-left:3px solid ${color}">
                            <span class="mm-pool-letter" style="background:${color}">${pool.letter}</span>
                            <div class="mm-pool-info">
                                <span class="mm-node-text">${pool.name}</span>
                                <span class="mm-node-sub">${pool.teams.length} teams</span>
                            </div>
                         </div>`;

                // Show teams as leaf nodes
                html += `<div class="mm-leaves">`;
                pool.teams.forEach((team, ti) => {
                    const isWinner = winner && winner.team === team;
                    const wins = result ? result.standings.find(s => s.team === team)?.wins || 0 : 0;
                    html += `<div class="mm-leaf ${isWinner ? 'mm-leaf-winner' : ''}" style="animation-delay:${(ei * 200) + (pi * 100) + (ti * 50)}ms">
                                <div class="mm-leaf-dot" style="background:${isWinner ? '#22c55e' : color}"></div>
                                <span>${team}</span>
                                ${result ? `<span class="mm-leaf-stat">${wins}W</span>` : ''}
                                ${isWinner ? '<span class="mm-leaf-tag">Winner</span>' : ''}
                             </div>`;
                });
                html += `</div>`;

                html += `</div>`; // mm-sub-branch
            });
            html += `</div>`; // mm-sub-branches
        }

        if (entry.type === 'knockout') {
            html += `<div class="mm-sub-branches">`;
            entry.rounds.forEach((round, ri) => {
                const roundName = getKnockoutRoundNameFromRounds(entry.rounds, ri);
                html += `<div class="mm-sub-branch" style="animation-delay:${(ei * 200) + (ri * 150)}ms">`;
                html += `<div class="mm-branch-line"></div>`;
                html += `<div class="mm-round-node">
                            <span class="mm-node-text">${roundName}</span>
                            <span class="mm-node-sub">${round.length} match${round.length > 1 ? 'es' : ''}</span>
                         </div>`;

                html += `<div class="mm-leaves">`;
                round.forEach((match, mi) => {
                    if (match.teamA === 'BYE' || match.teamB === 'BYE') return;
                    html += `<div class="mm-leaf mm-leaf-match" style="animation-delay:${(ei * 200) + (ri * 150) + (mi * 60)}ms">
                                <span class="mm-match-team ${match.winner === match.teamA ? 'mm-match-winner' : ''}">${match.teamA || 'TBD'}</span>
                                <span class="mm-match-vs">vs</span>
                                <span class="mm-match-team ${match.winner === match.teamB ? 'mm-match-winner' : ''}">${match.teamB || 'TBD'}</span>
                             </div>`;
                });
                html += `</div>`;

                html += `</div>`; // mm-sub-branch
            });
            html += `</div>`; // mm-sub-branches
        }

        html += `</div>`; // mm-branch
    });

    // Champion leaf
    html += `<div class="mm-branch mm-champion-branch" style="animation-delay:${state.tournamentHistory.length * 200}ms">
                <div class="mm-branch-line"></div>
                <div class="mm-champion-node">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5C7 4 6 9 6 9z"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5C17 4 18 9 18 9z"/>
                        <path d="M4 22h16"/><path d="M10 22V2h4v20"/>
                    </svg>
                    <span class="mm-champion-text">${state.champion}</span>
                    <span class="mm-champion-label">CHAMPION</span>
                </div>
             </div>`;

    html += `</div>`; // mm-branches
    html += `</div>`; // mm-tree

    container.innerHTML = html;
}

function getKnockoutRoundNameFromRounds(rounds, ri) {
    const fromEnd = rounds.length - 1 - ri;
    if (fromEnd === 0) return 'Final';
    if (fromEnd === 1) return 'Semi Finals';
    if (fromEnd === 2) return 'Quarter Finals';
    return `Round ${ri + 1}`;
}

// ================================================================
//  RESET
// ================================================================

dom.btnReset.addEventListener('click', () => {
    if (!confirm('Reset the entire tournament? All data will be lost.')) return;

    state.teams = [];
    state.numPools = 0;
    state.pools = [];
    state.fixtures = [];
    state.results = [];
    state.qualifiedTeams = [];
    state.knockoutRounds = [];
    state.knockoutTeams = [];
    state.newPoolStageData = null;
    state.currentStageNumber = 1;
    state.tournamentHistory = [];
    state.champion = null;
    state.tournamentFormat = 'pool';

    dom.teamsGrid.innerHTML = '';
    dom.poolsContainer.innerHTML = '';
    dom.fixturesContainer.innerHTML = '';
    dom.resultsContainer.innerHTML = '';
    dom.bracketContainer.innerHTML = '';
    dom.bracketContainer.classList.add('hidden');
    dom.newPoolsContainer.innerHTML = '';
    dom.newPoolsContainer.classList.add('hidden');
    dom.poolStageConfig.classList.add('hidden');
    dom.qualPreview.innerHTML = '';
    dom.qualPreview.classList.add('hidden');
    dom.qualConfig.classList.remove('hidden');
    dom.seedingPreview.innerHTML = '';
    dom.seedingPreview.classList.add('hidden');
    dom.stageFormatSection.classList.add('hidden');

    // Clear mindmap & confetti
    const mmContainer = document.getElementById('mindmapContainer');
    if (mmContainer) mmContainer.innerHTML = '';
    const confettiCanvas = document.getElementById('confettiCanvas');
    if (confettiCanvas) {
        const ctx = confettiCanvas.getContext('2d');
        ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }

    // Reset inputs
    dom.numTeams.value = 12;
    dom.numPools.value = 3;
    dom.numQualifying.value = 2;
    dom.numPoolsGroup.classList.remove('hidden');

    // Reset auto-populate toggle
    state.autoPopulate = false;
    autoToggleEl.classList.remove('active');

    // Reset step 2 buttons
    dom.btnAllocatePools.classList.remove('hidden');
    dom.btnStartKnockout.classList.add('hidden');

    // Reset setup format radio
    const setupCards = dom.setupFormatOptions.querySelectorAll('.stage-radio-card');
    setupCards.forEach(c => c.classList.remove('selected'));
    dom.setupFormatOptions.querySelector('[data-value="pool"]').classList.add('selected');
    document.querySelector('input[name="setupFormat"][value="pool"]').checked = true;

    // Reset next stage radio
    document.querySelector('.stage-radio-card[data-value="knockout"]').classList.add('selected');
    document.querySelector('.stage-radio-card[data-value="pool"]').classList.remove('selected');
    document.querySelector('input[name="nextStage"][value="knockout"]').checked = true;

    // Reset step labels
    const labels = document.querySelectorAll('.step-item .step-label');
    if (labels[2]) labels[2].textContent = 'Pools';
    if (labels[3]) labels[3].textContent = 'Fixtures';
    if (labels[4]) labels[4].textContent = 'Results';
    if (labels[5]) labels[5].textContent = 'Next Stage';

    goToStep(1);
});

// ================================================================
//  UTILITIES
// ================================================================

function shake(el) {
    el.style.animation = 'none';
    el.offsetHeight;
    el.style.animation = 'shakeInput 0.4s ease';
    el.addEventListener('animationend', () => el.style.animation = '', { once: true });
}

const shakeStyle = document.createElement('style');
shakeStyle.textContent = `
    @keyframes shakeInput {
        0%, 100% { transform: translateX(0); }
        20% { transform: translateX(-6px); }
        40% { transform: translateX(6px); }
        60% { transform: translateX(-4px); }
        80% { transform: translateX(4px); }
    }
`;
document.head.appendChild(shakeStyle);

// ================================================================
//  INITIALIZATION
// ================================================================
goToStep(1);
