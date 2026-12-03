const signals = {
  Chill: ['relax','calm','chill','soft','anxious','stress','sukoon','shaant','शांत','सुकून','आराम','slow','ambient'],
  Energy: ['gym','run','workout','energy','party','dance','hype','upbeat','josh','जोश','डांस','motivated',' उत्साह'],
  Dream: ['night','rain','sleep','study','focus','dream','sad','romantic','quiet','lo-fi','raat','baarish','बारिश','नींद','पढ़ाई','उदास']
};

function normalize(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase();
}

export function localMood(prompt) {
  const text = normalize(prompt);
  return Object.entries(signals)
    .map(([mood, phrases]) => [mood, phrases.filter(phrase => text.includes(phrase)).length])
    .sort((a, b) => b[1] - a[1]).find(([, score]) => score > 0)?.[0] ?? 'Explore';
}

export function moodMix(tracks, prompt, mood) {
  const words = normalize(prompt).split(/[^\p{L}\p{N}\p{M}]+/u).filter(word => word.length > 2);
  return tracks.map((track, index) => {
    const tags = normalize([track.title, track.artist, track.album, track.genre, track.mood].join(' '));
    const genre = normalize(track.genre + ' ' + track.mood);
    const tagScore = words.filter(word => tags.includes(word)).length;
    const moodScore = normalize(track.mood) === normalize(mood) ? 8
      : (signals[mood] ?? []).some(word => genre.includes(word)) ? 3 : 0;
    return {index, score: moodScore + tagScore};
  }).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 8).map(row => row.index);
}
