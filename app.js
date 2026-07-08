// --- Configuration & State ---
const PROMPTS = [
    "Apple", "Banana", "Grape", "Watermelon", "Strawberry", "Orange", "Melon", "Pineapple",
    "Cat", "Dog", "Rabbit", "Lion", "Elephant", "Giraffe", "Panda", "Penguin", "Dolphin",
    "Car", "Airplane", "Train", "Boat", "Bicycle", "Bus", "Helicopter",
    "House", "School", "Hospital", "Park", "Castle", "Building", "Tent",
    "Sun", "Moon", "Star", "Cloud", "Rain", "Snow", "Rainbow",
    "Computer", "Smartphone", "Television", "Clock", "Camera", "Glasses", "Book",
    "Pizza", "Hamburger", "Sushi", "Ramen", "Curry", "Cake", "Ice Cream",
    "Soccer", "Baseball", "Tennis", "Basketball", "Swimming", "Guitar", "Piano"
];
let peer = null;
let conn = null;
let isHost = false;
let myRole = ''; // 'drawer' or 'guesser'
let currentPrompt = '';
let scoreHost = 0;
let scoreGuest = 0;
let gameTimer = null;
let timeLeft = 60;
let isGameRunning = false;

// --- DOM Elements ---
// Screens
const lobbyScreen = document.getElementById('lobby-screen');
const gameScreen = document.getElementById('game-screen');

// Lobby UI
const btnHost = document.getElementById('btn-host');
const myIdContainer = document.getElementById('my-id-container');
const myIdSpan = document.getElementById('my-id');
const btnCopy = document.getElementById('btn-copy');
const joinIdInput = document.getElementById('join-id');
const btnJoin = document.getElementById('btn-join');
const connectionStatus = document.getElementById('connection-status');

// Game UI
const roleDisplay = document.getElementById('role-display');
const scoreDisplay = document.getElementById('score-display');
const promptDisplay = document.getElementById('prompt-display');
const timeDisplay = document.getElementById('time-display');
const overlay = document.getElementById('overlay');
const overlayText = document.getElementById('overlay-text');
const btnStart = document.getElementById('btn-start');

// Chat UI
const chatMessages = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-input');
const btnSend = document.getElementById('btn-send');

// Canvas UI
const canvas = document.getElementById('drawing-board');
const ctx = canvas.getContext('2d');
const colorPicker = document.getElementById('color-picker');
const brushSize = document.getElementById('brush-size');
const btnClear = document.getElementById('btn-clear');
const toolbar = document.getElementById('toolbar');

// --- Initialization ---
function init() {
    // Setup Canvas
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Fix for canvas drawing on dark background
    ctx.fillStyle = '#1e1e1e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Event Listeners
    btnHost.addEventListener('click', hostGame);
    btnJoin.addEventListener('click', joinGame);
    btnCopy.addEventListener('click', () => {
        navigator.clipboard.writeText(myIdSpan.innerText);
        btnCopy.innerText = "Copied!";
        setTimeout(() => btnCopy.innerText = "Copy", 2000);
    });
    
    btnSend.addEventListener('click', sendChatMessage);
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendChatMessage();
    });

    btnClear.addEventListener('click', clearCanvasLocally);
    btnStart.addEventListener('click', startGame);

    setupCanvasEvents();
}

// --- PeerJS Networking ---
function hostGame() {
    connectionStatus.innerText = "Creating room...";
    btnHost.disabled = true;
    
    peer = new Peer(); // Auto-generate ID
    
    peer.on('open', (id) => {
        myIdSpan.innerText = id;
        myIdContainer.classList.remove('hidden');
        connectionStatus.innerText = "Waiting for a friend to join...";
        isHost = true;
    });

    peer.on('connection', (connection) => {
        if (conn) {
            connection.close(); // Only allow one connection
            return;
        }
        conn = connection;
        setupConnection();
    });

    peer.on('error', (err) => {
        connectionStatus.innerText = "Error: " + err.message;
        btnHost.disabled = false;
    });
}

function joinGame() {
    const hostId = joinIdInput.value.trim();
    if (!hostId) {
        alert("Please enter a valid Host ID");
        return;
    }
    
    connectionStatus.innerText = "Connecting...";
    btnJoin.disabled = true;

    peer = new Peer();
    
    peer.on('open', () => {
        conn = peer.connect(hostId);
        setupConnection();
    });

    peer.on('error', (err) => {
        connectionStatus.innerText = "Connection failed: " + err.message;
        btnJoin.disabled = false;
    });
}

function setupConnection() {
    conn.on('open', () => {
        // Transition to game screen
        lobbyScreen.classList.remove('active');
        gameScreen.classList.add('active');
        addSystemMessage("Connected! Waiting for host to start.");
        chatInput.disabled = false;

        if (isHost) {
            btnStart.classList.remove('hidden');
        }
    });

    conn.on('data', (data) => {
        handleIncomingData(data);
    });

    conn.on('close', () => {
        addSystemMessage("Connection lost.");
        endGame("Player disconnected");
    });
}

function handleIncomingData(data) {
    switch (data.type) {
        case 'chat':
            addMessage(data.sender, data.text);
            break;
        case 'draw':
            remoteDraw(data.x0, data.y0, data.x1, data.y1, data.color, data.size);
            break;
        case 'clear':
            clearCanvas();
            break;
        case 'start-turn':
            startTurnAs(data.role, data.prompt);
            break;
        case 'guess-correct':
            handleCorrectGuess(data.winner);
            break;
        case 'end-turn':
            endTurn(data.reason);
            break;
        case 'score-update':
            scoreHost = data.host;
            scoreGuest = data.guest;
            updateScoreDisplay();
            break;
    }
}

function sendData(data) {
    if (conn && conn.open) {
        conn.send(data);
    }
}

// --- Game Logic ---

function startGame() {
    btnStart.classList.add('hidden');
    // Host initiates the turn
    initiateTurn('host');
}

function initiateTurn(drawerRole) {
    isGameRunning = true;
    currentPrompt = PROMPTS[Math.floor(Math.random() * PROMPTS.length)];
    
    if (drawerRole === 'host') {
        startTurnAs('drawer', currentPrompt);
        sendData({ type: 'start-turn', role: 'guesser', prompt: currentPrompt });
    } else {
        startTurnAs('guesser', currentPrompt);
        sendData({ type: 'start-turn', role: 'drawer', prompt: currentPrompt });
    }
}

function startTurnAs(role, prompt) {
    myRole = role;
    currentPrompt = prompt;
    isGameRunning = true;
    clearCanvas();

    if (role === 'drawer') {
        roleDisplay.innerText = "Role: Drawer";
        promptDisplay.innerText = `Draw: ${prompt}`;
        toolbar.classList.remove('hidden');
        chatInput.disabled = true;
        chatInput.placeholder = "You are drawing!";
    } else {
        roleDisplay.innerText = "Role: Guesser";
        promptDisplay.innerText = `Guess the word! (${prompt.length} letters)`;
        toolbar.classList.add('hidden');
        chatInput.disabled = false;
        chatInput.placeholder = "Type your guess here...";
        chatInput.focus();
    }

    startTimer(60);
    hideOverlay();
    addSystemMessage(`New round started!`);
}

function startTimer(seconds) {
    clearInterval(gameTimer);
    timeLeft = seconds;
    timeDisplay.innerText = timeLeft;

    gameTimer = setInterval(() => {
        timeLeft--;
        timeDisplay.innerText = timeLeft;
        if (timeLeft <= 0) {
            clearInterval(gameTimer);
            if (isHost) {
                handleTimeout();
            }
        }
    }, 1000);
}

function handleTimeout() {
    endTurn("Time's up! The word was " + currentPrompt);
    sendData({ type: 'end-turn', reason: "Time's up! The word was " + currentPrompt });
    
    // Switch roles
    setTimeout(() => {
        initiateTurn(myRole === 'drawer' ? 'guest' : 'host');
    }, 3000);
}

function endTurn(reason) {
    isGameRunning = false;
    clearInterval(gameTimer);
    showOverlay(reason);
}

function handleCorrectGuess(winnerRole) {
    endTurn(`${winnerRole === 'host' ? 'Host' : 'Guest'} guessed it!`);
    
    // Trigger confetti
    confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 }
    });

    if (isHost) {
        if (winnerRole === 'host') scoreHost += 10;
        else scoreGuest += 10;
        
        updateScoreDisplay();
        sendData({ type: 'score-update', host: scoreHost, guest: scoreGuest });

        // Switch roles after delay
        setTimeout(() => {
            initiateTurn(myRole === 'drawer' ? 'guest' : 'host');
        }, 4000);
    }
}

function updateScoreDisplay() {
    scoreDisplay.innerText = `Host: ${scoreHost} | Guest: ${scoreGuest}`;
}

function showOverlay(text) {
    overlayText.innerText = text;
    overlay.classList.remove('hidden');
}

function hideOverlay() {
    overlay.classList.add('hidden');
}

// --- Chat & Guessing ---
function sendChatMessage() {
    const text = chatInput.value.trim();
    if (!text) return;

    // Check if guess is correct
    if (isGameRunning && myRole === 'guesser' && text.toLowerCase() === currentPrompt.toLowerCase()) {
        addMessage('You', text, true);
        const winner = isHost ? 'host' : 'guest';
        handleCorrectGuess(winner);
        sendData({ type: 'guess-correct', winner: winner });
    } else {
        addMessage('You', text);
        sendData({ type: 'chat', sender: isHost ? 'Host' : 'Guest', text: text });
    }

    chatInput.value = '';
}

function addMessage(sender, text, isCorrect = false) {
    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${isCorrect ? 'guess-correct' : ''}`;
    
    if (isCorrect) {
        msgDiv.innerHTML = `🎉 <strong>${sender}</strong> guessed the word!`;
    } else {
        msgDiv.innerHTML = `<span class="sender">${sender}:</span> ${text}`;
    }
    
    chatMessages.appendChild(msgDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function addSystemMessage(text) {
    const msgDiv = document.createElement('div');
    msgDiv.className = 'message system';
    msgDiv.innerText = text;
    chatMessages.appendChild(msgDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// --- Canvas Drawing Logic ---
let isDrawing = false;
let lastX = 0;
let lastY = 0;

function resizeCanvas() {
    // Keep aspect ratio but fit container
    const container = canvas.parentElement;
    const dpr = window.devicePixelRatio || 1;
    
    // Set actual size in memory (scaled to account for extra pixel density)
    canvas.width = container.clientWidth * dpr;
    canvas.height = container.clientHeight * dpr;
    
    // Normalize coordinate system to use css pixels
    ctx.scale(dpr, dpr);

    // Redraw bg
    ctx.fillStyle = '#1e1e1e';
    ctx.fillRect(0, 0, container.clientWidth, container.clientHeight);
    
    // Reset properties after scale
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
}

function getMousePos(evt) {
    const rect = canvas.getBoundingClientRect();

    let clientX, clientY;
    if (evt.touches && evt.touches.length > 0) {
        clientX = evt.touches[0].clientX;
        clientY = evt.touches[0].clientY;
    } else {
        clientX = evt.clientX;
        clientY = evt.clientY;
    }

    return {
        x: clientX - rect.left,
        y: clientY - rect.top
    };
}

function setupCanvasEvents() {
    // Mouse Events
    canvas.addEventListener('mousedown', startDrawing);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stopDrawing);
    canvas.addEventListener('mouseout', stopDrawing);

    // Touch Events
    canvas.addEventListener('touchstart', (e) => {
        e.preventDefault(); // Prevent scrolling
        startDrawing(e);
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
        e.preventDefault();
        draw(e);
    }, { passive: false });
    canvas.addEventListener('touchend', stopDrawing);
}

function startDrawing(e) {
    if (myRole !== 'drawer' || !isGameRunning) return;
    isDrawing = true;
    const pos = getMousePos(e);
    lastX = pos.x;
    lastY = pos.y;
}

function draw(e) {
    if (!isDrawing || myRole !== 'drawer' || !isGameRunning) return;
    
    const pos = getMousePos(e);
    const color = colorPicker.value;
    const size = brushSize.value;

    localDraw(lastX, lastY, pos.x, pos.y, color, size);
    
    const container = canvas.parentElement;
    // Send to peer
    sendData({
        type: 'draw',
        x0: lastX / container.clientWidth, // send relative coords
        y0: lastY / container.clientHeight,
        x1: pos.x / container.clientWidth,
        y1: pos.y / container.clientHeight,
        color: color,
        size: size
    });

    lastX = pos.x;
    lastY = pos.y;
}

function stopDrawing() {
    isDrawing = false;
}

function localDraw(x0, y0, x1, y1, color, size) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.stroke();
    ctx.closePath();
}

function remoteDraw(x0, y0, x1, y1, color, size) {
    const container = canvas.parentElement;
    // Convert relative back to absolute CSS coordinates
    localDraw(
        x0 * container.clientWidth, 
        y0 * container.clientHeight, 
        x1 * container.clientWidth, 
        y1 * container.clientHeight, 
        color, 
        size
    );
}

function clearCanvasLocally() {
    if (myRole !== 'drawer') return;
    clearCanvas();
    sendData({ type: 'clear' });
}

function clearCanvas() {
    const container = canvas.parentElement;
    ctx.fillStyle = '#1e1e1e';
    ctx.fillRect(0, 0, container.clientWidth, container.clientHeight);
}

// Start
init();
