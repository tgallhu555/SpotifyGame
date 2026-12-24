// State Variables
let gameDeck = [];
let currentIndex = 0;
let currentScore = 0;
let highScore = 0;
let gameHistory = [];

let selectedMode = 'global';
let selectedMetric = 'duration';

let cardA = null;
let cardB = null;

// DOM Elements
const startScreen = document.getElementById('start-screen');
const gameScreen = document.getElementById('game-screen');
const gameOverScreen = document.getElementById('game-over-screen');

const currentScoreDisplay = document.getElementById('current-score');
const highScoreDisplay = document.getElementById('high-score');
const finalScoreDisplay = document.getElementById('final-score');
const metricPromptName = document.getElementById('metric-prompt-name');
const questionBanner = document.getElementById('question-banner');
const highScoreAnnouncement = document.getElementById('high-score-announcement');

// Card A Elements
const titleA = document.getElementById('title-a');
const artistA = document.getElementById('artist-a');
const artA = document.getElementById('art-a');
const valueA = document.getElementById('value-a');
const metricLabelA = document.getElementById('metric-label-a');

// Card B Elements
const titleB = document.getElementById('title-b');
const artistB = document.getElementById('artist-b');
const artB = document.getElementById('art-b');
const valueB = document.getElementById('value-b');
const metricLabelB = document.getElementById('metric-label-b');
const metricRevealB = document.getElementById('metric-reveal-b');
const guessButtons = document.getElementById('guess-buttons');
const previewBtn = document.getElementById('preview-btn');

// Control Buttons
const startBtn = document.getElementById('start-game-btn');
const restartBtn = document.getElementById('restart-btn');
const btnHigher = document.getElementById('btn-higher');
const btnLower = document.getElementById('btn-lower');
const personalModeBtn = document.getElementById('btn-mode-personal');
const loginPrompt = document.getElementById('login-prompt');
const loginSuccess = document.getElementById('login-success');
const authStatus = document.getElementById('auth-status');
const authText = document.getElementById('auth-text');

// Audio Element
const audioPlayer = document.getElementById('audio-player');

// Metric formatting map
const metricFormatters = {
    duration: (val) => {
        const seconds = Math.floor((val / 1000) % 60);
        const minutes = Math.floor((val / (1000 * 60)) % 60);
        return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
    },
    year: (val) => `${val}`,
    album_tracks: (val) => `${val} track${val !== 1 ? 's' : ''}`
};

const metricLabels = {
    duration: 'Song Length',
    year: 'Release Year',
    album_tracks: 'Album Tracks'
};

const metricQuestions = {
    duration: 'Which song is <span class="spotify-green">LONGER</span>?',
    year: 'Which song is <span class="spotify-green">MORE RECENT (Newer)</span>?',
    album_tracks: 'Which song belongs to an album with <span class="spotify-green">MORE TRACKS</span>?'
};

// 1. INITIALIZE & AUTH STATUS CHECK
async function init() {
    setupEventListeners();
    await checkAuthStatus();
    loadHighScore();
}

async function checkAuthStatus() {
    try {
        const res = await fetch('/api/status');
        if (res.ok) {
            const data = await res.json();
            if (data.logged_in) {
                // User is authenticated
                personalModeBtn.classList.remove('disabled');
                loginPrompt.classList.add('hidden');
                loginSuccess.classList.remove('hidden');
                authStatus.classList.remove('hidden');
                authStatus.classList.add('connected');
                authText.textContent = 'Connected';
            } else {
                // User is not authenticated
                personalModeBtn.classList.add('disabled');
                loginPrompt.classList.remove('hidden');
                loginSuccess.classList.add('hidden');
                authStatus.classList.remove('hidden');
                authStatus.classList.remove('connected');
                authText.textContent = 'Not Connected';
            }
        }
    } catch (e) {
        console.error("Could not fetch login status", e);
    }
}

// 2. SETUP EVENT LISTENERS
function setupEventListeners() {
    // Mode Card Selection
    document.querySelectorAll('.mode-card').forEach(card => {
        card.addEventListener('click', () => {
            if (card.classList.contains('disabled')) return;
            document.querySelectorAll('.mode-card').forEach(c => c.classList.remove('active'));
            card.classList.add('active');
            selectedMode = card.getAttribute('data-mode');
            loadHighScore();
        });
    });

    // Metric Button Selection
    document.querySelectorAll('.metric-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.metric-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedMetric = btn.getAttribute('data-metric');
            loadHighScore();
        });
    });

    // Start & Restart Games
    startBtn.addEventListener('click', startGame);
    restartBtn.addEventListener('click', resetToHome);

    // Gameplay guess controls
    btnHigher.addEventListener('click', () => handleGuess(true));
    btnLower.addEventListener('click', () => handleGuess(false));

    // Audio preview trigger
    previewBtn.addEventListener('click', toggleAudio);
    audioPlayer.addEventListener('ended', () => {
        previewBtn.classList.remove('playing');
        previewBtn.querySelector('.play-icon').textContent = '▶';
    });
}

// 3. GAMEPLAY LOGIC
async function startGame() {
    startBtn.disabled = true;
    startBtn.textContent = 'Loading Tracks...';

    try {
        const res = await fetch(`/api/game-data?mode=${selectedMode}`);
        if (!res.ok) throw new Error("Failed to fetch game deck");
        
        gameDeck = await res.json();
        
        if (gameDeck.length < 2) {
            alert("Not enough tracks with audio features available. Try a different mode!");
            resetToHome();
            return;
        }

        // Shuffle the tracks
        shuffleDeck(gameDeck);

        // Reset game stats
        currentScore = 0;
        currentIndex = 0;
        gameHistory = [];
        currentScoreDisplay.textContent = '0';
        highScoreAnnouncement.classList.add('hidden');

        // Transition Screen
        startScreen.classList.add('hidden');
        gameScreen.classList.remove('hidden');

        // Render Prompts
        questionBanner.innerHTML = metricQuestions[selectedMetric];

        // Draw initial duel cards
        drawRound();

    } catch (e) {
        alert("Error loading Spotify data. Please verify your internet connection or check if your Spotify token needs a fresh login.");
        console.error(e);
        resetToHome();
    } finally {
        startBtn.disabled = false;
        startBtn.textContent = 'Start Playing';
    }
}

function shuffleDeck(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
}

function drawRound() {
    // Stop any active audio preview
    stopAudio();

    // Assign cards
    cardA = gameDeck[currentIndex];
    cardB = gameDeck[currentIndex + 1];

    // Card A Update
    titleA.textContent = cardA.name;
    artistA.textContent = cardA.artist;
    artA.src = cardA.image;
    metricLabelA.textContent = metricLabels[selectedMetric];
    valueA.textContent = metricFormatters[selectedMetric](cardA.features[selectedMetric]);

    // Card B Update
    titleB.textContent = cardB.name;
    artistB.textContent = cardB.artist;
    artB.src = cardB.image;
    metricLabelB.textContent = metricLabels[selectedMetric];
    valueB.textContent = metricFormatters[selectedMetric](cardB.features[selectedMetric]);

    // Hide Challenger Reveal and Show Action Buttons
    metricRevealB.classList.add('hidden');
    guessButtons.classList.remove('hidden');

    // Handle Audio Preview button visibility
    if (cardB.preview_url) {
        previewBtn.classList.remove('hidden');
        previewBtn.classList.remove('playing');
        previewBtn.querySelector('.play-icon').textContent = '▶';
        audioPlayer.src = cardB.preview_url;
    } else {
        previewBtn.classList.add('hidden');
        audioPlayer.removeAttribute('src');
    }

    // Re-enable guess controls
    btnHigher.disabled = false;
    btnLower.disabled = false;
}

function handleGuess(guessedHigher) {
    // Disable inputs instantly
    btnHigher.disabled = true;
    btnLower.disabled = true;
    
    // Stop audio player
    stopAudio();

    const valA = cardA.features[selectedMetric];
    const valB = cardB.features[selectedMetric];

    // Determine correct choice (if equal, choice is always correct)
    const isCorrect = (guessedHigher && valB >= valA) || (!guessedHigher && valB <= valA);

    // Show Card B's metric value
    guessButtons.classList.add('hidden');
    metricRevealB.classList.remove('hidden');

    // Target elements for flash indicators
    const trackCardA = document.getElementById('card-a');
    const trackCardB = document.getElementById('card-b');

    if (isCorrect) {
        // Success Animation
        trackCardA.classList.add('correct-flash');
        trackCardB.classList.add('correct-flash');

        currentScore++;
        currentScoreDisplay.textContent = currentScore;

        // Save round to summary history
        gameHistory.push({
            name: cardB.name,
            artist: cardB.artist,
            image: cardB.image,
            value: metricFormatters[selectedMetric](valB),
            success: true
        });

        // Set up next round
        setTimeout(() => {
            trackCardA.classList.remove('correct-flash');
            trackCardB.classList.remove('correct-flash');
            
            currentIndex++;
            if (currentIndex + 1 < gameDeck.length) {
                drawRound();
            } else {
                // Out of cards, user wins! (rare but possible with 50 tracks)
                triggerGameOver(true);
            }
        }, 1800);

    } else {
        // Fail Animation
        trackCardA.classList.add('incorrect-flash');
        trackCardB.classList.add('incorrect-flash');

        // Save round to history
        gameHistory.push({
            name: cardB.name,
            artist: cardB.artist,
            image: cardB.image,
            value: metricFormatters[selectedMetric](valB),
            success: false
        });

        // Transition to game over screen
        setTimeout(() => {
            trackCardA.classList.remove('incorrect-flash');
            trackCardB.classList.remove('incorrect-flash');
            triggerGameOver(false);
        }, 1800);
    }
}

// 4. AUDIO PREVIEW PLAYER
function toggleAudio(e) {
    e.stopPropagation(); // Avoid triggering card events
    if (audioPlayer.paused) {
        audioPlayer.play()
            .then(() => {
                previewBtn.classList.add('playing');
                previewBtn.querySelector('.play-icon').textContent = '⏸';
            })
            .catch(err => console.error("Audio playback blocked", err));
    } else {
        stopAudio();
    }
}

function stopAudio() {
    audioPlayer.pause();
    audioPlayer.currentTime = 0;
    previewBtn.classList.remove('playing');
    previewBtn.querySelector('.play-icon').textContent = '▶';
}

// 5. GAME OVER & SCORE SAVING
function triggerGameOver(outOfCards = false) {
    stopAudio();
    gameScreen.classList.add('hidden');
    gameOverScreen.classList.remove('hidden');

    finalScoreDisplay.textContent = currentScore;

    // Check High Score
    const key = `highScore_${selectedMode}_${selectedMetric}`;
    const previousHighScore = parseInt(localStorage.getItem(key)) || 0;

    if (currentScore > previousHighScore) {
        localStorage.setItem(key, currentScore);
        highScore = currentScore;
        highScoreAnnouncement.classList.remove('hidden');
    } else {
        highScore = previousHighScore;
    }

    // Populate Game Over history
    const historyContainer = document.getElementById('history-container');
    historyContainer.innerHTML = '';

    if (gameHistory.length === 0) {
        historyContainer.innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-muted);">No tracks played.</div>';
        return;
    }

    gameHistory.reverse().forEach(item => {
        const itemEl = document.createElement('div');
        itemEl.className = 'history-item';
        
        const badge = item.success ? '🟢' : '🔴';
        
        itemEl.innerHTML = `
            <img src="${item.image}" alt="art" class="history-art">
            <div class="history-info">
                <div class="history-title">${badge} ${item.name}</div>
                <div class="history-artist">${item.artist}</div>
            </div>
            <div class="history-value">${item.value}</div>
        `;
        historyContainer.appendChild(itemEl);
    });
}

function loadHighScore() {
    const key = `highScore_${selectedMode}_${selectedMetric}`;
    highScore = parseInt(localStorage.getItem(key)) || 0;
    highScoreDisplay.textContent = highScore;
}

function resetToHome() {
    stopAudio();
    gameOverScreen.classList.add('hidden');
    gameScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
    loadHighScore();
    checkAuthStatus(); // Refresh auth status state
}

// Run init on load
window.addEventListener('DOMContentLoaded', init);
