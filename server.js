const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '16mb', extended: true, verify: (req, res, buf) => {
    req.rawBody = buf.toString('utf8');
}}));
app.use(express.urlencoded({ extended: true, limit: '16mb' }));

// Debug: check paths
const staticPath = path.join(__dirname, 'static');
const templatePath = path.join(__dirname, 'templates');
// Archive path - try multiple possible locations
let archivePath = path.join(__dirname, '..', '..', 'Downloads', 'archive');
if (!fs.existsSync(archivePath)) {
    archivePath = path.join('C:', 'Users', 'admin', 'Downloads', 'archive');
}
console.log('Static path:', staticPath);
console.log('Template path:', templatePath);
console.log('Archive path:', archivePath);

app.use('/static', express.static(staticPath));
app.use('/videos', express.static(path.join(archivePath, 'videos')));
app.use(express.static(templatePath));

// Configuration - Set your Gemini API key here or use environment variable
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'AIzaSyA24A0ykxmI4cNfgD4CrLUBOxV5aXuI5WU';
let genAI, translationModel;
let translationApiAvailable = false;

if (GEMINI_API_KEY) {
    try {
        genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
        // Use gemini-1.5-pro for translation
        translationModel = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
        console.log('Using Gemini 1.5 Pro model');
    } catch (e) {
        console.log('Model init error:', e.message);
    }
}

// Check API quota on startup
async function checkApiQuota() {
    if (!genAI || !translationModel) return false;
    try {
        const result = await translationModel.generateContent('hi');
        translationApiAvailable = true;
        return true;
    } catch (e) {
        if (e.message.includes('quota') || e.message.includes('429')) {
            console.log('Gemini API quota exhausted');
        }
        translationApiAvailable = false;
        return false;
    }
}

// Check on startup
checkApiQuota().then(available => {
    console.log('Translation API:', available ? 'Available' : 'Will use MyMemory fallback');
});

// Free Translation using MyMemory API - Extended language support
function translateWithMyMemory(text, sourceLang, targetLang = 'en') {
    return new Promise((resolve, reject) => {
        // Map language codes to MyMemory format
        const langMap = {
            'ta': 'ta', 'hi': 'hi', 'bn': 'bn', 'te': 'te', 'ml': 'ml',
            'mr': 'mr', 'kn': 'kn', 'gu': 'gu', 'or': 'or', 'pa': 'pa',
            'as': 'as', 'sa': 'sa', 'ur': 'ur', 'fr': 'fr', 'de': 'de',
            'es': 'es', 'it': 'it', 'pt': 'pt', 'zh': 'zh', 'ja': 'ja',
            'ko': 'ko', 'ar': 'ar', 'ru': 'ru', 'nl': 'nl', 'pl': 'pl',
            'tr': 'tr', 'vi': 'vi', 'th': 'th', 'id': 'id', 'ms': 'ms',
            'en': 'en'
        };

        const langCode = langMap[sourceLang] || sourceLang;
        const langPair = `${langCode}|en`;
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${langPair}`;

        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const result = JSON.parse(data);
                    if (result.responseStatus === 200 && result.responseData && result.responseData.translatedText) {
                        let translatedText = result.responseData.translatedText;
                        // Clean up: remove any weird casing or artifacts
                        translatedText = translatedText.replace(/([a-z])([A-Z])/g, '$1 $2').trim();
                        // Only accept if it looks like a reasonable translation
                        if (translatedText.length > 0 && translatedText !== text) {
                            resolve(translatedText);
                        } else {
                            reject(new Error('Invalid translation'));
                        }
                    } else if (result.responseDetails) {
                        reject(new Error(result.responseDetails));
                    } else {
                        reject(new Error('Translation failed'));
                    }
                } catch (e) {
                    reject(e);
                }
            });
        }).on('error', reject);
    });
}

// Gemini Translation function
async function translateWithGemini(text, sourceLang) {
    if (!translationModel || !translationApiAvailable) {
        throw new Error('Gemini not available');
    }

    const prompt = `Translate the following ${sourceLang === 'ta' ? 'Tamil' : sourceLang === 'hi' ? 'Hindi' : sourceLang === 'bn' ? 'Bengali' : sourceLang === 'te' ? 'Telugu' : sourceLang === 'ml' ? 'Malayalam' : sourceLang === 'kn' ? 'Kannada' : sourceLang === 'mr' ? 'Marathi' : sourceLang === 'gu' ? 'Gujarati' : sourceLang} text to English. Just give the translation, nothing else:\n\n${text}`;

    const result = await translationModel.generateContent(prompt);
    const response = result.response;
    const translated = response.text().trim();

    // Clean up the response
    return translated.replace(/^["']|["']$/g, '').trim();
}

// ============ WLASL Dataset Loading ============
let wlaslData = [];
let wordToVideos = new Map();
let allGlosses = [];

function loadWLASLDataset() {
    try {
        const wlaslPath = path.join(archivePath, 'WLASL_v0.3.json');
        if (fs.existsSync(wlaslPath)) {
            wlaslData = JSON.parse(fs.readFileSync(wlaslPath, 'utf8'));
            console.log(`Loaded ${wlaslData.length} words from WLASL dataset`);

            // Build word to video mapping
            for (const entry of wlaslData) {
                const gloss = entry.gloss.toLowerCase();
                const videos = entry.instances.map(inst => ({
                    videoId: inst.video_id,
                    url: `/videos/${String(inst.video_id).padStart(5, '0')}.mp4`,
                    source: inst.source,
                    signerId: inst.signer_id
                }));

                // Get first video as primary
                if (videos.length > 0) {
                    wordToVideos.set(gloss, videos);
                    allGlosses.push(gloss);
                }

                // Also add common variations
                if (gloss === 'thankyou' || gloss === 'thank you') {
                    wordToVideos.set('thanks', videos);
                    wordToVideos.set('thank', videos);
                }
            }
            console.log(`Mapped ${wordToVideos.size} words to videos`);
        } else {
            console.log('WLASL dataset not found at:', wlaslPath);
        }
    } catch (err) {
        console.error('Error loading WLASL dataset:', err.message);
    }
}

loadWLASLDataset();

// Fuzzy matching function
function findBestMatch(word, threshold = 0.6) {
    const cleanWord = word.toLowerCase().replace(/[^a-z]/g, '');

    // Exact match
    if (wordToVideos.has(cleanWord)) {
        // Find a video that actually exists
        const videos = wordToVideos.get(cleanWord);
        for (const video of videos) {
            if (videoExists(video.videoId)) {
                return { word: cleanWord, match: 1.0, video: video };
            }
        }
        // If no video exists, try partial match
    }

    // Partial match (word contains or is contained)
    for (const gloss of allGlosses) {
        if (gloss.includes(cleanWord) || cleanWord.includes(gloss)) {
            const videos = wordToVideos.get(gloss);
            for (const video of videos) {
                if (videoExists(video.videoId)) {
                    return { word: gloss, match: 0.8, video: video };
                }
            }
        }
    }

    // Levenshtein-based fuzzy match for short words
    if (cleanWord.length >= 3) {
        let bestMatch = null;
        let bestScore = 0;

        for (const gloss of allGlosses) {
            const score = calculateSimilarity(cleanWord, gloss);
            if (score > bestScore && score >= threshold) {
                const videos = wordToVideos.get(gloss);
                for (const video of videos) {
                    if (videoExists(video.videoId)) {
                        bestScore = score;
                        bestMatch = { word: gloss, match: score, video: video };
                        break;
                    }
                }
            }
        }

        if (bestMatch) {
            return bestMatch;
        }
    }

    return null;
}

function videoExists(videoId) {
    const videoPath = path.join(archivePath, 'videos', `${String(videoId).padStart(5, '0')}.mp4`);
    return fs.existsSync(videoPath);
}

function calculateSimilarity(str1, str2) {
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;

    if (longer.length === 0) return 1.0;

    const costs = [];
    for (let i = 0; i <= shorter.length; i++) {
        let lastValue = i;
        for (let j = 0; j <= longer.length; j++) {
            if (i === 0) {
                costs[j] = j;
            } else if (j > 0) {
                let newValue = costs[j - 1];
                if (shorter.charAt(i - 1) !== longer.charAt(j - 1)) {
                    newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
                }
                costs[j - 1] = lastValue;
                lastValue = newValue;
            }
        }
        if (i > 0) costs[longer.length] = lastValue;
    }

    return (longer.length - costs[longer.length]) / longer.length;
}

// Finger-spelling alphabet (for words not in dataset)
const ALPHABET = {
    'a': 'A', 'b': 'B', 'c': 'C', 'd': 'D', 'e': 'E',
    'f': 'F', 'g': 'G', 'h': 'H', 'i': 'I', 'j': 'J',
    'k': 'K', 'l': 'L', 'm': 'M', 'n': 'N', 'o': 'O',
    'p': 'P', 'q': 'Q', 'r': 'R', 's': 'S', 't': 'T',
    'u': 'U', 'v': 'V', 'w': 'W', 'x': 'X', 'y': 'Y', 'z': 'Z'
};

// Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'index.html'));
});

app.get('/api/check-config', (req, res) => {
    res.json({ gemini_configured: Boolean(GEMINI_API_KEY), dataset_loaded: wordToVideos.size > 0 });
});

app.get('/api/words', (req, res) => {
    // Return available words in the dataset
    res.json({ words: allGlosses.slice(0, 100), total: allGlosses.length });
});

// Load Tamil-English dictionary from downloaded dataset
let TAMIL_ENGLISH_DICT = {};
try {
    const dictPath = path.join(__dirname, 'tamil_english_dict.json');
    if (fs.existsSync(dictPath)) {
        TAMIL_ENGLISH_DICT = JSON.parse(fs.readFileSync(dictPath, 'utf8'));
        console.log(`Loaded ${Object.keys(TAMIL_ENGLISH_DICT).length} Tamil-English pairs from dataset`);
    }
} catch (err) {
    console.log('Could not load Tamil dictionary:', err.message);
}

// Romanized Tamil to English dictionary (for transliterated Tamil text)
const ROMANIZED_TAMIL_DICT = {
    // Greetings
    'vanakkam': 'hello',
    'namaste': 'hello',
    'vanakkam': 'welcome',
    'nanri': 'thanks',
    'nandri': 'thank you',
    'sorry': 'sorry',
    'galat': 'wrong',
    'sari': 'okay',
    'ok': 'okay',

    // Pronouns
    'naan': 'I',
    'neengal': 'you',
    'unn': 'you',
    'avaru': 'he/she/they',
    'ivan': 'this',
    'avan': 'that',
    'ennai': 'me',
    'ungai': 'yours',
    'unggal': 'your',

    // Verbs
    'vanthu': 'came',
    'vanga': 'come',
    'po': 'go',
    'pogen': 'will go',
    'saptun': 'tell',
    'paathu': 'saw',
    'paathen': 'I saw',
    'kettu': 'heard',
    'sonnu': 'said',
    'sollu': 'say',
    'pannu': 'do',
    'panne': 'doing',
    'seyyu': 'do/make',
    'translate': 'translate',
    'translation': 'translation',
    'language': 'language',
    'lab': 'language',
    'tamil': 'tamil',
    'english': 'english',
    'to': 'to',

    // Words
    'enna': 'what',
    'ennu': 'what',
    'yaaru': 'who',
    'yaav': 'where',
    'eppadi': 'how',
    'evano': 'how many',
    'muthal': 'first',

    // Adjectives
    'nalla': 'good',
    'nalathu': 'good',
    'ketta': 'bad',
    'shanthi': 'peace',
    'santhi': 'peace',
    'mandham': 'sweet',
    'karuthu': 'problem',

    // States (CRITICAL for "I am good", "How are you")
    'irukku': 'am',
    'irukk': 'am',
    'iruppen': 'I am',
    'irukken': 'I am',
    'irukke': 'you are',
    'irunnu': 'was',
    'illai': 'no/not',
    'undu': 'there is',
    'kku': 'is',
    'ne': 'is',
    'ae': 'is',
    'en': 'is',

    // Common phrases - exact matches take priority
    'naan nalla irukken': 'I am good',
    'naan nalla irukku': 'I am good',
    'naan nalla iruppen': 'I am good',
    'naan nalla irukkane': 'I am good',
    'naan nalla': 'I am good',
    'neengal eppadi irukke': 'how are you',
    'eppadi irukke': 'how are you',
    'eppadi irukkra': 'how are you',
    'epdi irukke': 'how are you',
    'vanakkam how are you': 'hello how are you',
    'tamil lab translate panne': 'translate to tamil',
    'enna pandringa': 'what are you doing',
    'enna pannuringa': 'what are you doing',

    // Numbers
    'onnu': 'one',
    'rendu': 'two',
    'moonnu': 'three',
    'naalu': 'four',
    'aidu': 'five',
    'aru': 'six',
    'ezhu': 'eight',
    'ettu': 'eight',
    'onpathu': 'ten',

    // Time & Common
    'naal': 'day',
    'kai': 'hand',
    'mukham': 'face',
    'veedu': 'house',
    'null': 'eat',
    'tin': 'eat',
    'drink': 'drink',
    'tea': 'tea',
    'coffee': 'coffee',
    'water': 'water',
    'neer': 'water',
    'food': 'food',
    'sappadu': 'food'
};

// Simple dictionary for common phrases (fallback when API quota exceeded)
const TRANSLATION_DICT = {
    'es': {
        'hola': 'hello', 'hello': 'hola',
        'mundo': 'world', 'world': 'mundo',
        'como': 'how', 'estas': 'are', 'estas?': 'are you?',
        'buenos': 'good', 'dias': 'day', 'buenos dias': 'good morning',
        'adios': 'goodbye', 'bye': 'adios',
        'gracias': 'thank you', 'thank': 'gracias',
        'por': 'for', 'favor': 'please',
        'si': 'yes', 'no': 'no',
        'agua': 'water', 'food': 'comida', 'comida': 'food',
        'casa': 'house', 'casa': 'home',
        'trabajo': 'work', 'escuela': 'school',
        'amor': 'love', 'amigo': 'friend',
        'tiempo': 'time', 'dinero': 'money'
    },
    'fr': {
        'bonjour': 'hello', 'hello': 'bonjour',
        'monde': 'world', 'world': 'monde',
        'comment': 'how', 'allez': 'are', 'vous': 'you',
        'merci': 'thank you',
        'oui': 'yes', 'non': 'no',
        'eau': 'water', 'nourriture': 'food',
        'maison': 'home', 'travail': 'work'
    },
    'de': {
        'hallo': 'hello', 'hello': 'hallo',
        'welt': 'world', 'world': 'welt',
        'wie': 'how', 'geht': 'are',
        'danke': 'thank you',
        'ja': 'yes', 'nein': 'no',
        'wasser': 'water', 'essen': 'food',
        'haus': 'home', 'arbeit': 'work'
    },
    // Indian Languages
    'hi': {
        // Romanized - Common Words
        'namaste': 'hello', 'namaskar': 'hello', 'namastey': 'hello',
        'dhanyavad': 'thank you', 'shukriya': 'thank you', 'dhanyavadagi': 'thank you',
        'haan': 'yes', 'nahi': 'no', 'nahin': 'no', 'ji': 'yes',
        'kaise': 'how', 'kaun': 'who', 'kya': 'what', 'kaha': 'where', 'kab': 'when', 'kyun': 'why', 'kitna': 'how much',
        'pani': 'water', 'khana': 'food', 'bhojan': 'food', 'doodh': 'milk', 'chaai': 'tea',
        'ghar': 'home', 'kam': 'work', 'school': 'school', 'office': 'office',
        'pyar': 'love', 'dost': 'friend', 'baccha': 'child', 'ladka': 'boy', 'ladki': 'girl',
        'samay': 'time', 'paisa': 'money', 'rupees': 'rupees',
        'achha': 'good', 'bura': 'bad', 'accha': 'good', 'bahut': 'very', 'zyada': 'more', 'kam': 'less',
        'subah': 'morning', 'raat': 'night', 'dopahar': 'afternoon', 'shaam': 'evening',
        'dukan': 'shop', 'bazaar': 'market', 'hotel': 'hotel', 'restaurant': 'restaurant',
        'doctor': 'doctor', 'hospital': 'hospital', 'medicine': 'medicine',
        'bus': 'bus', 'train': 'train', 'gaadi': 'car', 'cycle': 'cycle',
        'maa': 'mother', 'papa': 'father', 'baap': 'father', 'behen': 'sister', 'bhai': 'brother',
        'beta': 'son', 'beti': 'daughter', 'wife': 'wife', 'husband': 'husband',
        '病人': 'patient', 'bimar': 'sick', 'thik': 'fine', 'theek': 'okay',
        // Hindi Script
        'नमस्ते': 'hello', 'नमस्कार': 'hello',
        'धन्यवाद': 'thank you', 'शुक्रिया': 'thank you',
        'हाँ': 'yes', 'नहीं': 'no',
        'कैसे': 'how', 'कौन': 'who', 'क्या': 'what', 'कहाँ': 'where', 'कब': 'when', 'क्यों': 'why',
        'पानी': 'water', 'खाना': 'food', 'दूध': 'milk', 'चाय': 'tea',
        'घर': 'home', 'काम': 'work', 'स्कूल': 'school',
        'प्यार': 'love', 'दोस्त': 'friend', 'बच्चा': 'child',
        'समय': 'time', 'पैसा': 'money',
        'अच्छा': 'good', 'बुरा': 'bad', 'बहुत': 'very',
        'सुबह': 'morning', 'रात': 'night', 'शाम': 'evening',
        'दुकान': 'shop', 'बाज़ार': 'market',
        'माँ': 'mother', 'पापा': 'father', 'भाई': 'brother', 'बहन': 'sister'
    },
    'ta': {
        // Romanized - Common Words
        'vanakkam': 'hello', 'namaste': 'hello', 'vanakkam': 'hello',
        'nandri': 'thank you', 'thank you': 'nandri', 'nanri': 'thank you',
        'saamy': 'yes', 'illai': 'no', 'oh': 'yes',
        'enna': 'what', 'yaar': 'who', 'epdi': 'how', 'evlo': 'how much',
        'neer': 'water', 'sappadu': 'food', 'paal': 'milk', 'tea': 'tea',
        'veedu': 'home', 'vellam': 'work', 'school': 'school', 'office': 'office',
        'love': 'love', 'sorgam': 'friend', 'payan': 'child',
        'vanam': 'time', 'panam': 'money', 'rupees': 'rupees',
        'nalla': 'good', 'mela': 'bad', 'romba': 'very',
        'malaru': 'morning', 'raatri': 'night', 'madhiyam': 'afternoon',
        'kadai': 'shop', 'sanda': 'market',
        'amma': 'mother', 'appa': 'father', 'anna': 'brother', 'akka': 'sister',
        'mappillai': 'son', 'magal': 'daughter', 'wife': 'wife', 'husband': 'husband',
        // Tamil Script
        'வணக்கம்': 'hello', 'வநக்கம்': 'hello',
        'நன்றி': 'thank you',
        'சம்மா': 'yes', 'இல்லை': 'no',
        'என்ன': 'what', 'எப்படி': 'how',
        'நீர்': 'water', 'உணவு': 'food', 'பால்': 'milk', 'தேநீ': 'tea',
        'வீடு': 'home', 'வேலை': 'work', 'பள்ளி': 'school',
        'காதல்': 'love', 'தோழன்': 'friend',
        'காலை': 'morning', 'இரவு': 'night',
        'கடை': 'shop', 'சந்தை': 'market',
        'அம்மா': 'mother', 'அப்பா': 'father', 'அண்ணா': 'brother'
    },
    'te': {
        // Romanized
        'namaste': 'hello', 'namaskaram': 'hello',
        'dhanyavadalu': 'thank you', 'kramalu': 'thank you',
        'leh': 'yes', 'kada': 'no',
        'emiti': 'what', 'evaru': 'who', 'ela': 'how',
        'neellu': 'water', 'bhojanam': 'food',
        'veedu': 'home', 'kaaryam': 'work',
        // Telugu Script
        'నమస్కారం': 'hello', 'నమస్కాత': 'hello',
        'ధన్యవాదాలు': 'thank you',
        'అవు': 'yes', 'కాదు': 'no',
        'ఏం': 'what', 'ఎలా': 'how',
        'నీరు': 'water', 'ఆహారం': 'food',
        'ఇల్లు': 'home', 'పని': 'work'
    },
    'bn': {
        // Romanized
        'namaskar': 'hello', 'namaste': 'hello',
        'dhonnobad': 'thank you', 'shukriya': 'thank you',
        'ha': 'yes', 'na': 'no',
        'ki': 'what', 'ke': 'who', 'kemon': 'how',
        'pani': 'water', 'khana': 'food',
        'bari': 'home', 'kam': 'work',
        // Bengali Script
        'নমস্কার': 'hello', 'নমস্কাত': 'hello',
        'ধন্যবাদ': 'thank you',
        'হ্যাঁ': 'yes', 'না': 'no',
        'কি': 'what', 'কেমন': 'how',
        'পানি': 'water', 'খাবার': 'food',
        'বাড়ি': 'home', 'কাজ': 'work'
    },
    'kn': {
        // Romanized
        'namaste': 'hello', 'shubha': 'good',
        'dhanyavagalu': 'thank you',
        'hawu': 'yes', 'illu': 'no',
        'yenu': 'what', 'yavu': 'who', 'heli': 'how',
        'neeru': 'water', 'oharu': 'food',
        'mane': 'home', 'kelasa': 'work',
        // Kannada Script
        'ನಮಸ್ಕಾರ': 'hello', 'ನಮಸ್ತೇ': 'hello',
        'ಧನ್ಯವಾದಗಳು': 'thank you',
        'ಹೌದು': 'yes', 'ಇಲ್ಲ': 'no',
        'ಏನು': 'what', 'ಹೇಗೆ': 'how',
        'ನೀರು': 'water', 'ಆಹಾರ': 'food',
        'ಮನೆ': 'home', 'ಕೆಲಸ': 'work'
    },
    'ml': {
        // Romanized
        'namaste': 'hello', 'namaskaaram': 'hello',
        'nandri': 'thank you',
        'aa': 'yes', 'alla': 'no',
        'ente': 'what', 'yaan': 'who', 'enth': 'how',
        'vellam': 'water', 'bhakshanam': 'food',
        'veedu': 'home', 'velai': 'work',
        // Malayalam Script
        'നമസ്കാരം': 'hello', 'നമസ്കാരം': 'hello',
        'നന്ദിരി': 'thank you',
        'അം': 'yes', 'ഇല്ല': 'no',
        'എന്ത്': 'what', 'എങ്ങനെ': 'how',
        'വെള്ളം': 'water', 'ഭക്ഷണം': 'food',
        'വീട്': 'home', 'ജോലി': 'work'
    },
    'mr': {
        // Romanized
        'namaskar': 'hello', 'namaste': 'hello',
        'dhanyavad': 'thank you',
        'ha': 'yes', 'naahi': 'no',
        'kay': 'what', 'ka': 'who', 'kasa': 'how',
        'pani': 'water', 'khana': 'food',
        'ghar': 'home', 'kam': 'work',
        // Marathi Script
        'नमस्कार': 'hello',
        'धन्यवाद': 'thank you',
        'होय': 'yes', 'नाही': 'no',
        'काय': 'what', 'कसा': 'how',
        'पाणी': 'water', 'खाणे': 'food',
        'घर': 'home', 'काम': 'work'
    },
    'gu': {
        // Romanized
        'namaste': 'hello', 'namaskar': 'hello',
        'dhanyavad': 'thank you',
        'ha': 'yes', 'na': 'no',
        'ke': 'what', 'koine': 'who', 'kem': 'how',
        'pani': 'water', 'khana': 'food',
        'ghar': 'home', 'kam': 'work',
        // Gujarati Script
        'નમસ્તે': 'hello', 'નમસ્કાર': 'hello',
        'ધન્યવાદ': 'thank you',
        'હા': 'yes', 'ના': 'no',
        'શું': 'what', 'કેવી': 'how',
        'પાણી': 'water', 'ખાણું': 'food',
        'ઘર': 'home', 'કામ': 'work'
    }
};

// Simple language detection based on Unicode ranges AND romanized text patterns
function detectLanguage(text) {
    // Tamil Unicode range: U+0B80 to U+0BFF
    const tamilRegex = /[\u0B80-\u0BFF]/;
    // Hindi/Marathi Unicode range: U+0900 to U+097F
    const hindiRegex = /[\u0900-\u097F]/;
    // Telugu Unicode range: U+0C00 to U+0C7F
    const teluguRegex = /[\u0C00-\u0C7F]/;
    // Bengali Unicode range: U+0980 to U+09FF
    const bengaliRegex = /[\u0980-\u09FF]/;
    // Malayalam Unicode range: U+0D00 to U+0D7F
    const malayalamRegex = /[\u0D00-\u0D7F]/;
    // Kannada Unicode range: U+0C80 to U+0CFF
    const kannadaRegex = /[\u0C80-\u0CFF]/;
    // Gujarati Unicode range: U+0A80 to U+0AFF
    const gujaratiRegex = /[\u0A80-\u0AFF]/;

    if (tamilRegex.test(text)) return 'ta';
    if (hindiRegex.test(text)) return 'hi';
    if (teluguRegex.test(text)) return 'te';
    if (bengaliRegex.test(text)) return 'bn';
    if (malayalamRegex.test(text)) return 'ml';
    if (kannadaRegex.test(text)) return 'kn';
    if (gujaratiRegex.test(text)) return 'gu';

    // Check for Latin characters (English)
    if (/^[a-zA-Z\s]+$/.test(text)) {
        // Check for common romanized Tamil/Hindi words
        const lowerText = text.toLowerCase();
        // Common Tamil words in romanized script (only distinct Tamil words, not English)
        const tamilWords = ['vanakkam', 'namaste', 'enn', 'naan', 'unn', 'vanga', 'po', 'va', 'irunnu', 'irukku', 'irukk', 'nalla', 'irukken', 'irukke', 'iruppen', 'irukkane', 'pannu', 'panne', 'lab', 'enna', 'epdi', 'eppadi', 'nandri', 'nanri', 'sari', 'neengal', 'avaru', 'ivan', 'avan', 'kettu', 'sonnu', 'paathu', 'pogen', 'veedu', 'neer', 'paal', 'null', 'sappadu'];
        // Common Hindi words (only distinct words that don't appear in English)
        const hindiWords = ['kya', 'kaise', 'kahan', 'kab', 'kaun', 'yeh', 'woh', 'hai', 'main', 'tum', 'hum'];

        for (const word of tamilWords) {
            if (lowerText.includes(word)) return 'ta';
        }
        for (const word of hindiWords) {
            if (lowerText.includes(word)) return 'hi';
        }
        return 'en';
    }

    return 'unknown';
}

app.post('/api/translate', async (req, res) => {
    try {
        const { text, language } = req.body;

        if (!text) {
            return res.status(400).json({ error: 'No text provided' });
        }

        let translated = text;
        let detectedLang = language || 'en';
        let translationMethod = 'none';

        // If language is 'auto', detect it
        if (language === 'auto' || !language) {
            detectedLang = detectLanguage(text);
            console.log(`Auto-detected language: ${detectedLang} for text: ${text.substring(0, 30)}`);
        } else {
            detectedLang = language;
        }

        // Check if it's English
        const isEnglish = detectedLang === 'en' || detectedLang === 'en-US' || detectedLang === 'en-GB';

        // If user specified a non-English language, always try to translate
        if (!isEnglish && detectedLang !== 'auto' && detectedLang !== 'unknown') {

            // FIRST: Try Gemini API (best quality)
            if (translationApiAvailable && translationModel) {
                try {
                    const geminiResult = await translateWithGemini(text, detectedLang);
                    if (geminiResult && geminiResult !== text && /^[a-zA-Z\s]+$/.test(geminiResult)) {
                        translated = geminiResult;
                        translationMethod = 'gemini';
                        console.log('Gemini translation:', translated);
                    }
                } catch (geminiError) {
                    console.log('Gemini translation error:', geminiError.message);
                }
            }

            // SECOND: Try MyMemory API if Gemini didn't work
            if (translated === text) {
                try {
                    const myMemoryResult = await translateWithMyMemory(text, detectedLang);
                    if (myMemoryResult && myMemoryResult !== text) {
                        translated = myMemoryResult;
                        translationMethod = 'mymemory';
                        console.log('MyMemory translation:', translated);
                    }
                } catch (myMemoryError) {
                    console.log('MyMemory translation error:', myMemoryError.message);
                }
            }

            // THIRD: Try Romanized Tamil dictionary as fallback
            if (detectedLang === 'ta' && translated === text && Object.keys(ROMANIZED_TAMIL_DICT).length > 0) {
                const lowerText = text.toLowerCase();
                if (ROMANIZED_TAMIL_DICT[lowerText]) {
                    translated = ROMANIZED_TAMIL_DICT[lowerText];
                    translationMethod = 'romanized-tamil';
                } else {
                    const words = text.toLowerCase().split(/\s+/);
                    const translatedWords = words.map(word => {
                        return ROMANIZED_TAMIL_DICT[word] || word;
                    });
                    translated = translatedWords.join(' ');
                    if (translated !== text) {
                        translationMethod = 'romanized-tamil';
                    }
                }
            }

            // FOURTH: Try Tamil-English dataset as last resort
            if (detectedLang === 'ta' && translated === text && Object.keys(TAMIL_ENGLISH_DICT).length > 0) {
                const words = text.split(/\s+/);
                const translatedWords = words.map(word => {
                    if (TAMIL_ENGLISH_DICT[word]) {
                        return TAMIL_ENGLISH_DICT[word];
                    }
                    if (TAMIL_ENGLISH_DICT[word.toLowerCase()]) {
                        return TAMIL_ENGLISH_DICT[word.toLowerCase()];
                    }
                    return word;
                });
                translated = translatedWords.join(' ');
                if (translated !== text) {
                    translationMethod = 'tamil-dataset';
                }
            }
        }

        const note = translationMethod === 'none' && !isEnglish && detectedLang !== 'auto'
            ? 'Translation unavailable - showing original'
            : (translationMethod === 'gemini' ? 'Translated with AI' :
               translationMethod === 'mymemory' ? 'Translated with API' :
               translationMethod === 'tamil-dataset' ? 'Using Tamil dataset' : '');

        res.json({
            original: text,
            translated: translated,
            detectedLanguage: detectedLang,
            translationMethod: translationMethod,
            note: note
        });

    } catch (error) {
        console.error('Translation error:', error);
        res.status(500).json({ error: `Translation failed: ${error.message}` });
    }
});

app.post('/api/signs', (req, res) => {
    try {
        const { words } = req.body;

        if (!words || !Array.isArray(words)) {
            return res.status(400).json({ error: 'No words provided' });
        }

        const signs = [];
        let matchedCount = 0;
        let fallbackCount = 0;

        for (const word of words) {
            const cleanWord = word.toLowerCase().replace(/[^a-z]/g, '');

            if (!cleanWord) continue;

            // Try to find video in dataset
            let matched = findBestMatch(cleanWord, 0.5);

            if (matched && matched.video) {
                signs.push({
                    word: word,
                    sign: matched.video.url,
                    videoId: matched.video.videoId,
                    type: 'video',
                    matchedWord: matched.word,
                    confidence: matched.match,
                    availableVariations: wordToVideos.get(matched.word)?.length || 0
                });
                matchedCount++;
            } else {
                // Fallback to finger-spelling
                for (const char of cleanWord) {
                    if (ALPHABET[char]) {
                        signs.push({
                            word: char,
                            sign: `/static/images/alphabet/${char.toUpperCase()}.png`,
                            type: 'spell',
                            letter: char.toUpperCase()
                        });
                        fallbackCount++;
                    }
                }
            }
        }

        // Build sequence array with video URLs
        const videoSequence = signs
            .filter(s => s.type === 'video')
            .map(s => ({
                url: s.sign,
                word: s.word,
                videoId: s.videoId
            }));

        res.json({
            signs,
            videoSequence,
            stats: {
                matched: matchedCount,
                fingerSpelled: fallbackCount,
                total: signs.length,
                videoCount: videoSequence.length
            }
        });

    } catch (error) {
        console.error('Signs error:', error);
        res.status(500).json({ error: `Failed to get signs: ${error.message}` });
    }
});

// ============ User Management System ============

// Admin credentials
const ADMIN_EMAILS = ['rithika.r2023@vitstudent.ac.in', 'vgsridhar@vit.ac.in'];

// In-memory user storage (persists to JSON file)
const DATA_FILE = path.join(__dirname, 'users.json');

let users = [];
let currentUserId = 1;

// Load users from file
function loadUsers() {
    try {
        if (fs.existsSync(DATA_FILE)) {
            const data = fs.readFileSync(DATA_FILE, 'utf8');
            const parsed = JSON.parse(data);
            users = parsed.users || [];
            currentUserId = parsed.currentUserId || 1;
            console.log(`Loaded ${users.length} users`);
        }
    } catch (err) {
        console.log('Could not load users:', err.message);
    }
}

// Save users to file
function saveUsers() {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify({ users, currentUserId }, null, 2));
    } catch (err) {
        console.error('Error saving users:', err.message);
    }
}

loadUsers();

// User model helpers
function createUser(email, password, name) {
    const user = {
        id: currentUserId++,
        email: email.toLowerCase(),
        password: password, // In production, hash this!
        name: name,
        createdAt: new Date().toISOString(),
        trialRemaining: 5,
        trialUsed: 0,
        subscriptionStatus: 'free', // 'free', 'trial', 'subscribed'
        lastUsed: null,
        isAdmin: ADMIN_EMAILS.includes(email.toLowerCase())
    };
    users.push(user);
    saveUsers();
    return user;
}

function findUserByEmail(email) {
    return users.find(u => u.email === email.toLowerCase());
}

function findUserById(id) {
    return users.find(u => u.id === id);
}

// ============ Auth Routes ============

// Register new user
app.post('/api/register', (req, res) => {
    try {
        const { email, password, name } = req.body;

        if (!email || !password || !name) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        if (findUserByEmail(email)) {
            return res.status(400).json({ error: 'Email already registered' });
        }

        const user = createUser(email, password, name);

        res.json({
            success: true,
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
                trialRemaining: user.trialRemaining,
                subscriptionStatus: user.subscriptionStatus,
                isAdmin: user.isAdmin
            }
        });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Registration failed' });
    }
});

// User login
app.post('/api/login', (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password required' });
        }

        const user = findUserByEmail(email);

        if (!user || user.password !== password) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        res.json({
            success: true,
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
                trialRemaining: user.trialRemaining,
                subscriptionStatus: user.subscriptionStatus,
                isAdmin: user.isAdmin
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Login failed' });
    }
});

// Admin login with audio verification
app.post('/api/admin/login', (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password required' });
        }

        // Check if admin
        if (!ADMIN_EMAILS.includes(email.toLowerCase())) {
            return res.status(403).json({ error: 'Not an admin email' });
        }

        const user = findUserByEmail(email);

        if (!user || user.password !== password) {
            return res.status(401).json({ error: 'Invalid admin credentials' });
        }

        // Direct login - no audio verification needed
        res.json({
            success: true,
            admin: {
                id: user.id,
                email: user.email,
                name: user.name,
                isAdmin: true
            }
        });
    } catch (error) {
        console.error('Admin login error:', error);
        res.status(500).json({ error: 'Admin login failed' });
    }
});

// Verify audio (for admin login)
app.post('/api/admin/verify-audio', (req, res) => {
    try {
        const { email, spokenEmail } = req.body;

        // Simple verification - spoken email should match
        const spokenLower = spokenEmail.toLowerCase().replace(/\s+/g, '');
        const emailLower = email.toLowerCase().replace(/\s+/g, '');

        // Allow some variation
        const isMatch = spokenLower.includes(emailLower.split('@')[0]) ||
                       emailLower.split('@')[0].includes(spokenLower);

        if (isMatch) {
            const user = findUserByEmail(email);
            res.json({
                success: true,
                verified: true,
                admin: {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    isAdmin: true
                }
            });
        } else {
            res.json({
                success: false,
                verified: false,
                error: 'Audio verification failed'
            });
        }
    } catch (error) {
        console.error('Audio verification error:', error);
        res.status(500).json({ error: 'Verification failed' });
    }
});

// Get all users (admin only)
app.get('/api/admin/users', (req, res) => {
    try {
        const adminEmail = req.headers['x-admin-email'];

        if (!adminEmail || !ADMIN_EMAILS.includes(adminEmail.toLowerCase())) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        const userList = users.map(u => ({
            id: u.id,
            email: u.email,
            name: u.name,
            createdAt: u.createdAt,
            trialRemaining: u.trialRemaining,
            trialUsed: u.trialUsed,
            subscriptionStatus: u.subscriptionStatus,
            lastUsed: u.lastUsed,
            isAdmin: u.isAdmin
        }));

        // Stats
        const stats = {
            total: users.length,
            trial: users.filter(u => u.trialRemaining > 0 && u.subscriptionStatus !== 'subscribed').length,
            subscribed: users.filter(u => u.subscriptionStatus === 'subscribed').length,
            active: users.filter(u => u.lastUsed && (Date.now() - new Date(u.lastUsed).getTime()) < 7 * 24 * 60 * 60 * 1000).length
        };

        res.json({ users: userList, stats });
    } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ error: 'Failed to get users' });
    }
});

// Reset trial for user (admin)
app.post('/api/admin/reset-trial', (req, res) => {
    try {
        const adminEmail = req.headers['x-admin-email'];
        const { userId } = req.body;

        if (!adminEmail || !ADMIN_EMAILS.includes(adminEmail.toLowerCase())) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        const user = findUserById(userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        user.trialRemaining = 3;
        user.trialUsed = 0;
        saveUsers();

        res.json({ success: true, user: { id: user.id, trialRemaining: user.trialRemaining } });
    } catch (error) {
        console.error('Reset trial error:', error);
        res.status(500).json({ error: 'Failed to reset trial' });
    }
});

// Delete user (admin)
app.delete('/api/admin/users/:id', (req, res) => {
    try {
        const adminEmail = req.headers['x-admin-email'];
        const userId = parseInt(req.params.id);

        if (!adminEmail || !ADMIN_EMAILS.includes(adminEmail.toLowerCase())) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        const index = users.findIndex(u => u.id === userId);
        if (index === -1) {
            return res.status(404).json({ error: 'User not found' });
        }

        const deleted = users.splice(index, 1)[0];
        saveUsers();

        res.json({ success: true, deleted: deleted.email });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ error: 'Failed to delete user' });
    }
});

// Verify subscription status
app.post('/api/verify-subscription', (req, res) => {
    try {
        const { userId } = req.body;
        const user = findUserById(userId);

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({
            hasAccess: user.subscriptionStatus === 'subscribed' || user.trialRemaining > 0,
            trialRemaining: user.trialRemaining,
            subscriptionStatus: user.subscriptionStatus
        });
    } catch (error) {
        console.error('Verify subscription error:', error);
        res.status(500).json({ error: 'Verification failed' });
    }
});

// Use trial (decrement)
app.post('/api/use-trial', (req, res) => {
    try {
        const { userId } = req.body;
        const user = findUserById(userId);

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Check if already subscribed
        if (user.subscriptionStatus === 'subscribed') {
            return res.json({
                success: true,
                trialRemaining: 'unlimited',
                message: 'Subscribed user'
            });
        }

        // Use trial
        if (user.trialRemaining > 0) {
            user.trialRemaining--;
            user.trialUsed++;
            user.lastUsed = new Date().toISOString();
            saveUsers();
        }

        res.json({
            success: true,
            trialRemaining: user.trialRemaining,
            needsSubscription: user.trialRemaining === 0 && user.subscriptionStatus !== 'subscribed'
        });
    } catch (error) {
        console.error('Use trial error:', error);
        res.status(500).json({ error: 'Failed to use trial' });
    }
});

// Subscribe (simulated payment gateway)
app.post('/api/subscribe', (req, res) => {
    try {
        const { userId, plan, paymentMethod, cardNumber, expiry, cvv } = req.body;
        const user = findUserById(userId);

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Simulate payment validation
        if (!paymentMethod || !cardNumber || !expiry || !cvv) {
            return res.status(400).json({ error: 'Payment details required' });
        }

        // Validate card number (basic check)
        const cardNum = cardNumber.replace(/\s/g, '');
        if (cardNum.length < 13 || cardNum.length > 19) {
            return res.status(400).json({ error: 'Invalid card number' });
        }

        // Simulate payment processing (1-2 second delay in real scenario)
        const plans = {
            'basic': { price: 299, name: 'Basic Plan' },
            'premium': { price: 499, name: 'Premium Plan' },
            'annual': { price: 2999, name: 'Annual Plan' }
        };

        const selectedPlan = plans[plan] || plans['premium'];

        // Simulate successful payment
        const transactionId = 'TXN' + Date.now() + Math.random().toString(36).substr(2, 9).toUpperCase();
        const paymentId = 'PAY' + Date.now();

        // Update user subscription
        user.subscriptionStatus = 'subscribed';
        user.subscriptionPlan = plan || 'premium';
        user.subscriptionPrice = selectedPlan.price;
        user.paymentId = paymentId;
        user.transactionId = transactionId;
        user.subscribedAt = new Date().toISOString();
        user.lastUsed = new Date().toISOString();
        saveUsers();

        res.json({
            success: true,
            subscriptionStatus: 'subscribed',
            plan: plan || 'premium',
            planName: selectedPlan.name,
            price: selectedPlan.price,
            currency: 'INR',
            paymentId: paymentId,
            transactionId: transactionId,
            message: 'Payment successful! Subscription activated.'
        });
    } catch (error) {
        console.error('Subscribe error:', error);
        res.status(500).json({ error: 'Subscription failed' });
    }
});

// Get current user info
app.get('/api/user/:id', (req, res) => {
    try {
        const userId = parseInt(req.params.id);
        const user = findUserById(userId);

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({
            id: user.id,
            email: user.email,
            name: user.name,
            trialRemaining: user.trialRemaining,
            subscriptionStatus: user.subscriptionStatus,
            isAdmin: user.isAdmin,
            createdAt: user.createdAt
        });
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ error: 'Failed to get user' });
    }
});

// ============ End User Management ============

app.listen(PORT, () => {
    console.log(`Voice2Sign server running at http://localhost:${PORT}`);
    if (!GEMINI_API_KEY) {
        console.log('WARNING: GEMINI_API_KEY not set. Set it with: set GEMINI_API_KEY=your_key');
    }
});