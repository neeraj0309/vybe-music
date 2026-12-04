const SUPABASE_URL='https://tatpzzyzegquynfgaxoc.supabase.co';
const SUPABASE_KEY='sb_publishable_yKjsocVguLbup2MuMJAasA_zey6hS-O';

let db=null;
let connectionIssue='';
const SUPABASE_SDK_URLS=[
 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js',
 'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'
];
function loadSdk(url){
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=url;script.async=true;
  script.onload=()=>window.supabase?.createClient?resolve():reject(new Error('SDK unavailable'));
  script.onerror=()=>reject(new Error('Could not load '+url));
  document.head.appendChild(script);
 });
}
async function connectSupabase(){
 if(db)return true;
 for(const url of SUPABASE_SDK_URLS){
  try{
   if(!window.supabase?.createClient)await loadSdk(url);
   db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
   });
   connectionIssue='';
   return true;
  }catch(err){connectionIssue=err.message;console.warn('VYBE connection:',err)}
 }
 connectionIssue='Unable to load the Supabase connection. Check your internet, disable content blockers or VPN temporarily, then reload.';
 return false;
}
function authFeedback(message,success=false){
 $('authMessage').className=success?'authsuccess':'autherror';
 $('authMessage').textContent=message;
}

const songs=[];
let unavailable={likes:[],recent:[],playlists:Object.create(null)};

let lyricsRequest=0, lyricsTrack=null, lyricLines=[], activeLyric=-1;
let mixIndexes=[],mixQueue=[],mixCursor=-1,mixRequest=0;
let queuedTracks=[];
const mixTools=import('./mood-mix.js?v=14.16').catch(()=>null);
const metrics=import('./metrics.js?v=14').catch(()=>null);
async function loadCloudCatalogue(){
 const {data,error}=await db.from('vybe_tracks').select('id,title,genre,mood,language,cover_url,audio_path,public_credit,public_licence,public_licence_url,public_source_url,vybe_artists(name),vybe_albums(title)').eq('is_published',true).order('title');
 if(error)throw error;
 const tracks=data||[], artwork=new Map();
 songs.length=0;
 for(const t of tracks)songs.push({id:t.id,title:t.title,artist:t.vybe_artists?.name||'Unknown artist',album:t.vybe_albums?.title||'Singles',genre:t.genre||'Other',mood:t.mood||'',language:t.language||'',coverPath:t.cover_url,emoji:'♫',path:t.audio_path,rights:'Verified for streaming',licence:t.public_licence||'Streaming only; reuse not granted',credit:t.public_credit||t.vybe_artists?.name||'',licenceUrl:t.public_licence_url,sourceUrl:t.public_source_url,hasCredits:Boolean(t.public_credit),reuse:false});
 initFilters();render();
 const items=songs.slice();
 const covers=[...new Set(items.map(track=>track.coverPath).filter(Boolean))];
 if(!covers.length)return;
 void db.storage.from('vybe-covers').createSignedUrls(covers,3600).then(response=>{
  if(!items.length||songs[0]!==items[0])return;
  for(const cover of response.data||[]){if(cover.signedUrl)artwork.set(cover.path,cover.signedUrl)}
  for(const track of items)track.artwork=artwork.get(track.coverPath);
  render();
  if(started)updateMediaMetadata();
 }).catch(()=>{});
}

const restoreIds=v=>v.map(id=>songs.findIndex(s=>s.id===id)).filter(valid);

const $=id=>document.getElementById(id);
const audio=$('audio');
const valid=i=>Number.isInteger(i)&&i>=0&&i<songs.length;

const assistantModes={
 music:{intro:'What feels right right now? I can find a few songs for the moment.',
  placeholder:'Tell me what you feel like hearing',
  prompts:['Help me unwind','सुकून वाला संगीत','शांत मराठी गाणी','Music for a drive']},
 help:{intro:'What would you like to do in VYBE?',
  placeholder:'Ask about Music, Reels or Chats',
  prompts:['Find lyrics','Create a reel','Start a chat','Open my library']}
};
const helpTopics=[
 {pattern:/lyric|गीत के बोल|गाण्याचे बोल/i, text:'Start a song, tap the mini player, then tap View lyrics. Synced lines follow the song when timed lyrics are available.',target:'lyrics',label:'Open lyrics'},
 {pattern:/create|record|upload|edit|बनाना|बनव/i, text:'Open Create to record a clip or pick one from Gallery. Then trim it, choose a soundtrack, and adjust the frame or colour before posting.',target:'create',label:'Open Create'},
 {pattern:/chat|message|contact|phone|संपर्क/i, text:'In Chats, tap New chat and enter a verified VYBE number. If the member has enabled phone discovery, you can send them a chat request.',target:'circle',label:'Open Chats'},
 {pattern:/queue|play next/i, text:'Open a song’s actions and choose Play next or Add to queue. You can rearrange songs from Queue in Now Playing.',target:'queue',label:'Open queue'},
 {pattern:/library|playlist|liked/i, text:'Open Library to find your liked songs and playlists. Use a song’s actions to add it to a playlist.',target:'library',label:'Open Library'},
 {pattern:/reel|video|रील/i, text:'Open Reels and swipe up to see the next video. You can like, comment, or repost a reel to your VYBE profile.',target:'feed',label:'Open Reels'},
 {pattern:/music|song|artist|search|गाण|गान/i, text:'Use Search in Music to look up a song or artist. For a suggestion based on how you feel, switch to Find music.',target:'search',label:'Search Music'}
];
const moodReplies={
 Chill:'Let’s slow things down. I picked a calmer mix for you.',
 Energy:'Here’s a mix with more energy.',
 Dream:'Try this softer mix for a quiet moment.',
 Explore:'Here are a few tracks from the VYBE catalogue to try.'
};
let assistantMode='music';

function assistantMessage(text,own=false,topic=null){
 const log=$('assistantMessages'), item=document.createElement('div');
 item.className=own?'assistantMessage fromYou':'assistantMessage';
 const paragraph=document.createElement('p');paragraph.textContent=text;item.append(paragraph);
 if(topic){
  const link=document.createElement('button');link.type='button';link.textContent=topic.label;
  link.onclick=()=>assistantOpen(topic.target);item.append(link);
 }
 log.append(item);
 while(log.children.length>9)log.firstElementChild.remove();
 log.scrollTop=log.scrollHeight;
}

function assistantOpen(target){
 if(['search','library'].includes(target)){
  if(target==='search')focusMusicSearch();else showTab('library');
 }else if(target==='lyrics'||target==='queue'){
  if(!started){assistantMessage('Play a song first, then open Now Playing.',false,{target:'search',label:'Find a song'});return}
  openNowPlaying();
  if(target==='queue')showQueue();else if($('lyricsPanel').hidden)toggleLyrics();
 }else if(window.parent!==window){
  window.parent.postMessage({type:'vybe-assistant-open',target},location.origin);
 }else location.href='./?view='+target;
}

function setAssistantMode(mode){
 assistantMode=mode;
 const view=assistantModes[mode];
 for(const button of $('assistantModes').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
 mixRequest++;
 $('mixOnline').checked=false;
 $('assistantOnline').hidden=mode!=='music';
 $('assistantPromptLabel').textContent=mode==='music'?'How are you feeling?':'What do you need help with?';
 $('mixPrompt').value='';$('mixPrompt').placeholder=view.placeholder;
 $('mixPrompts').replaceChildren(...view.prompts.map(prompt=>{
  const button=document.createElement('button');button.type='button';button.textContent=prompt;return button;
 }));
 $('mixSource').textContent='';
 $('assistantMessages').replaceChildren();
 assistantMessage(view.intro);
 $('playMix').hidden=mode!=='music'||!mixIndexes.length;
 $('mixResults').hidden=mode!=='music';
}

$('assistantModes').onclick=event=>{
 const button=event.target.closest('[data-mode]');
 if(button&&button.dataset.mode!==assistantMode)setAssistantMode(button.dataset.mode);
};
$('mixPrompts').onclick=event=>{
 const button=event.target.closest('button');
 if(button){$('mixPrompt').value=button.textContent;$('mixForm').requestSubmit()}
};
$('playMix').onclick=()=>{mixQueue=mixIndexes.slice();mixCursor=-1;playSong(mixQueue[0],true)};
async function classifyOnline(prompt){
 let timer;
 try{
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),4500)});
  const result=await Promise.race([db.functions.invoke('vybe-ai-mix',{body:{prompt}}),timeout]);
  const mood=result?.data?.mood;
  return !result?.error&&Object.hasOwn(moodReplies,mood)?mood:null;
 }catch{return null}
 finally{clearTimeout(timer)}
}
$('mixForm').onsubmit=async event=>{
 event.preventDefault();
 const prompt=$('mixPrompt').value.trim();
 if(!prompt)return;
 const request=++mixRequest;
 assistantMessage(prompt,true);
 $('mixPrompt').value='';
 if(assistantMode==='help'){
  const topic=helpTopics.find(item=>item.pattern.test(prompt));
  assistantMessage(topic?.text||'I can help with lyrics, the song queue, creating reels, or starting a chat. Pick a topic below.',false,topic);
  return;
 }
 const useOnline=$('mixOnline').checked;
 $('mixOnline').checked=false;
 mixIndexes=[];
 $('mixResults').replaceChildren();$('playMix').hidden=true;
 if(!songs.length){
  assistantMessage(user?'The music catalogue is still loading or has no tracks yet. Try again once songs are visible.':'Sign in to play a mix from the VYBE catalogue.');
  return;
 }
 $('mixSource').textContent='Finding songs…';
 const tools=await mixTools;
 if(request!==mixRequest)return;
 if(!tools){$('mixSource').textContent='Music suggestions are unavailable. Reopen VYBE and try again.';return}
 const cloudMood=useOnline&&db&&user?await classifyOnline(prompt):null;
 if(request!==mixRequest)return;
 const mood=cloudMood||tools.localMood(prompt);
 mixIndexes=tools.moodMix(songs,prompt,mood);
 assistantMessage(moodReplies[mood]);
 $('mixSource').textContent=(cloudMood?'Online AI mix':'On-device mix')+' · '+mixIndexes.length+' tracks';
 $('mixResults').innerHTML=mixIndexes.map(i=>trackRow(songs[i],i)).join('');
 $('playMix').hidden=!mixIndexes.length;
};
setAssistantMode('music');

function safeRead(key,fallback){
 try{
  const v=JSON.parse(localStorage.getItem(key));
  return v===null?fallback:v;
 }catch{return fallback}
}

function normalLikes(v){
 return Array.isArray(v)?[...new Set(restoreIds(v))]:[];
}
function normalRecent(v){
 return Array.isArray(v)?[...new Set(restoreIds(v))].slice(0,8):[];
}
function normalPlaylists(v){
 if(!Array.isArray(v))return [];
 return v.map(p=>typeof p==='string'?
  {name:p,tracks:[]}:p)
 .filter(p=>p&&typeof p.name==='string'&&Array.isArray(p.tracks))
 .map(p=>({
  name:p.name.slice(0,60),
  tracks:[...new Set(restoreIds(p.tracks))]
 }));
}

let favourites=normalLikes(safeRead('vybeLikes',[]));
let playlists=normalPlaylists(safeRead('vybePlaylists',[]));
let recent=normalRecent(safeRead('vybeRecent',[]));

let current=0,started=false,shuffle=false,repeat=0;
let user=null,cloudReady=false,authMode='signin';
let cloudTimer=null,cloudRevision=0,cloudSaving=false;
let guestSnapshot=null;
let authBusy=false;

function snapshot(){
 return {
  likes:[...new Set([...favourites.map(i=>songs[i].id),...unavailable.likes])],
  playlists:playlists.map(p=>({name:p.name,tracks:[...new Set([...p.tracks.map(i=>songs[i].id),...(Object.hasOwn(unavailable.playlists,p.name)?unavailable.playlists[p.name]:[])])]})),
  recent:[...new Set([...recent.map(i=>songs[i].id),...unavailable.recent])]
 };
}

function applyLibrary(data){
 const missing=ids=>(Array.isArray(ids)?ids:[]).filter(id=>!songs.some(s=>s.id===id));
 unavailable={likes:missing(data.likes),recent:missing(data.recent),playlists:Object.fromEntries((Array.isArray(data.playlists)?data.playlists:[]).filter(p=>p&&typeof p.name==='string').map(p=>[p.name,missing(p.tracks)]))};
 favourites=normalLikes(data.likes);
 playlists=normalPlaylists(data.playlists);
 recent=normalRecent(data.recent);
 render();
}

function localSave(){
 const state=snapshot();
 localStorage.setItem('vybeLikes',JSON.stringify(state.likes));
 localStorage.setItem('vybePlaylists',JSON.stringify(state.playlists));
 localStorage.setItem('vybeRecent',JSON.stringify(state.recent));
}

function save(){
 if(user){
  if(!cloudReady)return;
  cloudRevision++;
  clearTimeout(cloudTimer);
  cloudTimer=setTimeout(flushCloud,600);
 }else{
  localSave();
 }
}

async function flushCloud(){
 if(!db||!user||!cloudReady||cloudSaving)return;
 cloudSaving=true;
 const owner=user.id;
 try{
  while(user&&user.id===owner&&cloudReady){
   const revision=cloudRevision;
   const data=snapshot();
   const {error}=await db.from('user_libraries').upsert({
    user_id:owner,
    likes:data.likes,
    playlists:data.playlists,
    recent:data.recent,
    updated_at:new Date().toISOString()
   },{onConflict:'user_id'});
   if(error)throw error;
   if(revision===cloudRevision){
    $('libraryStatus').textContent='☁ Saved to your VYBE account';
    break;
   }
  }
 }catch(e){
  console.error(e);
  $('libraryStatus').textContent='⚠ Cloud save failed. Please retry.';
 }finally{
  cloudSaving=false;
 }
}

function esc(t){
 return String(t).replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;',
  '"':'&quot;',"'":'&#39;'
 })[c]);
}

function formatTime(s){
 if(!Number.isFinite(s))return '0:00';
 return Math.floor(s/60)+':'+
 String(Math.floor(s%60)).padStart(2,'0');
}

function musicIcon(name){
 return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="./ui-icons.svg?v=14.15#${name}"></use></svg>`;
}
function trackArtwork(track){
 return track?.artwork
  ? `<img src="${esc(track.artwork)}" alt="" loading="lazy" decoding="async">`
  : musicIcon('wave');
}
function updateMusicIcon(id,name,label){
 const button=$(id);
 const target='./ui-icons.svg?v=14.4#'+name;
 const use=button.querySelector('use');
 if(!use)button.innerHTML=musicIcon(name);
 else if(use.getAttribute('href')!==target)use.setAttribute('href',target);
 if(label)button.setAttribute('aria-label',label);
}
function syncPlayer(){
 const s=songs[current];
 $('miniTitle').textContent=started?s.title:'Choose a song';
 $('miniArtist').textContent=started?s.artist:'VYBE Music';
 $('miniArt').innerHTML=trackArtwork(started?s:null);
 $('bigArt').innerHTML=trackArtwork(started?s:null);
 $('fullTitle').textContent=started?s.title:'Choose a song';
 $('fullArtist').textContent=started?s.artist:'VYBE Music';
 const liked=favourites.includes(current);
 $('fullHeart').classList.toggle('selected',liked);
 $('fullHeart').setAttribute('aria-pressed',String(liked));
 updateMusicIcon('fullHeart','heart',liked?'Remove from liked songs':'Like track');
 $('showLyrics').disabled=!started;
 if(!$('lyricsPanel').hidden)void renderLyrics(started?s:null);
 updateButton();
}

const streamLinks=new Map(), signing=new Map();
let streamEpoch=0, playback=null, planned=null;

function readyStream(track){
 const link=streamLinks.get(track.path);
 return track.url||((link&&link.until>Date.now()+15000)?link.url:null);
}
function streamUrl(track, fresh=false){
 if(!fresh){
  const cached=readyStream(track);
  if(cached)return Promise.resolve(cached);
  if(signing.has(track.path))return signing.get(track.path);
 }
 const epoch=streamEpoch, until=Date.now()+15*60*1000;
 const pending=db.storage.from('vybe-music').createSignedUrl(track.path,900).then(({data,error})=>{
  if(error||!data?.signedUrl)throw Error('Track couldn’t load.');
  if(epoch===streamEpoch)streamLinks.set(track.path,{url:data.signedUrl,until});
  return data.signedUrl;
 }).finally(()=>{if(signing.get(track.path)===pending)signing.delete(track.path)});
 signing.set(track.path,pending);
 return pending;
}

function nextIndex(automatic){
 if(!songs.length)return null;
 if(automatic&&repeat===2)return current;
 if(mixQueue.length){
  const i=mixCursor+1;
  return mixQueue[i]??(repeat===1?mixQueue[0]:null);
 }
 if(shuffle&&songs.length>1){
  if(planned?.current===current&&valid(planned.next))return planned.next;
  const n=Math.floor(Math.random()*(songs.length-1));
  planned={current,next:n>=current?n+1:n};
  return planned.next;
 }
 return current+1<songs.length?current+1:(!automatic||repeat===1?0:null);
}
function prepareNext(){
 const next=repeat===2?current:queuedTracks[0]??nextIndex(true), track=songs[next];
 if(!user||!track?.path||readyStream(track))return;
 void streamUrl(track).catch(()=>{});
}
function automaticCandidates(){
 const next=nextIndex(true);
 if(next===null)return [];
 if(repeat===2||songs.length===1)return [next];
 if(mixQueue.length){
  const start=mixQueue.indexOf(next);
  return repeat===1?[...mixQueue.slice(start),...mixQueue.slice(0,start)]:mixQueue.slice(start);
 }
 if(shuffle)return [next,...songs.map((_,i)=>i).filter(i=>i!==next&&i!==current)];
 return songs.map((_,i)=>i).filter(i=>i>=next&&i!==current).concat(
  repeat===1?songs.map((_,i)=>i).filter(i=>i<next&&i!==current):[]
 );
}
function setStream(index,url,position){
 current=index;started=true;planned=null;
 audio.src=url;
 if(position>0)audio.currentTime=position;
 $('lyricsProgress').value=$('progress').value=0;
 $('miniFill').style.width='0%';
 $('lyricsElapsed').textContent=$('elapsed').textContent=formatTime(position);
 $('lyricsDuration').textContent=$('duration').textContent='0:00';
 syncPlayer();
 updateMediaMetadata();
}
async function startStream(state,index,position=0){
 const track=songs[index];
 state.loading=true;
 for(let attempt=0;attempt<2;attempt++){
  try{
   const url=(attempt===0&&readyStream(track))||await streamUrl(track,attempt>0);
   if(playback!==state||!state.wanted)return false;
   setStream(index,url,position);
   const playing=audio.play();
   prepareNext();
   await playing;
   if(playback!==state||!state.wanted)return false;
   playbackFeedback('');
   return true;
  }catch(err){
   if(playback!==state||!state.wanted)return false;
   if(err?.name==='NotAllowedError'){
    state.wanted=false;
    playbackFeedback('Tap Play to continue.');
    return false;
   }
   if(!track.path)break;
  }
 }
 return false;
}
async function playSong(i,fromMix=false,candidates=[i],consumeQueue=false){
 if(!fromMix){mixQueue=[];mixCursor=-1}
 if(!valid(i))return;
 if(songs[i].path&&!user)return openAuth('signin');
 const state={wanted:true,loading:false,recovered:false};
 playback=state;
 playbackFeedback('');
 for(const candidate of [...new Set(candidates)]){
  if(!valid(candidate)||playback!==state||!state.wanted)break;
  const queued=consumeQueue&&queuedTracks.includes(candidate);
  if(queued)queuedTracks=queuedTracks.filter(index=>index!==candidate);
  if(!queued&&mixQueue.includes(candidate))mixCursor=mixQueue.indexOf(candidate);
  if(await startStream(state,candidate)){
   if(playback!==state)return;
   state.loading=false;
   const track=songs[candidate];
   void metrics.then(module=>module?.recordMetric(db,'play',track.id));
   recent=[candidate,...recent.filter(x=>x!==candidate)].slice(0,8);
   save();renderRecent();
   return;
  }
 }
 if(playback===state){
  state.loading=false;
  if(state.wanted)playbackFeedback('Track couldn’t load. Tap Play to retry or Next to move on.');
  updateButton();
 }
}
async function recoverStream(){
 const state=playback;
 if(!state?.wanted||state.loading||!started)return;
 if(!state.recovered){
  state.recovered=true;
  streamLinks.delete(songs[current]?.path);
  const savedPosition=audio.currentTime;
  const ok=await startStream(state,current,savedPosition);
  if(playback!==state)return;
  state.loading=false;
  if(ok||!state.wanted)return;
 }
 const queue=[...queuedTracks,...automaticCandidates()].filter(index=>index!==current);
 if(queue.length)await playSong(queue[0],Boolean(mixQueue.length),queue,true);
 else playbackFeedback('Playback stopped. Tap Play to retry.');
}
function playbackFeedback(message){
 $('playbackNotice').textContent=message;
 $('fullPlaybackNotice').textContent=message;
}
function togglePlay(){
 if(!started||audio.error||audio.ended||playback?.loading&&audio.paused)return playSong(current,Boolean(mixQueue.length));
 if(audio.paused){
  if(playback)playback.wanted=true;
  playbackFeedback('');
  void audio.play().catch(()=>playSong(current,Boolean(mixQueue.length)));
 }else pauseMusic();
}
function pauseMusic(){
 if(playback)playback.wanted=false;
 audio.pause();
}
function updateButton(){
 for(const id of ['miniPlay','fullPlay','lyricsPlay'])updateMusicIcon(id,audio.paused?'play':'pause',audio.paused?'Play':'Pause');
 if(navigator.mediaSession)navigator.mediaSession.playbackState=!started?'none':audio.paused?'paused':'playing';
}
function next(){
 if(queuedTracks.length){void playSong(queuedTracks[0],Boolean(mixQueue.length),[...queuedTracks,...automaticCandidates()],true);return}
 const index=nextIndex(false);
 if(index!==null)void playSong(index,Boolean(mixQueue.length));
}
function updateMediaMetadata(){
 if(!navigator.mediaSession||!window.MediaMetadata)return;
 const track=songs[current];
 navigator.mediaSession.metadata=track?new MediaMetadata({
  title:track.title,artist:track.artist,album:track.album,
  artwork:[{src:new URL(track.artwork||'./icon-512.png',location.href).href}]
 }):null;
}
function setupMediaControls(){
 if(!navigator.mediaSession)return;
 for(const [type,handler] of [
  ['play',()=>{if(audio.paused)togglePlay()}],
  ['pause',()=>{if(playback)playback.wanted=false;audio.pause()}],
  ['nexttrack',next],['previoustrack',previous],
  ['seekto',event=>{if(Number.isFinite(event.seekTime)&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,Math.max(0,event.seekTime))}]
 ]){
  try{navigator.mediaSession.setActionHandler(type,handler)}catch{}
 }
}

function previous(){
 if(audio.currentTime>3){audio.currentTime=0;return}
 if(mixQueue.length){const previousIndex=mixCursor-1;if(previousIndex>=0)playSong(mixQueue[previousIndex],true);else audio.currentTime=0;return}
 playSong((current-1+songs.length)%songs.length);
}

function seek(v){
 if(Number.isFinite(audio.duration)&&audio.duration>0)
  audio.currentTime=audio.duration*Number(v)/100;
}

function toggleShuffle(){
 shuffle=!shuffle;
 $('shuffleBtn').classList.toggle('selected',shuffle);
 $('shuffleBtn').setAttribute('aria-pressed',String(shuffle));
 planned=null;prepareNext();
}

function toggleRepeat(){
 repeat=(repeat+1)%3;
 $('repeatLabel').textContent=[
  'Repeat off','Repeat all','Repeat one'
 ][repeat];
 $('repeatBtn').classList.toggle('selected',repeat!==0);
 $('repeatBtn').setAttribute('aria-pressed',String(repeat!==0));
 updateMusicIcon('repeatBtn',repeat===2?'repeat-one':'repeat',$('repeatLabel').textContent);
 prepareNext();
}

audio.ontimeupdate=()=>{
 $('lyricsElapsed').textContent=$('elapsed').textContent=formatTime(audio.currentTime);
 if(!$('lyricsPanel').hidden)highlightLyrics();
 if(Number.isFinite(audio.duration)&&audio.duration>0){
  const p=100*audio.currentTime/audio.duration;
  $('lyricsProgress').value=$('progress').value=p;
  $('miniFill').style.width=p+'%';
 }
};
audio.onloadedmetadata=()=>{
 $('lyricsDuration').textContent=$('duration').textContent=formatTime(audio.duration);
};
audio.onplay=updateButton;
audio.onpause=updateButton;
audio.onerror=()=>void recoverStream();
audio.onended=()=>{
 if(!playback?.wanted||playback.loading){updateButton();return}
 if(repeat===2&&audio.src){audio.currentTime=0;void audio.play().catch(()=>recoverStream());return}
 const queue=[...queuedTracks,...automaticCandidates()];
 if(queue.length)void playSong(queue[0],Boolean(mixQueue.length),queue,true);
 else updateButton();
};

function followCurrentLyric(){
 const line=lyricLines[activeLyric]?.node, scroll=$('lyricsScroll');
 if(!line||$('followLyrics').getAttribute('aria-pressed')!=='true')return;
 scroll.scrollTo({top:Math.max(0,line.offsetTop-(scroll.clientHeight-line.offsetHeight)/2),
  behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}

function highlightLyrics(){
 let lo=0, hi=lyricLines.length;
 while(lo<hi){
  const mid=(lo+hi)>>1;
  if(lyricLines[mid].at<=audio.currentTime)lo=mid+1;else hi=mid;
 }
 const index=lo-1;
 if(index===activeLyric)return;
 lyricLines[activeLyric]?.node.removeAttribute('aria-current');
 activeLyric=index;
 lyricLines[index]?.node.setAttribute('aria-current','true');
 followCurrentLyric();
}

function showLyricsText(text){
 const parsed=text.split(/\r?\n/).filter(line=>line.trim()).map(line=>line.match(/^\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\](.*)$/));
 const body=$('lyricsText');
 if(!parsed.length||parsed.some(row=>!row)){body.textContent=text;return;}
 lyricLines=parsed.map(line=>({at:Number(line[1])*60+Number(line[2]),text:line[3]})).sort((a,b)=>a.at-b.at);
 for(const line of lyricLines){
  const p=document.createElement('p');
  p.textContent=line.text;p.className='lyricLine';
  line.node=p;body.append(p);
 }
 $('followLyrics').hidden=false;
 highlightLyrics();
}

$('followLyrics').onclick=()=>{
 const button=$('followLyrics'), next=button.getAttribute('aria-pressed')!=='true';
 button.setAttribute('aria-pressed',String(next));
 if(next)followCurrentLyric();
};
$('lyricsPanel').addEventListener('keydown',event=>{if(event.key==='Escape')toggleLyrics()});

function toggleLyrics(){
 const open=$('lyricsPanel').hidden;
 setLyricsOpen(open);
 $(open?'closeLyrics':'showLyrics').focus();
}

function setLyricsOpen(open){
 $('lyricsPanel').hidden=!open;
 if(window.parent!==window)window.parent.postMessage({type:'vybe-lyrics-view',open},window.location.origin);
 $('bigArt').hidden=open;
 $('showLyrics').setAttribute('aria-expanded',String(open));
 if(open)void renderLyrics(started?songs[current]:null);
 else{lyricsRequest++;lyricsTrack=null;lyricLines=[];activeLyric=-1;}
}

async function renderLyrics(track){
 const id=track?.id||'';
 if(lyricsTrack===id)return;
 lyricsTrack=id;
 const request=++lyricsRequest;
 const panel=$('lyricsScroll'), status=$('lyricsStatus'), body=$('lyricsText'), credit=$('lyricsCredit'), source=$('lyricsSource');
 panel.scrollTop=0;
 lyricLines=[];activeLyric=-1;
 $('followLyrics').hidden=true;
 $('lyricsSong').textContent=track?track.title+' · '+track.artist:'';
 body.textContent='';
 credit.hidden=source.hidden=true;
 source.removeAttribute('href');
 status.textContent=!id?'Choose a song.':'Loading lyrics…';
 if(!id)return;
 try{
  const {data,error}=await db.from('vybe_track_lyrics').select('body,credit,source_url').eq('track_id',id).maybeSingle();
  if(request!==lyricsRequest)return;
  if(error)throw error;
  if(!data){status.textContent='Lyrics aren’t available for this song yet.';return}
  status.textContent='';
  showLyricsText(data.body);
  $('lyricsCreditText').textContent=data.credit;
  if(data.source_url?.startsWith('https://')){
   source.href=data.source_url;
   source.hidden=false;
  }
  credit.hidden=false;
 }catch{
  if(request===lyricsRequest)status.textContent='Couldn’t load lyrics. Close Lyrics and open it again to retry.';
 }
}

function openNowPlaying(){
 if(!started)playSong(0);
 syncPlayer();
 $('nowPlaying').classList.remove('hidden');
 document.body.style.overflow='hidden';
}
function closeNowPlaying(){
 setLyricsOpen(false);
 $('nowPlaying').classList.add('hidden');
 document.body.style.overflow='';
}

function trackRow(s,i){
 return `<div class="track">
 <button class="cover" aria-label="Play ${esc(s.title)}" onclick="playSong(${i})">${trackArtwork(s)}</button>
 <button class="details" onclick="playSong(${i})">
 <b>${esc(s.title)}</b>
 <small>${esc(s.artist)} · ${esc(s.genre)}</small></button>
 <button class="iconbtn ${favourites.includes(i)?'selected':''}"
 aria-pressed="${favourites.includes(i)}" aria-label="${favourites.includes(i)?'Remove from liked songs':'Like track'}" onclick="like(${i})">${musicIcon('heart')}</button>
 <button class="iconbtn" aria-label="Actions for ${esc(s.title)}" onclick="showTrackActions(${i})">${musicIcon('more')}</button>
 </div>`;
}

function renderRecent(){
 $('recentSection').hidden=!recent.length;
 $('recent').innerHTML=recent.map(i=>trackRow(songs[i],i)).join('');
}

function render(){
 $('homeArt').innerHTML=trackArtwork(songs[0]);
 $('startListening').hidden=!songs.length;
 $('signInForMusic').hidden=Boolean(user)||Boolean(songs.length);
 $('miniPlayer').hidden=!songs.length;
 $('featured').innerHTML=songs.slice(0,6).map((s,i)=>`
 <button class="card" onclick="playSong(${i})">
 <div class="art">${trackArtwork(s)}</div>
 <h3>${esc(s.title)}</h3>
 <p>${esc(s.artist)}</p></button>`).join('') ||
 (user?'<p class="empty">No songs in the catalogue yet.</p>':'');

 renderRecent();

 $('likes').innerHTML=favourites.length?
 favourites.map(i=>trackRow(songs[i],i)).join(''):
 '<p class="empty">No liked songs yet.</p>';

 $('playlists').innerHTML=playlists.length?
 playlists.map((p,i)=>`
 <div class="playlist"><div class="playlisthead">
 <div><h3>${esc(p.name)}</h3>
 <small>${p.tracks.length} songs</small></div>
 <button class="pill" onclick="openPlaylist(${i})">Open</button>
 </div></div>`).join(''):
 '<p class="empty">No playlists yet.</p>';

 if(!$('search').classList.contains('hidden'))renderSearch();
 if(!$('discover').classList.contains('hidden'))renderCatalogue();
 syncPlayer();
}

function like(i){
 if(!valid(i)||!canEdit())return;
 favourites=favourites.includes(i)?
 favourites.filter(x=>x!==i):[...favourites,i];
 save();render();
}

function renderSearch(){
 const q=$('query').value.toLowerCase().trim();
 if(!q){$('results').replaceChildren();return}
 const matches=songs.map((s,i)=>({s,i}))
 .filter(x=>[
  x.s.title,x.s.artist,x.s.album,x.s.genre,x.s.mood,x.s.language
 ].join(' ').toLowerCase().includes(q));
 $('results').innerHTML=matches.length?
 matches.map(x=>trackRow(x.s,x.i)).join(''):
 '<p class="empty">No songs found.</p>';
}
function focusMusicSearch(){showTab('search');$('query').focus()}

function showTab(id,btn){
 if(!$('authScreen').classList.contains('hidden'))closeAuth();
 if(!$('nowPlaying').classList.contains('hidden'))closeNowPlaying();
 if(!$('modal').classList.contains('hidden'))closeModal();
 document.querySelectorAll('main section').forEach(section=>section.classList.toggle('hidden',section.id!==id));
 document.querySelectorAll('.standaloneNav button').forEach((button,index)=>{
  button.classList.toggle('active',btn?button===btn:['home','search','discover','library','mix'][index]===id);
 });
 document.querySelectorAll('[data-music-tab]').forEach(button=>{
  const selected=button.dataset.musicTab===(id==='discover'?'home':id);
  if(selected)button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 });
 if(id==='search')renderSearch();
 if(id==='discover')renderCatalogue();
 document.querySelector('main').scrollTop=0;
 window.scrollTo(0,0);
}

function filterMood(m){
 ['genreFilter','languageFilter','artistFilter','albumFilter','rightsFilter']
 .forEach(id=>$(id).value='All');
 showTab('discover');
 const matches=songs.map((s,i)=>({s,i}))
 .filter(x=>m==='All'||x.s.mood===m);
 $('allTracks').innerHTML=matches.map(
  x=>trackRow(x.s,x.i)).join('')||
 '<p class="empty">No tracks for this mood.</p>';
 $('catalogueCount').textContent=
 m==='All'?'All tracks':m+' mood tracks';
}

function fillFilter(id,values,label){
 $(id).innerHTML=
 `<option value="All">All ${esc(label)}</option>`+
 [...new Set(values)].sort().map(v=>
 `<option value="${esc(v)}">${esc(v)}</option>`).join('');
}

function initFilters(){
 fillFilter('genreFilter',songs.map(s=>s.genre),'genres');
 fillFilter('languageFilter',songs.map(s=>s.language).filter(Boolean),'languages');
 fillFilter('artistFilter',songs.map(s=>s.artist),'artists');
 fillFilter('albumFilter',songs.map(s=>s.album),'albums');
}

function renderCatalogue(){
 const g=$('genreFilter').value, lang=$('languageFilter').value;
 const a=$('artistFilter').value;
 const al=$('albumFilter').value;
 const r=$('rightsFilter').value;
 const matches=songs.map((s,i)=>({s,i}))
 .filter(x=>
 (g==='All'||x.s.genre===g)&&
 (lang==='All'||x.s.language===lang)&&
 (a==='All'||x.s.artist===a)&&
 (al==='All'||x.s.album===al)&&
 (r==='All'||x.s.rights===r));

 $('catalogueCount').textContent=matches.length+' tracks found';
 $('allTracks').innerHTML=matches.length?
 matches.map(x=>trackRow(x.s,x.i)).join(''):
 '<p class="empty">No matching tracks.</p>';

 const artists=[...new Set(songs.map(s=>s.artist))];
 $('artists').innerHTML=artists.map(a=>{
  const i=songs.findIndex(s=>s.artist===a);
  return `<button class="card" onclick="browseArtist(${i})">
  <div class="art">${musicIcon('profile')}</div>
  <h3>${esc(a)}</h3>
  <p>${songs.filter(s=>s.artist===a).length} tracks</p>
  </button>`;
 }).join('');

 const albums=[...new Set(songs.map(s=>s.album))];
 $('albums').innerHTML=albums.map(a=>{
  const i=songs.findIndex(s=>s.album===a);
  return `<button class="card" onclick="browseAlbum(${i})">
  <div class="art">${musicIcon('music')}</div>
  <h3>${esc(a)}</h3>
  <p>${songs.filter(s=>s.album===a).length} tracks</p>
  </button>`;
 }).join('');
}

function browseArtist(i){
 ['genreFilter','languageFilter','albumFilter','rightsFilter']
 .forEach(id=>$(id).value='All');
 $('artistFilter').value=songs[i].artist;
 renderCatalogue();window.scrollTo(0,0);
}
function browseAlbum(i){
 ['genreFilter','languageFilter','artistFilter','rightsFilter']
 .forEach(id=>$(id).value='All');
 $('albumFilter').value=songs[i].album;
 renderCatalogue();window.scrollTo(0,0);
}

function canEdit(){
 if(user&&!cloudReady){
  alert('Please wait for your cloud library to load.');
  return false;
 }
 return true;
}

function createPlaylist(){
 if(!canEdit())return;
 const name=prompt('Enter playlist name:');
 if(!name||!name.trim())return;
 playlists.push({name:name.trim().slice(0,60),tracks:[]});
 save();render();
}

function openModal(html){
 $('modalContent').innerHTML=html;
 $('modal').classList.remove('hidden');
}
function closeModal(){
 $('modal').classList.add('hidden');
}

function showTrackActions(index){
 if(!valid(index))return;
 openModal(`<h2>${esc(songs[index].title)}</h2>
 <button class="sheetitem" onclick="enqueueTrack(${index},true)">${musicIcon('next')}Play next</button>
 <button class="sheetitem" onclick="enqueueTrack(${index})">${musicIcon('queue')}Add to queue</button>
 <button class="sheetitem" onclick="choosePlaylist(${index})">${musicIcon('plus')}Add to playlist</button>
 <button class="sheetitem" onclick="showLicence(${index})">${musicIcon('info')}Track credits and licence</button>`);
}

function enqueueTrack(index,first=false){
 if(!valid(index))return;
 queuedTracks=queuedTracks.filter(item=>item!==index);
 if(first)queuedTracks.unshift(index);else queuedTracks.push(index);
 prepareNext();
 showQueue();
}

function showQueue(){
 const entries=queuedTracks.filter(valid);
 const automatic=nextIndex(true);
 openModal(`<h2>Up next</h2>
 ${entries.length?`<ol class="musicQueue">${entries.map((index,position)=>`<li>
 <button class="queuedSong" onclick="playQueued(${index})"><strong>${esc(songs[index].title)}</strong><small>${esc(songs[index].artist)}</small></button>
 ${position?`<button aria-label="Move ${esc(songs[index].title)} up" onclick="moveQueued(${position})">${musicIcon('up')}</button>`:''}
 <button aria-label="Remove ${esc(songs[index].title)} from queue" onclick="removeQueued(${index})">${musicIcon('close')}</button></li>`).join('')}</ol>`:'<p class="empty">Your queue is empty.</p>'}
 ${started&&valid(automatic)&&!entries.includes(automatic)?`<p class="queueNext">Autoplay · ${esc(songs[automatic].title)}</p>`:''}`);
}

function moveQueued(position){
 [queuedTracks[position-1],queuedTracks[position]]=[queuedTracks[position],queuedTracks[position-1]];
 prepareNext();showQueue();
}

function removeQueued(index){
 queuedTracks=queuedTracks.filter(item=>item!==index);
 prepareNext();showQueue();
}

function playQueued(index){closeModal();void playSong(index,Boolean(mixQueue.length),[index],true)}

function choosePlaylist(i){
 if(!valid(i)||!canEdit())return;
 if(!playlists.length){
  if(confirm('Create a playlist first?')){
   createPlaylist();
   if(!playlists.length)return;
  }else return;
 }
 openModal('<h2>Add to Playlist</h2>'+
 playlists.map((p,j)=>`
 <button class="sheetitem" onclick="addToPlaylist(${j},${i})">
 ${musicIcon('music')}${esc(p.name)}</button>`).join(''));
}

function addToPlaylist(p,i){
 if(!playlists[p]||!valid(i)||!canEdit())return;
 if(!playlists[p].tracks.includes(i))
  playlists[p].tracks.push(i);
 save();render();closeModal();
}

function removeFromPlaylist(p,i){
 if(!playlists[p]||!canEdit())return;
 playlists[p].tracks=playlists[p].tracks.filter(x=>x!==i);
 save();render();openPlaylist(p);
}

function deletePlaylist(p){
 if(!canEdit()||!confirm('Delete this playlist?'))return;
 playlists.splice(p,1);
 save();render();closeModal();
}

function openPlaylist(p){
 const list=playlists[p];
 if(!list)return;
 const tracks=list.tracks.filter(valid);
 openModal(`<h2>${esc(list.name)}</h2>
 <p class="muted">${tracks.length} songs</p>`+
 (tracks.length?tracks.map(i=>`
 <div class="track">
 <button class="cover" aria-label="Play ${esc(songs[i].title)}" onclick="playSong(${i})">${trackArtwork(songs[i])}</button>
 <button class="details" onclick="playSong(${i})">
 <b>${esc(songs[i].title)}</b>
 <small>${esc(songs[i].artist)}</small></button>
 <button class="pill" onclick="removeFromPlaylist(${p},${i})">
 Remove</button></div>`).join(''):
 '<p class="empty">Add songs using ＋ in Discover.</p>')+
 `<p><button class="pill" onclick="deletePlaylist(${p})">
 Delete Playlist</button></p>`);
}

function creditLink(url,label){
 return url?.startsWith('https://')?`<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a></p>`:'';
}

function showLicence(i){
 if(!valid(i))return;
 const s=songs[i];
 openModal(`<h2>Track &amp; Licence</h2>
 <p><b>${esc(s.title)}</b><br>
 <span class="muted">${esc(s.artist)}</span></p>
 <p style="line-height:1.8;font-size:13px">
 <b>Album:</b> ${esc(s.album)}<br>
 <b>Genre:</b> ${esc(s.genre)}<br>
 <b>Status:</b> ${esc(s.rights)}<br>
 <b>Licence:</b> ${esc(s.licence)}<br>
 <b>Credit:</b> ${esc(s.credit)}</p>

 ${creditLink(s.sourceUrl,'Original track')}
 ${creditLink(s.licenceUrl,'Licence terms')}
 ${s.hasCredits?'':'<a href="MUSIC-RIGHTS.txt" target="_blank" rel="noopener">View catalogue credits and permissions</a>'}`);
}

/* VYBE ACCOUNT SYSTEM */

let smsTarget=null;
const usernameSetup=$('usernameSetup');
function normalizeUsername(value){
 const handle=value.trim().toLowerCase();
 if(!/^[a-z0-9_]{3,24}$/.test(handle))throw Error('Use 3–24 letters, numbers or underscores for your username.');
 return handle;
}
async function verifyUsernameAvailable(handle){
 const {data,error}=await db.rpc('vybe_username_available_v1414',{p_handle:handle});
 if(error)throw Error(error.code==='PGRST202'?'Username setup requires the database update.':error.message);
 if(!data)throw Error('This username is taken. Try another one.');
}
async function checkUsername(owner){
 const {data,error}=await db.from('vybe_social_profiles').select('handle').eq('user_id',owner.id).maybeSingle();
 if(user?.id!==owner.id||error||data?.handle)return;
 $('usernameStatus').textContent='';
 $('setupUsername').value=owner.user_metadata?.vybe_signup_handle||'';
 if(!usernameSetup.open)usernameSetup.showModal();
}
usernameSetup.addEventListener('cancel',event=>event.preventDefault());
$('usernameSetupForm').onsubmit=async event=>{
 event.preventDefault();
 const owner=user?.id;if(!owner)return;
 const button=$('saveUsername');button.disabled=true;$('usernameStatus').textContent='';
 try{
  const handle=normalizeUsername($('setupUsername').value);
  const {error}=await db.from('vybe_social_profiles')
   .upsert({user_id:owner,handle,display_name:handle,bio:''},{onConflict:'user_id',ignoreDuplicates:true});
  if(error)throw Error(error.code==='23505'?'This username is taken. Try another one.':error.message);
  if(owner===user?.id)usernameSetup.close();
 }catch(e){if(owner===user?.id)$('usernameStatus').textContent=e.message}
 finally{button.disabled=false}
};
async function otpAction(button,run){
 button.disabled=true;
 try{if(!await connectSupabase())throw Error(connectionIssue);await run()}
 catch(e){$('phoneMsg').textContent=e.message}finally{button.disabled=false}
}
$('otpSend').onclick=e=>otpAction(e.currentTarget,async()=>{
 const phone=$('phone').value.replace(/[ ()-]/g,'');
 if(!/^\+[1-9]\d{7,14}$/.test(phone))throw Error('Enter country code and number, such as +91 followed by 10 digits.');
 smsTarget=null;
 const owner=user?.id||null;
 const signup=!owner&&authMode==='signup';
 const handle=signup?normalizeUsername($('signupUsername').value):null;
 if(handle)await verifyUsernameAvailable(handle);
 const result=owner?await db.auth.updateUser({phone}):await db.auth.signInWithOtp({phone,options:{
  shouldCreateUser:signup,...(handle?{data:{vybe_signup_handle:handle}}:{})
 }});
 if(result.error){if(handle)await verifyUsernameAvailable(handle);throw result.error}
 smsTarget={phone,owner};$('phoneMsg').textContent='SMS requested. Enter the code here.';
});
$('otpVerify').onclick=e=>otpAction(e.currentTarget,async()=>{
 if(!smsTarget||smsTarget.owner!==(user?.id||null))throw Error('Request a new code first.');
 const {phone,owner}=smsTarget;
 const {data,error}=await db.auth.verifyOtp({phone,token:$('smsCode').value.trim(),type:owner?'phone_change':'sms'});
 if(error)throw error;
 smsTarget=null;$('smsCode').value='';$('phoneMsg').textContent='Number verified.';
 if(data.user)await activateUser(data.user);
 closeAuth();closeModal();
});
function linkPhone(){
 closeModal();openAuth();$('phoneBox').open=true;$('phone').focus();
}
function openAuth(mode='signin'){
 authMode=mode;
 $('authForm').hidden=!!user;$('authSwitch').hidden=!!user;$('phoneBox').open=!!user;
 $('authScreen').classList.remove('hidden');
 updateAuthScreen();
}

function closeAuth(){
 smsTarget=null;$('smsCode').value='';$('phoneMsg').textContent='';
 $('authScreen').classList.add('hidden');
 $('authMessage').textContent='';
}

function updateAuthScreen(){
 const signup=authMode==='signup';
 $('signupUsernameField').hidden=!signup||!!user;
 $('authHeading').textContent=signup?
 'Create account':'Sign in';
 $('authDescription').textContent=signup?
 'Confirm your email to activate your account.':
 '';
 $('authSubmit').textContent=signup?'Create account':'Sign in';
 $('authSwitch').textContent=signup?
 'Back to sign in':
 'Create an account';
 $('authPassword').autocomplete=signup?
 'new-password':'current-password';
 $('authMessage').textContent='';
}

function switchAuth(){
 authMode=authMode==='signin'?'signup':'signin';
 updateAuthScreen();
}

async function submitAuth(e){
 e.preventDefault();
 if(authBusy)return;
 if(!db && !await connectSupabase()){
  authFeedback(connectionIssue);
  return;
 }
 const email=$('authEmail').value.trim();
 const password=$('authPassword').value;
 const signup=authMode==='signup';
 authBusy=true;
 $('authSubmit').disabled=true;
 $('authMessage').textContent='Please wait...';
 try{
  let result;
  let handle;
  if(signup){
   handle=normalizeUsername($('signupUsername').value);
   await verifyUsernameAvailable(handle);
   result=await db.auth.signUp({
    email,password,
    options:{emailRedirectTo:location.origin+location.pathname,data:{vybe_signup_handle:handle}}
   });
  }else{
   result=await db.auth.signInWithPassword({email,password});
  }
  if(result.error){if(handle)await verifyUsernameAvailable(handle);throw result.error}
  if(signup&&!result.data.session){
   authFeedback('Account created. Check your email for the confirmation link, then return to VYBE and sign in.',true);
  }else{
   authFeedback('Signed in successfully.',true);
   if(result.data.user)await activateUser(result.data.user);
   closeAuth();
  }
 }catch(err){
  const message=err?.message||'Authentication failed.';
  authFeedback(message==='Load failed'?'Network request failed. Check your Supabase project is running, your internet connection, and that the project URL is correct.':message);
 }finally{
  authBusy=false;
  $('authSubmit').disabled=false;
 }
}

let activationQueue=Promise.resolve();
function activateUser(newUser){
 const run=activationQueue.then(()=>activateUserOnce(newUser));
 activationQueue=run.catch(()=>{});
 return run;
}
async function activateUserOnce(newUser){
 if(!db||!newUser)return;
 if(user&&user.id===newUser.id&&cloudReady){user=newUser;return;}
 if(user&&user.id!==newUser.id)await deactivateUser();

 if(!user)guestSnapshot=snapshot();
 user=newUser;
 void checkUsername(newUser).catch(error=>console.warn('Username check:',error));
 cloudReady=false;
 $('accountButton').textContent='My Account';
 $('libraryStatus').textContent='Loading your cloud library...';

 try{
  const [, {data,error}]=await Promise.all([
   loadCloudCatalogue(),
   db.from('user_libraries').select('likes,playlists,recent').eq('user_id',newUser.id).maybeSingle()
  ]);

  if(error)throw error;
  if(!user||user.id!==newUser.id)return;

  if(data){
   applyLibrary(data);
   cloudReady=true;
   $('libraryStatus').textContent='☁ Your cloud library';
  }else{
   const local=guestSnapshot;
   const hasLocal=local.likes.length||
    local.playlists.length||local.recent.length;

   let chosen={likes:[],playlists:[],recent:[]};
   if(hasLocal&&confirm(
    'Import your existing playlists, likes and recent songs into this account?'
   )){
    chosen=local;
   }

   const {error:writeError}=await db.from('user_libraries')
    .upsert({
     user_id:newUser.id,
     likes:chosen.likes,
     playlists:chosen.playlists,
     recent:chosen.recent
    },{onConflict:'user_id',ignoreDuplicates:true});

   if(writeError)throw writeError;
   const {data:stored,error:readError}=await db.from('user_libraries').select('likes,playlists,recent').eq('user_id',newUser.id).single();
   if(readError)throw readError;
   if(!user||user.id!==newUser.id)return;
   applyLibrary(stored);
   cloudReady=true;
   $('libraryStatus').textContent='☁ Your cloud library';
  }
 }catch(err){
  console.error(err);
  $('libraryStatus').textContent='⚠ Cloud loading failed';
  alert('Could not load your cloud library: '+err.message);
 }
}

async function deactivateUser(){
 clearTimeout(cloudTimer);
 if(cloudSaving){
  await new Promise(resolve=>{
   const check=()=>{
    if(!cloudSaving)resolve();
    else setTimeout(check,100);
   };
   check();
  });
 }
 mixRequest++;mixIndexes=[];mixQueue=[];mixCursor=-1;queuedTracks=[];$('mixResults').replaceChildren();setAssistantMode('music');
 playback=null;planned=null;streamEpoch++;streamLinks.clear();signing.clear();playbackFeedback('');audio.pause();audio.removeAttribute('src');audio.load();started=false;current=0;songs.length=0;updateMediaMetadata();initFilters();
 user=null;
 usernameSetup.close();
 closeNowPlaying();
 cloudReady=false;
 cloudRevision=0;
 if(guestSnapshot){
  applyLibrary(guestSnapshot);
  guestSnapshot=null;
 }
 $('accountButton').textContent='Account';
 $('libraryStatus').textContent='Your library is saved on this device.';
}

function openAccount(){
 if(!user){
  openAuth('signin');
  return;
 }
 openModal(`<h2>Account</h2>
 <div class="accountpanel">
 <p><b>Signed in as</b><br>${esc(user.email||user.phone||'VYBE User')}</p>
 <p class="muted">${cloudReady?'Your music library is linked to your account.':'Cloud library not loaded. Reopen the app to retry.'}</p>
 ${user.phone?'':'<p><button class="pill" onclick="linkPhone()">Link mobile number</button></p>'}
 <button class="primary" onclick="retryCloudSave()">
 Sync library</button>
 <p><button class="pill" onclick="signOut()">Sign out</button></p>
 <small>VYBE 15.0</small>
 </div>`);
}

async function retryCloudSave(){
 if(!cloudReady)return alert('Cloud library is not ready.');
 cloudRevision++;
 await flushCloud();
 alert($('libraryStatus').textContent);
}

async function signOut(){
 if(!db)return;
 if(!confirm('Log out of your VYBE account?'))return;
 if(cloudReady){
  cloudRevision++;
  await flushCloud();
  if($('libraryStatus').textContent.includes('failed')){
   alert('Cloud sync failed. Please retry before logging out.');
   return;
  }
 }
 const {error}=await db.auth.signOut();
 if(error)return alert(error.message);
 await deactivateUser();
 closeModal();
}

async function initAuth(){
 $('libraryStatus').textContent='Connecting to VYBE cloud...';
 if(!await connectSupabase()){
  $('libraryStatus').textContent='Local library mode. '+connectionIssue;
  return;
 }
 try{
  const {data,error}=await db.auth.getSession();
  if(error){
   console.warn('Supabase session:',error.message);
   $('libraryStatus').textContent='Local library ready. Sign in to sync.';
  }else if(data?.session?.user){
   await activateUser(data.session.user);
  }else{
   $('libraryStatus').textContent='Local library ready. Sign in to sync.';
  }
  db.auth.onAuthStateChange((event,session)=>{
   if(event==='SIGNED_OUT')setTimeout(()=>deactivateUser(),0);
   if(event==='SIGNED_IN'&&session?.user)
    setTimeout(()=>activateUser(session.user),0);
  });
 }catch(err){
  console.error('VYBE startup connection error:',err);
  $('libraryStatus').textContent='Local library ready. Cloud connection failed; retry by reloading.';
 }
}

setupMediaControls();
initFilters();
showTab('home');
applyLibrary({likes:safeRead('vybeLikes',[]),playlists:safeRead('vybePlaylists',[]),recent:safeRead('vybeRecent',[])});
initAuth();
