const ratios = {portrait: 9/16, square: 1, feed: 4/5, landscape: 16/9};
const filters = {
  natural: 'brightness(1)',
  vivid: 'saturate(1.55) contrast(1.14)',
  warm: 'saturate(1.20) sepia(.14) contrast(1.04)',
  cool: 'sepia(.22) hue-rotate(159deg) saturate(1.14)',
  soft: 'contrast(.84) brightness(1.14) saturate(.82)',
  mono: 'grayscale(1) contrast(1.13)'
};

export function applyFrame(frame, video, edit, style) {
  frame.classList.toggle('editedFrame', Boolean(edit));
  if (!edit) {
    frame.removeAttribute('style');
    video.style.removeProperty('filter');
    return;
  }
  frame.style.setProperty('--frame-ratio', ratios[edit.ratio] ?? ratios.portrait);
  frame.style.setProperty('--frame-zoom', edit.zoom / 100);
  frame.style.setProperty('--frame-x', edit.x + '%');
  frame.style.setProperty('--frame-y', edit.y + '%');
  video.style.filter = `${filters[style] || filters.natural} brightness(${edit.light / 100}) saturate(${edit.colour / 100})`;
}

export function renderReelCaption(frame,video,edit,caption,offset=0){
  let text=frame.querySelector('.videoCaption');
  const time=video.currentTime-offset;
  const visible=caption&&Number.isFinite(edit?.text_start)&&time>=edit.text_start&&time<edit.text_end;
  if(!visible){if(text)text.hidden=true;return;}
  if(!text){
    text=document.createElement('span');text.className='videoCaption';text.setAttribute('aria-hidden','true');frame.append(text);
  }
  if(text.textContent!==caption)text.textContent=caption;
  text.hidden=false;
}

export function mountReelEditor({camera, bindSound, stopTunes, findSongs, previewSong}) {
  const get = id => document.getElementById(id);
  const form = get('composer'), video = get('preview');
  const start = get('trimStartRange'), end = get('trimEndRange'), playhead = get('editPosition');
  const play = get('playTrim'), audioFile = get('track'), cue = get('soundStart');
  const search = get('soundSearch'), results = get('soundResults'), searchStatus = get('soundSearchStatus');
  const sample = new Audio();
  const overlayText=get('reelOverlayText'), overlayOn=get('reelOverlayOn');
  const overlayStart=get('reelOverlayStart'), overlayEnd=get('reelOverlayEnd');
  const caption=get('caption');
  sample.preload = 'metadata';
  let file, videoUrl, audioUrl, selectedSound, page = 'capture', duration = 0, stopAt = 0;
  let ratio = 'portrait', style = 'natural';

  const clock = value => {
    const tenths = Math.floor(Math.max(0, value) * 10);
    return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10;
  };
  const trim = () => ({start: Number(start.value), end: Number(end.value)});
  const edit = () => ({
    ratio, zoom: Number(get('frameZoom').value), x: Number(get('frameX').value), y: Number(get('frameY').value),
    light: Number(get('toneLight').value), colour: Number(get('toneColour').value), sound_start: Number(cue.value),
    ...(overlayOn.checked?{text_start:Number(overlayStart.value),text_end:Number(overlayEnd.value)}:{})
  });
  let song, soundRequest = 0, searchRequest = 0, searchTimer, loadingSound = false;

  function updateFrame() {
    const settings = edit();
    applyFrame(video.parentElement, video, settings, style);
    get('zoomValue').value = (settings.zoom / 100).toFixed(2) + '×';
  }
  function show(stage) {
    page = stage;
    for (const [name, id] of Object.entries({capture:'capturePane', edit:'reelEditor', review:'reelReview', done:'reelDone'}))
      get(id).hidden = name !== stage;
    get('cameraStatus').textContent = '';
  }
  function tool(name) {
    for (const button of get('editTools').querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.tool === name));
    for (const panel of form.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== name;
    sample.pause();
    if (name === 'sound') queueSongSearch();
  }
  get('editTools').onclick = event => {
    const button = event.target.closest('[data-tool]');
    if (button) tool(button.dataset.tool);
  };
  function setRatio(next) {
    ratio = next;
    for (const group of ['frameRatios','captureRatios']) {
      for (const option of get(group).querySelectorAll('[data-ratio]'))
        option.setAttribute('aria-pressed',String(option.dataset.ratio===ratio));
    }
    camera.setFrame(ratios[ratio],ratio);
    updateFrame();
  }
  for (const group of ['frameRatios','captureRatios']) get(group).onclick = event => {
    const button = event.target.closest('[data-ratio]');
    if (button) setRatio(button.dataset.ratio);
  };
  get('reelStyles').onclick = event => {
    const button = event.target.closest('[data-style]');
    if (!button) return;
    style = button.dataset.style;
    for (const option of get('reelStyles').querySelectorAll('button')) option.setAttribute('aria-pressed', String(option === button));
    updateFrame();
  };
  for (const id of ['frameZoom','frameX','frameY','toneLight','toneColour']) get(id).oninput = updateFrame;

  function pause() {
    video.pause();
    sample.pause();
  }
  function syncAudio() {
    bindSound(video, selectedSound, {soundStart: Number(cue.value), videoStart: Number(start.value)});
  }
  function updateExcerpt() {
    const ready = Boolean(selectedSound) && Number.isFinite(sample.duration) && sample.duration > 0;
    const length = Math.max(.5, Number(end.value) - Number(start.value));
    cue.max = ready ? String(Math.max(0, Math.min(36000, Math.floor((sample.duration - length)*100)/100))) : '0';
    cue.disabled = !ready || Number(cue.max) === 0;
    get('playExcerpt').disabled = !ready;
    get('excerptWindow').value = ready ? clock(Number(cue.value)) + ' – ' + clock(Math.min(sample.duration, Number(cue.value)+length)) : '';
    get('excerptSelection').style.left = ready ? (Number(cue.value)*100/sample.duration) + '%' : '0';
    get('excerptSelection').style.width = ready ? Math.min(100, length*100/sample.duration) + '%' : '0';
    get('soundStatus').textContent = ready && sample.duration < length ? 'This track ends before the clip does.' : '';
    syncAudio();
  }
  function loadSound(src) {
    pause();
    sample.removeAttribute('src');
    sample.load();
    selectedSound = src || '';
    cue.value = '0';
    get('songExcerpt').hidden = !selectedSound;
    if (selectedSound) sample.src = selectedSound;
    updateExcerpt();
  }
  function soundLabel(text, removable) {
    get('selectedSoundLabel').textContent = text;
    get('clearReelSound').hidden = !removable;
  }
  function clearSound() {
    soundRequest++;
    loadingSound = false;
    song = null;
    audioFile.value = '';
    URL.revokeObjectURL(audioUrl);
    audioUrl = '';
    loadSound('');
    soundLabel('Original audio',false);
    markSong();
  }
  function markSong() {
    for (const button of results.querySelectorAll('button'))
      button.setAttribute('aria-pressed',String(button.dataset.trackId===song?.id));
  }
  async function chooseSong(track) {
    clearSound();
    const request = soundRequest;
    loadingSound = true;
    soundLabel('Loading '+track.title+'…',true);
    try {
      const url = await previewSong(track);
      if(request!==soundRequest)return;
      song = track;
      loadSound(url);
      soundLabel(track.title+' · '+track.artist,true);
      markSong();
    } catch(error) {
      if(request!==soundRequest)return;
      soundLabel('Original audio',false);
      get('soundStatus').textContent=error.message;
    } finally {
      if(request===soundRequest)loadingSound=false;
    }
  }
  function queueSongSearch() {
    clearTimeout(searchTimer);
    const request=++searchRequest, term=search.value.trim();
    searchStatus.textContent='Searching…';
    results.replaceChildren();
    searchTimer=setTimeout(async()=>{
      try {
        const tracks=await findSongs(term);
        if(request!==searchRequest)return;
        searchStatus.textContent=tracks.length?'':term?'No eligible songs match this search.':'No Studio songs are available for Reels yet.';
        for(const track of tracks){
          const button=document.createElement('button'), title=document.createElement('strong'), artist=document.createElement('small');
          button.type='button';
          button.dataset.trackId=track.id;
          title.textContent=track.title;
          artist.textContent=track.artist;
          button.append(title,artist);
          button.onclick=()=>void chooseSong(track);
          results.append(button);
        }
        markSong();
      }catch(error){if(request===searchRequest)searchStatus.textContent=error.message}
    },180);
  }
  search.oninput=queueSongSearch;
  get('clearReelSound').onclick=clearSound;
  audioFile.onchange = () => {
    soundRequest++;
    loadingSound = false;
    song = null;
    URL.revokeObjectURL(audioUrl);
    const local=audioFile.files[0];
    audioUrl = local ? URL.createObjectURL(local) : '';
    loadSound(audioUrl);
    soundLabel(local?.name||'Original audio',Boolean(local));
    markSong();
  };
  sample.addEventListener('loadedmetadata', updateExcerpt);
  sample.addEventListener('error', () => {
    if (selectedSound) get('soundStatus').textContent = 'This audio could not be read. Choose another track.';
  });
  sample.addEventListener('timeupdate', () => {
    if (sample.currentTime >= stopAt) sample.pause();
  });
  const excerptButton = get('playExcerpt');
  sample.addEventListener('play', () => { excerptButton.textContent = 'Stop excerpt'; });
  sample.addEventListener('pause', () => { excerptButton.textContent = 'Listen to excerpt'; });
  excerptButton.onclick = () => {
    if (!sample.paused) { sample.pause(); return; }
    video.pause();
    stopTunes();
    sample.currentTime = Number(cue.value);
    stopAt = Math.min(sample.duration, sample.currentTime + Math.max(.5, Number(end.value)-Number(start.value)));
    sample.play().catch(() => { get('soundStatus').textContent = 'Could not play the excerpt.'; });
  };
  cue.oninput = () => { pause(); updateExcerpt(); };

  function updateTrim() {
    const window = trim();
    playhead.min = String(window.start);
    playhead.max = String(window.end);
    get('trimStartLabel').value = clock(window.start);
    get('trimEndLabel').value = clock(window.end);
    get('trimLength').value = clock(window.end - window.start);
    get('reviewReel').disabled = window.end - window.start < .499;
    const length=Math.floor((window.end-window.start)*100)/100;
    overlayStart.max=String(Math.max(0,length-.5));
    overlayEnd.max=String(Math.max(.5,length));
    if(length>=.5 && Number(overlayEnd.value)>length)overlayEnd.value=String(length);
    if(Number(overlayStart.value)>Number(overlayStart.max))overlayStart.value=overlayStart.max;
    updateExcerpt();
    paintCaption();
  }
  function paintCaption(){renderReelCaption(video.parentElement,video,edit(),caption.value.trim(),trim().start)}
  overlayText.oninput=()=>{caption.value=overlayText.value;paintCaption()};
  caption.oninput=()=>{overlayText.value=caption.value;paintCaption()};
  for(const control of [overlayOn,overlayStart,overlayEnd])control.oninput=paintCaption;
  video.addEventListener('seeked',paintCaption);
  function selectVideo(chosen, recorded = 0) {
    if (!chosen) return;
    if (chosen.size > 25*1024*1024) {
      get(page==='capture'?'captureStatus':'cameraStatus').textContent = 'Choose a video up to 25 MB.';
      return;
    }
    camera.close();
    pause();
    clearVideo();
    overlayStart.value='0';
    overlayEnd.value='3';
    duration = recorded;
    file = chosen;
    videoUrl = URL.createObjectURL(file);
    video.src = videoUrl;
    show('edit');
    get('clipSubmission').textContent = '';
    updateFrame();
    updateTrim();
  }
  function clearVideo() {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(videoUrl);
    file = null;
    duration = 0;
    start.value = end.value = '0';
  }
  video.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(video.duration)) duration = video.duration;
    if (duration < .5 || duration >= 60) {
      get('cameraStatus').textContent = 'Choose a playable video from half a second to under 60 seconds.';
      return;
    }
    // Keep the source duration limit consistent with the existing upload policy.
    start.max = end.max = String(Math.floor(duration*100)/100);
    end.value = String(Math.min(59.99, Number(end.max)));
    updateTrim();
  });
  video.addEventListener('error', () => {
    if (file) get('cameraStatus').textContent = 'This video could not be opened. Try an MP4 or record again.';
  });
  start.oninput = () => {
    pause();
    start.value = String(Math.min(Number(start.value), Number(end.value)-.5));
    video.currentTime = Number(start.value);
    updateTrim();
  };
  end.oninput = () => {
    pause();
    end.value = String(Math.max(Number(end.value), Number(start.value)+.5));
    video.currentTime = Number(start.value);
    updateTrim();
  };
  playhead.oninput = () => { video.currentTime = Number(playhead.value); };
  play.onclick = () => {
    if (!file || !video.paused) { video.pause(); return; }
    sample.pause();
    const window = trim();
    if (video.currentTime < window.start || video.currentTime >= window.end) video.currentTime = window.start;
    video.play().catch(() => { get('cameraStatus').textContent = 'Could not play this clip.'; });
  };
  video.addEventListener('play', () => { play.textContent = 'Pause'; });
  video.addEventListener('pause', () => { play.textContent = 'Play preview'; });
  video.addEventListener('timeupdate', () => {
    if (video.currentTime >= Number(end.value)) video.pause();
    playhead.value = String(video.currentTime);
    paintCaption();
  });
  for (const id of ['pick','camera']) get(id).onchange = event => {
    selectVideo(event.target.files[0]);
    event.target.value = '';
  };
  get('closeCamera').onclick = () => {
    pause();
    show('capture');
    void camera.open();
  };
  get('backToEdit').onclick = () => show('edit');
  get('reviewReel').onclick = () => {
    if (!file || !validWindow()) {
      get('cameraStatus').textContent = 'Select at least half a second from a video under 60 seconds.';
      return;
    }
    if (loadingSound || selectedSound && !Number.isFinite(sample.duration)) {
      get('cameraStatus').textContent = 'Wait for the soundtrack, or choose another audio file.';
      return;
    }
    if(overlayOn.checked&&(!caption.value.trim()||!overlayStart.value||!overlayEnd.value||
      Number(overlayEnd.value)-Number(overlayStart.value)<.499||
      Number(overlayEnd.value)>trim().end-trim().start+.00001)){
      get('cameraStatus').textContent='Enter the text and choose a caption duration of at least half a second within the clip.';
      return;
    }
    pause();
    show('review');
    const size = get('frameRatios').querySelector('[aria-pressed="true"]').textContent;
    get('reviewSummary').textContent = [size, clock(trim().end-trim().start), song?.title||audioFile.files[0]?.name||'Original audio'].join(' · ');
    get('caption').focus();
  };

  function validWindow() {
    const window = trim();
    const size = Math.round((window.end-window.start)*100)/100;
    return duration > 0 && duration < 60 && window.start >= 0 && window.end <= duration && size >= .5 && size < 60;
  }
  function reset() {
    pause();
    form.reset();
    clearVideo();
    clearSound();
    setRatio('portrait');
    get('reelStyles').querySelector('[data-style="natural"]').click();
    tool('trim');
    show('done');
  }
  get('createAnother').onclick = () => {
    get('clipSubmission').textContent = '';
    show('capture');
    void camera.open();
  };
  function enter() {
    if (get('publish').disabled || page === 'done') return;
    if (file) show('edit');
    else { show('capture'); void camera.open(); }
  }
  updateFrame();
  updateTrim();
  return {enter, pause, reset, selectVideo, trim, edit, validWindow,
    get style() {return style;}, get file() {return file;}, get audioFile() {return audioFile.files[0];},
    get song() {return song;},
    get inReview() {return page === 'review';}};
}
