# Voice2Sign - Multilingual Sign Language Translator

A web application that converts speech in any language to sign language images using AI. It captures audio input, recognizes speech, translates to English using Google Gemini API, and displays corresponding ASL sign images.

## Features

- **Multi-language Support**: Speak in any language - the app detects and recognizes speech
- **AI Translation**: Uses Google Gemini API for accurate English translation
- **Sign Language Display**: Shows ASL signs for translated words
- **Finger-spelling**: Automatically spell out unknown words letter by letter
- **Modern UI**: Beautiful dark theme with glassmorphism effects

## Prerequisites

- Python 3.8+
- Google Gemini API Key

## Installation

1. Clone or download this repository

2. Create a virtual environment (recommended):
```bash
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

3. Install dependencies:
```bash
pip install -r requirements.txt
```

4. Configure your Gemini API Key:
   - Get an API key from: https://aistudio.google.com/app/apikey
   - Create a `.env` file in the project root:
   ```
   GEMINI_API_KEY=your_api_key_here
   ```

   Or set it as an environment variable:
   - Windows: `set GEMINI_API_KEY=your_api_key_here`
   - Linux/Mac: `export GEMINI_API_KEY=your_api_key_here`

## Usage

1. Start the Flask server:
```bash
python app.py
```

2. Open your browser and navigate to:
```
http://localhost:5000
```

3. Click the microphone button and speak in any language

4. Watch as your speech is translated to English and displayed as sign language images

## Project Structure

```
sign-language-translator/
├── app.py                 # Flask backend
├── config.py              # Configuration
├── requirements.txt       # Python dependencies
├── .env                   # Environment variables (create this)
├── static/
│   ├── css/
│   │   └── style.css     # Main stylesheet
│   └── js/
│       └── app.js        # Frontend JavaScript
├── templates/
│   └── index.html        # Main HTML page
└── README.md             # This file
```

## How It Works

1. **Audio Recording**: Uses Web Audio API to capture microphone input
2. **Speech Recognition**: Python's `speech_recognition` library converts audio to text
3. **Translation**: Google Gemini API translates the detected language to English
4. **Sign Lookup**: Maps English words to ASL sign images
5. **Finger-spelling**: Unknown words are spelled letter by letter using ASL alphabet

## API Keys

### Getting a Gemini API Key

1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey)
2. Sign in with your Google account
3. Click "Create API Key"
4. Copy the key and add it to your `.env` file

## Troubleshooting

### Microphone Permission Denied
- Make sure to grant microphone permissions when prompted
- Check that no other application is using the microphone

### API Errors
- Verify your Gemini API key is correct
- Check your internet connection
- Ensure you have API credits available

### Import Errors
- Ensure all dependencies are installed: `pip install -r requirements.txt`
- Check Python version (3.8+ required)

## Technologies Used

- **Frontend**: HTML5, CSS3, JavaScript
- **Backend**: Python Flask
- **Speech Recognition**: Google Speech Recognition
- **Translation**: Google Gemini API
- **Fonts**: Orbitron, Exo 2, JetBrains Mono

## License

MIT License

## Author

Created with Claude Code