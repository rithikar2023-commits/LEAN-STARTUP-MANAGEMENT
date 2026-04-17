# Sign Language Translator - Project Specification

## 1. Project Overview

**Project Name:** Voice2Sign - Multilingual Sign Language Translator

**Core Functionality:** A web application that captures audio input in any language, transcribes it to text, translates to English using Gemini API, and displays corresponding American Sign Language (ASL) finger-spelling or sign images for each word from a pre-built dataset.

**Target Users:** Hearing-impaired individuals, sign language learners, educators, and anyone wanting to communicate through sign language.

---

## 2. Technical Architecture

### Technology Stack
- **Frontend:** HTML5, CSS3, JavaScript (Vanilla)
- **Backend:** Python with Flask
- **ML/AI Services:**
  - Speech Recognition: Google Speech Recognition API (via `speech_recognition` library)
  - Translation: Google Gemini API
- **Data:** Pre-built ASL sign language image dataset (finger-spelling + common words)

### Pipeline Flow
```
Audio Input → Speech-to-Text (any language) → Gemini Translation (to English) → Word Lookup → Sign Images Display
```

---

## 3. UI/UX Specification

### Layout Structure
- **Header:** App title and logo
- **Main Content Area:**
  - Audio input section (microphone recording)
  - Original text display (detected language)
  - Translated English text display
  - Sign language images grid
- **Footer:** Credits and instructions

### Responsive Breakpoints
- Mobile: < 768px (single column, stacked layout)
- Tablet: 768px - 1024px (2-column image grid)
- Desktop: > 1024px (4-column image grid)

### Visual Design

#### Color Palette
- **Primary Background:** `#0f0f23` (deep navy black)
- **Secondary Background:** `#1a1a2e` (dark blue-purple)
- **Accent Primary:** `#00d9ff` (electric cyan)
- **Accent Secondary:** `#ff6b6b` (coral red)
- **Text Primary:** `#ffffff`
- **Text Secondary:** `#a0a0b0`
- **Success:** `#00ff88`
- **Card Background:** `#252542`

#### Typography
- **Headings:** "Orbitron", sans-serif (futuristic tech feel)
- **Body Text:** "Exo 2", sans-serif
- **Monospace (code/status):** "JetBrains Mono", monospace

#### Spacing System
- Base unit: 8px
- Sections: 32px padding
- Cards: 16px padding
- Elements gap: 16px

#### Visual Effects
- Glassmorphism cards with `backdrop-filter: blur(10px)`
- Neon glow effects on accent elements (box-shadow with cyan)
- Smooth fade-in animations for images (0.3s ease)
- Pulsing recording indicator
- Floating particle background effect

### Components

#### 1. Recording Button
- Large circular button with microphone icon
- States: idle (cyan outline), recording (pulsing red with animation), processing (spinning loader)
- Hover: scale(1.05) with enhanced glow

#### 2. Text Display Cards
- Glassmorphism style
- Show original detected text and translated English
- Copy-to-clipboard button

#### 3. Sign Language Image Grid
- Responsive grid of sign images
- Each card shows:
  - Sign image (PNG with transparent background)
  - Word text below image
- Hover: lift effect with shadow
- Click: modal with larger image

#### 4. Status Indicators
- Recording status with animated waveform
- Processing progress bar
- Error messages with slide-in animation

---

## 4. Functionality Specification

### Core Features

#### F1: Audio Recording
- Capture audio from microphone using Web Audio API
- Support continuous recording until stop
- Display audio waveform visualization during recording
- Save as WAV format for processing

#### F2: Speech-to-Text
- Use Python `speech_recognition` library
- Auto-detect input language
- Support 30+ languages including:
  - Spanish, French, German, Chinese, Japanese, Korean, Hindi, Arabic, Portuguese, Russian, etc.
- Fallback to Google Cloud Speech if primary fails

#### F3: Translation to English
- Use Google Gemini API for translation
- Send detected text with prompt: "Translate to English:"
- Handle proper nouns and technical terms
- Cache common translations

#### F4: Sign Language Image Display
- Match each English word to ASL sign images
- Use finger-spelling images for each letter (A-Z)
- Use common sign images for key words (hello, thank, you, help, etc.)
- Display images in sequence matching word order

### Sign Language Dataset
- **Finger-spelling:** 26 images (A-Z) for spelling unknown words
- **Common Words:** 100+ pre-built signs for frequent words
- Image format: PNG with transparent backgrounds
- Source: Create placeholder images with clear hand signs

### Edge Cases
- Unrecognized audio: Show error message, allow retry
- No internet: Show offline message
- Unknown words: Display finger-spelling for each letter
- Very long sentences: Paginate or scroll
- Multiple sentences: Process one at a time

---

## 5. API Configuration

### Required API Keys (User must provide)
1. **Gemini API Key:** For translation service
   - Get from: https://aistudio.google.com/app/apikey

### Environment Variables
```
GEMINI_API_KEY=your_api_key_here
```

---

## 6. Project Structure

```
sign-language-translator/
├── app.py                    # Flask backend
├── config.py                 # Configuration
├── requirements.txt          # Python dependencies
├── static/
│   ├── css/
│   │   └── style.css        # Main stylesheet
│   ├── js/
│   │   └── app.js           # Frontend JavaScript
│   └── signs/
│       ├── alphabet/        # A-Z images
│       └── words/           # Common word signs
├── templates/
│   └── index.html           # Main HTML page
└── README.md                # Instructions
```

---

## 7. Acceptance Criteria

### Visual Checkpoints
- [ ] Dark theme with cyan/coral accents renders correctly
- [ ] Recording button animates during recording
- [ ] Text cards display with glassmorphism effect
- [ ] Sign images display in responsive grid
- [ ] All animations are smooth (60fps)

### Functional Checkpoints
- [ ] Microphone permission request works
- [ ] Audio recording starts/stops correctly
- [ ] Speech recognition detects spoken language
- [ ] Gemini API translates text to English
- [ ] Sign images display for translated words
- [ ] Finger-spelling fallback for unknown words
- [ ] Error handling shows user-friendly messages

### Performance
- [ ] Page loads in < 3 seconds
- [ ] Translation completes in < 5 seconds
- [ ] Images load progressively

---

## 8. Implementation Notes

- Sign images will be generated programmatically as placeholders for demonstration
- In production, use authentic ASL sign language datasets
- Consider adding video animations for signs in future versions
- Support for multiple sign languages (BSL, ISL, etc.) can be 
