const signals = {
  Chill: ['relax','calm','chill','soft','anxious','stress','sukoon','shaant','शांत','सुकून','आराम','slow','ambient','दमलो','थकलो','थक गया','हलके','हळू','ताण'],
  Energy: ['gym','run','workout','energy','party','dance','hype','upbeat','josh','जोश','डांस','motivated','उत्साह','धमाल'],
  Dream: ['night','rain','sleep','study','focus','dream','sad','romantic','quiet','lo-fi','raat','baarish','बारिश','नींद','पढ़ाई','उदास','पाऊस','झोप','अभ्यास']
};

function normalize(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase();
}

const languageNames = {
  hindi: /\bhindi\b|हिंदी|हिन्दी/,
  marathi: /\bmarathi\b|मराठी/,
  english: /\benglish\b|अंग्रेज़ी|इंग्रजी/
};

export function localMood(prompt) {
  const text = normalize(prompt);
  return Object.entries(signals)
    .map(([mood, phrases]) => [mood, phrases.filter(phrase => text.includes(phrase)).length])
    .sort((a, b) => b[1] - a[1]).find(([, score]) => score > 0)?.[0] ?? 'Explore';
}

export function moodMix(tracks, prompt, mood) {
  const normalized = normalize(prompt);
  const words = normalized.split(/[^\p{L}\p{N}\p{M}]+/u).filter(word => word.length > 2);
  const requestedLanguages = Object.values(languageNames).filter(pattern => pattern.test(normalized));
  return tracks.map((track, index) => {
    const tags = normalize([track.title, track.artist, track.album, track.genre, track.mood, track.language].join(' '));
    const genre = normalize(track.genre + ' ' + track.mood);
    const tagScore = words.filter(word => tags.includes(word)).length;
    const moodScore = normalize(track.mood) === normalize(mood) ? 8
      : (signals[mood] ?? []).some(word => genre.includes(word)) ? 3 : 0;
    const languageScore = requestedLanguages.some(pattern => pattern.test(normalize(track.language))) ? 12 : 0;
    return {index, score: languageScore + moodScore + tagScore};
  }).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 8).map(row => row.index);
}
