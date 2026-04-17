/**
 * Voice2Sign - Modern Frontend
 */

// State
const state = {
    isRecording: false,
    recognition: null,
    apiConfigured: false,
    videoSequence: [],
    currentVideoIndex: 0,
    isPlaying: false,
    mediaRecorder: null,
    recordedChunks: []
};

// DOM Elements
const elements = {
    recordBtn: document.getElementById('record-btn'),
    recordingStatus: document.getElementById('recording-status'),
    langDisplay: document.getElementById('lang-display'),
    originalText: document.getElementById('original-text'),
    translatedText: document.getElementById('translated-text'),
    translationNote: document.getElementById('translation-note'),
    resultsSection: document.getElementById('results-section'),
    signsGrid: document.getElementById('signs-grid'),
    signsCount: document.getElementById('signs-count'),
    loadingOverlay: document.getElementById('loading-overlay'),
    loadingText: document.getElementById('loading-text'),
    toast: document.getElementById('toast'),
    toastMessage: document.getElementById('toast-message'),
    apiStatus: document.getElementById('api-status'),
    signModal: document.getElementById('sign-modal'),
    modalSign: document.getElementById('modal-sign'),
    modalWord: document.getElementById('modal-word'),
    modalType: document.getElementById('modal-type')
};

// Speech Recognition
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const speechSupported = !!SpeechRecognition;

document.addEventListener('DOMContentLoaded', init);

// Logout function
function logout(e) {
    if (e) e.preventDefault();
    localStorage.removeItem('user');
    localStorage.removeItem('admin');
    window.location.href = '/login.html';
}

async function init() {
    // Check if user is logged in
    const userJson = localStorage.getItem('user');
    const adminJson = localStorage.getItem('admin');

    if (!userJson && !adminJson) {
        // Not logged in, redirect to login
        window.location.href = '/login.html';
        return;
    }

    await checkApiConfig();
    setupSpeechRecognition();
    setupEventListeners();
}

async function checkApiConfig() {
    try {
        const response = await fetch('/api/check-config');
        const data = await response.json();

        if (data.gemini_configured) {
            elements.apiStatus.classList.add('active');
            elements.apiStatus.querySelector('.status-text').textContent = 'API Ready';
            state.apiConfigured = true;
        } else {
            elements.apiStatus.classList.add('error');
            elements.apiStatus.querySelector('.status-text').textContent = 'No API Key';
        }
    } catch (error) {
        elements.apiStatus.classList.add('error');
        elements.apiStatus.querySelector('.status-text').textContent = 'Error';
    }
}

function setupSpeechRecognition() {
    if (!speechSupported) {
        elements.recordBtn.style.pointerEvents = 'none';
        elements.recordBtn.querySelector('.mic-label').textContent = 'Not Supported';
        showToast('Speech recognition not supported. Use Chrome or Edge.', 'error');
        return;
    }

    // Check if it's webkit (Edge/Chrome) or standard
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
        elements.recordBtn.style.pointerEvents = 'none';
        elements.recordBtn.querySelector('.mic-label').textContent = 'Not Supported';
        return;
    }

    state.recognition = new Recognition();
    state.recognition.continuous = false;
    state.recognition.interimResults = true;
    // Language will be set based on user selection when recording starts

    // Set language based on selection when starting recognition
    state.recognition.onstart = () => {
        // Get selected language from dropdown
        const langSelect = document.getElementById('language-select');
        const selectedLang = langSelect?.value || 'en';

        // Map language codes to speech recognition codes
        const langMap = {
            'auto': 'en-US',
            'en': 'en-US',
            'hi': 'hi-IN',
            'ta': 'ta-IN',
            'te': 'te-IN',
            'bn': 'bn-IN',
            'kn': 'kn-IN',
            'ml': 'ml-IN',
            'mr': 'mr-IN',
            'gu': 'gu-IN',
            'es': 'es-ES',
            'fr': 'fr-FR',
            'de': 'de-DE',
            'it': 'it-IT',
            'pt': 'pt-PT',
            'zh': 'zh-CN',
            'ja': 'ja-JP',
            'ko': 'ko-KR',
            'ar': 'ar-SA',
            'ru': 'ru-RU'
        };

        // Set recognition language
        state.recognition.lang = langMap[selectedLang] || selectedLang + '-IN';
        console.log('Recognition language:', state.recognition.lang);

        state.isRecording = true;
        elements.recordBtn.classList.add('recording');
        elements.recordBtn.querySelector('.mic-label').textContent = 'Tap to Stop';
        elements.recordingStatus.classList.add('recording');
        elements.recordingStatus.querySelector('span').textContent = 'Listening...';
    };

    state.recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
            .map(result => result[0].transcript)
            .join('');

        elements.originalText.textContent = transcript;

        if (event.results[0].isFinal) {
            // Get selected language from dropdown
            const langSelect = document.getElementById('language-select');
            const selectedLang = langSelect?.value || 'en';

            // Show the selected language
            if (selectedLang === 'auto') {
                elements.langDisplay.querySelector('.lang-value').textContent = 'Auto';
            } else {
                elements.langDisplay.querySelector('.lang-value').textContent = selectedLang.toUpperCase();
            }

            processSpeech(transcript, selectedLang);
        }
    };

    state.recognition.onerror = (event) => {
        console.error('Speech error:', event.error, 'event:', event);
        let message = 'Something went wrong';
        if (event.error === 'no-speech') message = 'No speech detected';
        if (event.error === 'not-allowed') message = 'Microphone denied. Check browser permissions.';
        if (event.error === 'network') message = 'Network error - check internet connection';
        if (event.error === 'aborted') message = 'Recording was stopped';
        if (event.error === 'audio-capture') message = 'No microphone found';
        showToast(message, 'error');
        resetRecordingUI();
    };

    state.recognition.onend = () => {
        if (state.isRecording) {
            state.isRecording = false;
            resetRecordingUI();
        }
    };
}

function setupEventListeners() {
    elements.recordBtn.addEventListener('click', toggleRecording);

    // Text input fallback
    document.getElementById('translate-btn')?.addEventListener('click', handleTextInput);
    document.getElementById('text-input')?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleTextInput();
    });

    document.getElementById('sign-modal').addEventListener('click', (e) => {
        if (e.target.classList.contains('modal-backdrop')) {
            closeModal();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.code === 'Space' && !state.isRecording && speechSupported) {
            e.preventDefault();
            toggleRecording();
        }
    });
}

function toggleRecording() {
    if (!speechSupported) return;
    state.isRecording ? state.recognition.stop() : state.recognition.start();
}

function handleTextInput() {
    const input = document.getElementById('text-input');
    const text = input?.value?.trim();

    if (!text) {
        showToast('Please enter some text', 'error');
        return;
    }

    // Get selected language from dropdown or default to auto-detect
    const langSelect = document.getElementById('language-select');
    const selectedLang = langSelect?.value || 'auto';

    elements.originalText.textContent = text;

    if (selectedLang === 'auto' || selectedLang === 'en') {
        // Try to detect language or assume English
        elements.langDisplay.querySelector('.lang-value').textContent = 'Detecting...';
        processSpeech(text, 'auto'); // Pass 'auto' to detect language on server
    } else {
        elements.langDisplay.querySelector('.lang-value').textContent = selectedLang.toUpperCase();
        processSpeech(text, selectedLang);
    }
}

function resetRecordingUI() {
    elements.recordBtn.classList.remove('recording');
    elements.recordBtn.querySelector('.mic-label').textContent = 'Tap to Speak';
    elements.recordingStatus.classList.remove('recording');
    elements.recordingStatus.querySelector('span').textContent = 'Ready — Click microphone to start';
}

async function processSpeech(text, language) {
    if (!text.trim()) {
        showToast('No speech detected', 'error');
        hideLoading();
        resetRecordingUI();
        return;
    }

    // Check trial/subscription before processing
    const userJson = localStorage.getItem('user');
    if (userJson) {
        try {
            const user = JSON.parse(userJson);
            const trialRes = await fetch('/api/use-trial', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: user.id })
            });
            const trialData = await trialRes.json();

            if (trialData.needsSubscription) {
                showSubscriptionModal();
                hideLoading();
                return;
            }

            // Update local user data
            user.trialRemaining = trialData.trialRemaining;
            localStorage.setItem('user', JSON.stringify(user));

            if (trialData.trialRemaining !== 'unlimited' && trialData.trialRemaining !== undefined) {
                showToast(`${trialData.trialRemaining} trial(s) remaining`, 'info');
            }
        } catch (err) {
            console.error('Error checking trial:', err);
        }
    }

    elements.recordingStatus.classList.add('processing');
    elements.recordingStatus.querySelector('span').textContent = 'Processing...';

    try {
        showLoading('Translating...');

        // Use the language parameter passed to the function
        const translateLang = language || 'en';

        const translateResponse = await fetch('/api/translate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json; charset=utf-8'
            },
            body: JSON.stringify({ text, language: translateLang })
        });

        const translateData = await translateResponse.json();

        if (!translateResponse.ok) {
            throw new Error(translateData.error || 'Translation failed');
        }

        elements.translatedText.textContent = translateData.translated;

        // Update language display based on detected language from server
        if (translateData.original !== translateData.translated) {
            const displayLang = translateData.detectedLanguage && translateData.detectedLanguage !== 'en'
                ? translateData.detectedLanguage.toUpperCase()
                : (translateLang !== 'en' ? translateLang.toUpperCase() : 'EN');
            elements.langDisplay.querySelector('.lang-value').textContent = `${displayLang} → EN`;
        } else {
            elements.langDisplay.querySelector('.lang-value').textContent = translateLang.toUpperCase();
        }

        if (translateData.note) {
            elements.translationNote.textContent = translateData.note;
        } else {
            elements.translationNote.textContent = '';
        }

        showLoading('Loading signs...');
        await displaySigns(translateData.translated);

        elements.resultsSection.classList.remove('hidden');
        elements.resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

    } catch (error) {
        console.error('processSpeech error:', error);
        showToast(error.message, 'error');
    } finally {
        hideLoading();
        resetRecordingUI();
    }
}

async function displaySigns(text) {
    const words = text.split(/\s+/).filter(w => w.length > 0);

    try {
        const response = await fetch('/api/signs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ words })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Failed to get signs');
        }

        // Store video sequence for combined playback
        state.videoSequence = data.videoSequence || [];
        state.currentVideoIndex = 0;

        console.log('Signs data:', data);
        console.log('Video sequence:', state.videoSequence);
        renderSigns(data.signs, data.stats);

    } catch (error) {
        console.error('Error in displaySigns:', error);
        showToast('Error loading signs: ' + error.message, 'error');
    }
}

function renderSigns(signs, stats) {
    console.log('renderSigns called with:', signs, stats);
    console.log('state.videoSequence:', state.videoSequence);
    elements.signsGrid.innerHTML = '';

    // Add combined video button if there are videos
    if (state.videoSequence.length > 0) {
        const playAllBtn = document.createElement('div');
        playAllBtn.className = 'play-all-button';
        playAllBtn.innerHTML = `
            <div class="play-all-content">
                <svg viewBox="0 0 24 24" fill="currentColor" width="32" height="32">
                    <path d="M8 5v14l11-7z"/>
                </svg>
                <span>Play All Signs</span>
                <small>${state.videoSequence.length} videos</small>
            </div>
        `;
        playAllBtn.onclick = () => openCombinedVideo();
        elements.signsGrid.appendChild(playAllBtn);
    }

    elements.signsCount.textContent = `${signs.length} signs (${stats?.videoCount || 0} videos, ${stats?.fingerSpelled || 0} spelled)`;

    signs.forEach((sign, index) => {
        const signItem = document.createElement('div');
        signItem.className = 'sign-item';

        // Handle video vs finger-spelling display
        let signContent = '';

        if (sign.type === 'video') {
            // Display video element
            signContent = `
                <video class="sign-video"
                    src="${sign.sign}"
                    autoplay
                    loop
                    muted
                    playsinline
                    id="sign-video-${index}">
                </video>
                <div class="video-overlay">
                    <svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24">
                        <path d="M8 5v14l11-7z"/>
                    </svg>
                </div>
            `;
        } else {
            // Display finger-spelling letter (without image)
            signContent = `
                <div class="sign-letter">${sign.letter || sign.word.toUpperCase()}</div>
            `;
        }

        signItem.innerHTML = `
            ${signContent}
            <div class="sign-word">${sign.word}</div>
            <div class="sign-type ${sign.type}">${sign.type === 'spell' ? 'Spell' : 'Sign'}</div>
            ${sign.matchedWord && sign.type === 'video' ? `<div class="match-confidence">${Math.round(sign.confidence * 100)}% match</div>` : ''}
        `;

        // Add click to play larger video
        if (sign.type === 'video') {
            signItem.onclick = () => openVideoModal(sign);
        } else {
            signItem.onclick = () => openModal(sign);
        }

        elements.signsGrid.appendChild(signItem);
    });
}

// UI Functions
function showLoading(text) {
    elements.loadingText.textContent = text;
    elements.loadingOverlay.classList.remove('hidden');
}

function hideLoading() {
    elements.loadingOverlay.classList.add('hidden');
}

function showToast(message, type = 'success') {
    elements.toast.className = `toast ${type}`;
    elements.toastMessage.textContent = message;
    elements.toast.classList.remove('hidden');

    setTimeout(() => hideToast(), 4000);
}

function hideToast() {
    elements.toast.classList.add('hidden');
}

// Subscription functions
let selectedPlan = 'premium';

function showSubscriptionModal() {
    const modal = document.getElementById('subscription-modal');
    modal.classList.remove('hidden');
    document.getElementById('paymentForm').style.display = 'block';
}

function closeSubscriptionModal() {
    const modal = document.getElementById('subscription-modal');
    modal.classList.add('hidden');
}

function selectPlan(plan) {
    selectedPlan = plan;
    document.querySelectorAll('.plan-card').forEach(p => p.classList.remove('selected'));
    event.currentTarget.classList.add('selected');
}

function formatCardNumber(value) {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
    const matches = v.match(/\d{4,16}/g);
    const match = matches && matches[0] || '';
    const parts = [];
    for (let i = 0, len = match.length; i < len; i += 4) {
        parts.push(match.substring(i, i + 4));
    }
    return parts.length ? parts.join(' ') : value;
}

document.addEventListener('DOMContentLoaded', function() {
    const cardInput = document.getElementById('cardNumber');
    if (cardInput) {
        cardInput.addEventListener('input', function(e) {
            e.target.value = formatCardNumber(e.target.value);
        });
    }
});

async function processPayment() {
    const cardNumber = document.getElementById('cardNumber').value;
    const expiry = document.getElementById('expiry').value;
    const cvv = document.getElementById('cvv').value;

    if (!cardNumber || !expiry || !cvv) {
        showToast('Please fill all payment details', 'error');
        return;
    }

    const btn = document.getElementById('subscribeBtn');
    btn.disabled = true;
    btn.textContent = 'Processing...';

    try {
        // Get user from localStorage
        const userJson = localStorage.getItem('user');
        if (!userJson) {
            showToast('Please login first', 'error');
            window.location.href = '/login.html';
            return;
        }

        const user = JSON.parse(userJson);

        const res = await fetch('/api/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                userId: user.id,
                plan: selectedPlan,
                paymentMethod: 'card',
                cardNumber: cardNumber,
                expiry: expiry,
                cvv: cvv
            })
        });

        const data = await res.json();

        if (data.success) {
            // Update local user
            user.subscriptionStatus = 'subscribed';
            user.subscriptionPlan = data.plan;
            localStorage.setItem('user', JSON.stringify(user));

            showToast('Payment successful! You are now subscribed.', 'success');
            closeSubscriptionModal();
        } else {
            showToast(data.error || 'Payment failed', 'error');
            btn.disabled = false;
            btn.textContent = 'Pay Now';
        }
    } catch (err) {
        showToast('Payment error. Please try again.', 'error');
        btn.disabled = false;
        btn.textContent = 'Pay Now';
    }
}

function copyText(elementId) {
    const text = document.getElementById(elementId).textContent;
    navigator.clipboard.writeText(text).then(() => {
        showToast('Copied to clipboard!');
    }).catch(() => {
        showToast('Failed to copy', 'error');
    });
}

function openModal(sign) {
    elements.modalSign.textContent = sign.sign;
    elements.modalWord.textContent = sign.word;
    elements.modalType.textContent = sign.type === 'spell' ? 'Finger Spelling' : 'ASL Sign';
    elements.signModal.classList.remove('hidden');
}

function openVideoModal(sign) {
    // Create a video modal dynamically
    const modal = document.getElementById('sign-modal');
    const modalSign = document.getElementById('modal-sign');
    const modalWord = document.getElementById('modal-word');
    const modalType = document.getElementById('modal-type');

    // Replace content with video
    modalSign.innerHTML = `
        <video class="modal-video" src="${sign.sign}" controls autoplay loop>
            Your browser does not support video playback.
        </video>
    `;
    modalWord.textContent = sign.word;
    modalType.textContent = sign.type === 'spell' ? 'Finger Spelling' : `ASL Sign (${sign.matchedWord})`;

    modal.classList.remove('hidden');
}

function closeModal() {
    elements.signModal.classList.add('hidden');
    // Stop any playing videos in modal
    const modalVideo = document.querySelector('.modal-video');
    if (modalVideo) {
        modalVideo.pause();
    }
}

// ============ Combined Video Player ============

function openCombinedVideo() {
    if (state.videoSequence.length === 0) {
        showToast('No videos to play', 'error');
        return;
    }

    const modal = document.getElementById('combined-video-modal');
    modal.classList.remove('hidden');

    state.currentVideoIndex = 0;
    state.isPlaying = false;

    document.getElementById('video-counter').textContent = `0 / ${state.videoSequence.length}`;
    document.getElementById('current-word').textContent = '--';
    document.getElementById('progress-fill').style.width = '0%';

    // Load first video
    playCurrentVideo();
}

function closeCombinedVideo() {
    const modal = document.getElementById('combined-video-modal');
    modal.classList.add('hidden');

    const video = document.getElementById('combined-video-player');
    video.pause();
    video.src = '';

    state.isPlaying = false;
}

function playCurrentVideo() {
    if (state.currentVideoIndex >= state.videoSequence.length) {
        // Finished playing all videos
        state.isPlaying = false;
        updatePlayButton();
        return;
    }

    const videoData = state.videoSequence[state.currentVideoIndex];
    const video = document.getElementById('combined-video-player');

    // Update UI
    document.getElementById('current-word').textContent = videoData.word;
    document.getElementById('video-counter').textContent = `${state.currentVideoIndex + 1} / ${state.videoSequence.length}`;
    document.getElementById('progress-fill').style.width = `${((state.currentVideoIndex) / state.videoSequence.length) * 100}%`;

    // Load and play video
    video.src = videoData.url;

    // Remove any existing ended listener to avoid duplicates
    video.onended = null;

    video.onended = () => {
        // Video finished, play next
        state.currentVideoIndex++;
        playCurrentVideo();
    };

    video.play()
        .then(() => {
            state.isPlaying = true;
            updatePlayButton();
        })
        .catch(err => {
            console.error('Video play error:', err);
            // Skip to next video on error
            state.currentVideoIndex++;
            playCurrentVideo();
        });
}

function togglePlay() {
    const video = document.getElementById('combined-video-player');

    if (state.isPlaying) {
        video.pause();
        state.isPlaying = false;
    } else {
        video.play();
        state.isPlaying = true;
    }
    updatePlayButton();
}

function updatePlayButton() {
    const btn = document.getElementById('play-btn');
    if (state.isPlaying) {
        btn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24">
                <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
            </svg>
        `;
    } else {
        btn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24">
                <path d="M8 5v14l11-7z"/>
            </svg>
        `;
    }
}

function downloadCombined() {
    showToast('Preparing download...', 'success');

    // Create a canvas to combine frames
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 640;
    canvas.height = 480;

    const video = document.getElementById('combined-video-player');

    // For now, download the first video as a demo
    // Full video merging would require server-side FFmpeg
    if (state.videoSequence.length > 0) {
        const videoData = state.videoSequence[0];
        const a = document.createElement('a');
        a.href = videoData.url;
        a.download = `sign_${videoData.word}.mp4`;
        a.click();
        showToast('Downloaded first sign video', 'success');
    }
}

// Video ended event listener
document.addEventListener('DOMContentLoaded', () => {
    const video = document.getElementById('combined-video-player');
    if (video) {
        video.addEventListener('ended', () => {
            state.currentVideoIndex++;
            playCurrentVideo();
        });
    }
});