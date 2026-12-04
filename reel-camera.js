const RECORDING_LIMIT = 58;
const VIDEO_LIMIT = 25 * 1024 * 1024;
const FORMATS = [
  'video/mp4;codecs=avc1.42001E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp8,opus',
  'video/webm'
];

export function mountReelCamera({onRecorded}) {
  const get = id => document.getElementById(id);
  const stage = get('reelCamera');
  const view = get('cameraView');
  const toggle = get('recordReel');
  const flip = get('flipCamera');
  const clock = get('recordClock');
  const controls = get('captureStatus');
  const timer = get('recordTimer');
  const countdown = get('captureCountdown');
  const guide = get('cameraGuide');
  const ratios = get('captureRatios');
  const fallback = get('cameraFallback');
  const pick = get('pick');
  const nativeCamera = get('camera');
  const mic = get('useMic');
  const access=get('deviceAccess'), accessStatus=get('cameraAccessStatus');
  const micPreference='vybe-camera-mic', cameraPreference='vybe-camera-opened';
  let tried=false, denied=false;
  try{
    mic.defaultChecked=mic.checked=localStorage.getItem(micPreference)!=='off';
    tried=localStorage.getItem(cameraPreference)==='yes';
  }catch{}
  async function permission(name){
    try{return (await navigator.permissions.query({name})).state}catch{return 'unknown'}
  }
  async function showAccess(){
    if(!access.open)access.showModal();
    get('allowCamera').textContent=mic.checked?'Allow camera and microphone':'Allow camera';
    const [camera,microphone]=await Promise.all([permission('camera'),permission('microphone')]);
    if(!access.open)return;
    accessStatus.textContent=camera==='granted'&&(!mic.checked||microphone==='granted')?'Ready to use.':
      camera==='denied'||mic.checked&&microphone==='denied'?'Change blocked access in your browser settings first.':
      'Tap Allow to use your camera. Your browser will ask for access as needed.';
  }

  let stream;
  let recorder;
  let generation = 0;
  let facing = 'user';
  let tick;
  let countdownTick;
  let frameRatio = 9/16;
  function drawGuide() {
    if (stage.dataset.ratio==='portrait' || !view.videoWidth || !view.videoHeight || !view.clientWidth || !view.clientHeight) {
      guide.hidden = true;
      return;
    }
    const scale = Math.min(view.clientWidth/view.videoWidth, view.clientHeight/view.videoHeight);
    const width = view.videoWidth*scale, height = view.videoHeight*scale;
    const frameWidth = Math.min(width, height*frameRatio);
    guide.hidden = Math.abs(frameWidth-width)<2 && Math.abs(frameWidth/frameRatio-height)<2;
    guide.style.width = frameWidth+'px';
    guide.style.height = frameWidth/frameRatio+'px';
  }
  new ResizeObserver(drawGuide).observe(view);
  view.addEventListener('loadedmetadata',drawGuide);
  view.addEventListener('resize',drawGuide);
  function setFrame(value, name) { frameRatio=value; stage.dataset.ratio=name; drawGuide(); }

  function recordingState(active) {
    stage.classList.toggle('isRecording', active);
    toggle.setAttribute('aria-label', active ? 'Stop recording' : 'Start recording');
    toggle.textContent = active ? 'Stop' : 'Record';
    flip.disabled = active;
    timer.disabled = active;
    mic.disabled = pick.disabled = nativeCamera.disabled = active;
    for (const button of ratios.querySelectorAll('button')) button.disabled=active;
  }

  function close() {
    generation++;
    clearInterval(tick);
    cancelCountdown();
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    recorder = null;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    view.srcObject = null;
    guide.hidden = true;
    if(access.open)access.close();
    fallback.hidden = false;
    recordingState(false);
    toggle.disabled = flip.disabled = true;
  }

  async function open(force=false) {
    close();
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) {
      controls.textContent = 'In-app camera is unavailable here. Use Phone camera or Gallery.';
      return;
    }

    const request = generation;
    if(!force){
      const [camera,microphone]=await Promise.all([permission('camera'),mic.checked?permission('microphone'):'granted']);
      if(request!==generation)return;
      const blocked=camera==='denied'||microphone==='denied';
      const setup=camera==='prompt'||microphone==='prompt'||(!tried&&(camera==='unknown'||microphone==='unknown'));
      if(blocked||setup||denied&&(camera==='unknown'||microphone==='unknown')){
        controls.textContent=blocked?'Camera or microphone access is blocked in your browser settings.':'Set up camera access or choose a video from Gallery.';
        return;
      }
    }
    tried=true;
    fallback.hidden = true;
    clock.textContent = '0:00';
    toggle.disabled = flip.disabled = true;
    controls.textContent = 'Opening camera…';
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: {ideal: facing}, width: {ideal: 720}, height: {ideal: 1280}},
        audio: mic.checked
      });
      if (request !== generation) {
        for (const track of media.getTracks()) track.stop();
        return;
      }
      denied=false;
      try{localStorage.setItem(cameraPreference,'yes')}catch{}
      stream = media;
      view.srcObject = media;
      view.classList.toggle('frontFacing', media.getVideoTracks()[0]?.getSettings().facingMode === 'user');
      view.play().catch(() => {});
      toggle.disabled = flip.disabled = false;
      for (const track of media.getTracks()) {
        track.addEventListener('ended', () => {
          if (stream !== media) return;
          close();
          controls.textContent = 'Camera disconnected. Open it again or choose a video.';
        }, {once: true});
      }
      controls.textContent = '';
    } catch (error) {
      if (request !== generation) return;
      close();
      denied=error.name==='NotAllowedError';
      controls.textContent = error.name === 'NotAllowedError'
        ? 'Allow camera access, or try Phone camera or Gallery.'
        : 'Camera unavailable. Try turning Microphone off, or choose a video.';
    }
  }

  function record() {
    if (!stream) return;
    if (recorder?.state === 'recording') {
      toggle.disabled = true;
      recorder.stop();
      return;
    }
    const format = FORMATS.find(type => MediaRecorder.isTypeSupported(type));
    try {
      recorder = new MediaRecorder(stream, {
        ...(format ? {mimeType: format} : {}),
        videoBitsPerSecond: 1_800_000,
        audioBitsPerSecond: 96_000
      });
    } catch {
      fallback.hidden = false;
      controls.textContent = 'Recording is unavailable in this browser. Try Phone camera.';
      return;
    }
    const recording = recorder;
    const request = generation;
    const chunks = [];
    let bytes = 0;
    let started = 0;
    recording.addEventListener('dataavailable', event => {
      if (!event.data.size || request !== generation) return;
      bytes += event.data.size;
      if (bytes <= VIDEO_LIMIT) chunks.push(event.data);
      if (bytes > VIDEO_LIMIT && recording.state === 'recording') recording.stop();
    });
    recording.addEventListener('error', () => {
      if (request !== generation) return;
      close();
      controls.textContent = 'Recording was interrupted. Please try again.';
    }, {once: true});
    recording.addEventListener('stop', () => {
      if (request !== generation) return;
      const seconds = (performance.now() - started) / 1000;
      const mime = (recording.mimeType || chunks[0]?.type || '').split(';')[0];
      close();
      if (bytes > VIDEO_LIMIT) {
        controls.textContent = 'The clip exceeded 25 MB. Record a shorter clip.';
        return;
      }
      if (seconds < .5 || !chunks.length) {
        controls.textContent = 'Record for at least half a second.';
        return;
      }
      if (!['video/mp4','video/webm'].includes(mime)) {
        controls.textContent = 'This recording format is unavailable. Try Phone camera.';
        return;
      }
      const file = new File(chunks, mime === 'video/mp4' ? 'VYBE-reel.mp4' : 'VYBE-reel.webm', {type: mime});
      controls.textContent = '';
      onRecorded(file, Math.min(seconds, RECORDING_LIMIT + .25));
    }, {once: true});
    try {
      recording.start(500);
    } catch {
      fallback.hidden = false;
      controls.textContent = 'Could not start recording. Try Phone camera.';
      return;
    }
    started = performance.now();
    recordingState(true);
    tick = setInterval(() => {
      const seconds = (performance.now() - started) / 1000;
      clock.textContent = '0:' + String(Math.floor(seconds)).padStart(2, '0');
      if (seconds >= RECORDING_LIMIT && recording.state === 'recording') {
        toggle.disabled = true;
        recording.stop();
      }
    }, 200);
  }

  function cancelCountdown(){
    clearInterval(countdownTick);
    countdownTick=undefined;
    countdown.hidden=true;
    if(!recorder || recorder.state==='inactive')recordingState(false);
  }

  function recordAction(){
    if(countdownTick){cancelCountdown();return;}
    if(!stream)return;
    if(timer.getAttribute('aria-pressed')!=='true'||recorder?.state==='recording'){
      record();
      return;
    }
    let remaining=3;
    countdown.value=String(remaining);
    countdown.hidden=false;
    recordingState(true);
    stage.classList.remove('isRecording');
    toggle.setAttribute('aria-label','Cancel countdown');
    toggle.textContent='Cancel';
    countdownTick=setInterval(()=>{
      remaining--;
      if(remaining){countdown.value=String(remaining);return;}
      cancelCountdown();
      record();
    },1000);
  }

  get('openCamera').onclick=()=>void showAccess();
  get('closeAccess').onclick=()=>access.close();
  get('allowCamera').onclick=()=>void open(true);
  timer.onclick=()=>timer.setAttribute('aria-pressed',String(timer.getAttribute('aria-pressed')!=='true'));
  toggle.onclick = recordAction;
  flip.onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; void open(); };
  mic.onchange = () => {
    mic.defaultChecked=mic.checked;
    try{localStorage.setItem(micPreference,mic.checked?'on':'off')}catch{}
    if(stream&&recorder?.state!=='recording')void open();
  };
  window.addEventListener('pagehide', close);

  return {open,close,setFrame};
}
