import {icon,setIcon} from './icons.js?v=14.4';
import {mountSocial} from './social.js?v=14.4';
import {mountReelCamera} from './reel-camera.js?v=14.3';
import {recordMetric} from './metrics.js?v=14';
import {mountCircle} from './circle.js?v=13';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
const db=createClient('https://tatpzzyzegquynfgaxoc.supabase.co','sb_publishable_yKjsocVguLbup2MuMJAasA_zey6hS-O');
const bucket=db.storage.from('vybe-media');
const reelCopies=db.storage.from('vybe-reel-copy');
window.addEventListener('appinstalled',()=>recordMetric(db,'install'));
const $=id=>document.getElementById(id);
const note=text=>{$('notice').textContent=text};

for (const [id, name, label] of [
 ['peopleTop', 'people', 'Find people'],
 ['activityTop', 'activity', 'Activity'],
 ['account', 'account', 'Account'],
 ['profileTop', 'profile', 'Your profile'],
 ['refresh', 'refresh', 'Refresh reels'],
 ['previousReel', 'up', 'Previous reel'],
 ['nextReel', 'down', 'Next reel']
]) setIcon($(id), name, label);

let tab='music',request=0,selectedReel=null,reelStyle='natural',videoFile=null,recordedSeconds=0,previewUrl='',soundUrl='',classifier=null;
const attached=new Map();
const feed=$('cards');
const reelPager=document.querySelector('.feedPager');
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
function moveReel(direction){
 const index=Math.round(feed.scrollTop/feed.clientHeight)+direction;
 feed.children[index]?.scrollIntoView({block:'start',behavior:reduceMotion.matches?'instant':'smooth'});
}
$('previousReel').onclick=()=>moveReel(-1);
$('nextReel').onclick=()=>moveReel(1);
$('latest').onclick=()=>{if(tab!=='feed')switchTab('feed')};
$('trending').onclick=()=>{if(tab!=='hot')switchTab('hot')};
feed.addEventListener('keydown',event=>{
 if(event.target!==feed)return;
 const direction={ArrowUp:-1,PageUp:-1,ArrowDown:1,PageDown:1}[event.key];
 if(!direction)return;
 event.preventDefault();
 moveReel(direction);
});
function syncPager(){
 const index=Math.round(feed.scrollTop/feed.clientHeight);
 $('previousReel').disabled=index<=0;
 $('nextReel').disabled=index>=feed.children.length-1;
}
feed.addEventListener('scroll',syncPager,{passive:true});

function prepareVideo(video) {
 if(!video.hasAttribute('src') && video.dataset.source) video.src=video.dataset.source;
}
const preloadObserver=new IntersectionObserver(entries=>{
 for(const {isIntersecting,target} of entries){
  if(!isIntersecting)continue;
  prepareVideo(target);
  preloadObserver.unobserve(target);
 }
},{root:$('cards'),rootMargin:'45% 0px'});
const observer=new IntersectionObserver(entries=>{
 for(const entry of entries){
  const video=entry.target;
  video.dataset.active=entry.intersectionRatio>=0.6?'yes':'no';
  if(video.dataset.active==='no'){video.pause();continue}
  if(!$('watch').hidden&&!document.hidden&&video.isConnected&&!video.dataset.userPaused&&!document.querySelector('.reelComments[open]')){
   prepareVideo(video);
   video.play().catch(()=>{});
  }
 }
},{root:$('cards'),threshold:[0,0.6]});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){stopClips();return}
 if($('watch').hidden||document.querySelector('.reelComments[open]'))return;
 const video=$('cards').querySelector('video[data-active="yes"]:not([data-user-paused])');
 if(video){prepareVideo(video);video.play().catch(()=>{});}
});
function stopClips(){
 for(const video of document.querySelectorAll('main video'))video.pause();
}
function stopTunes(){
 try{$('player').contentDocument?.querySelector('audio')?.pause()}catch{}
}
function bindSound(video,url){
 attached.get(video)?.pause();
 if(!url){attached.delete(video);video.muted=false;return}
 const sound=new Audio(url);
 sound.preload='none';
 attached.set(video,sound);
 video.muted=true;
}
function wire(video){
 video.addEventListener('play',()=>{
  stopTunes();
  document.querySelectorAll('main video').forEach(v=>{if(v!==video)v.pause()});
 });
 video.addEventListener('playing',()=>{
  const sound=attached.get(video);
  if(!sound)return;
  video.muted=true;
  if(Number.isFinite(sound.duration)&&video.currentTime>=sound.duration)return;
  sound.currentTime=video.currentTime;
  sound.play().catch(()=>{if(!video.paused)note('Soundtrack unavailable. Try play again.')});
 });
 for(const event of ['pause','waiting','ended','seeking'])
  video.addEventListener(event,()=>attached.get(video)?.pause());
 video.addEventListener('ratechange',()=>{
  const s=attached.get(video);if(s)s.playbackRate=video.playbackRate;
 });
 video.addEventListener('volumechange',()=>{
  const s=attached.get(video);if(s){s.volume=video.volume;video.muted=true}
 });
}
function switchTab(next){
 circle.close();const socialMode=['circle','status'].includes(next);$('circle').hidden=!socialMode;document.body.classList.toggle('statusMode',next==='status');$('circleHeading').textContent=next==='status'?'Status':'Chats';if(socialMode)circle.open();
 stopClips();if(!['music','search','library','discover','mix'].includes(next))stopTunes();
 request++;tab=next;note('');
 if(next!=='feed')selectedReel=null;
 const reelMode=next==='feed'||next==='hot';
 $('watch').hidden=!reelMode;
 document.body.classList.toggle('reelMode',reelMode);
 document.querySelector('meta[name="theme-color"]').content=reelMode?'#121718':'#101517';
 if(!reelMode)clearCards();
 if(next!=='create')reelCamera.close();
 $('create').hidden=next!=='create';
 const musicMode=['music','search','library','discover','mix'].includes(next);
 $('music').hidden=!musicMode;
 if(musicMode){const frame=$('player');const section=next==='music'?'home':next;const go=()=>frame.contentWindow.showTab?.(section);if(frame.contentWindow.showTab)go();else frame.addEventListener('load',go,{once:true});}
 for(const btn of document.querySelectorAll('nav button')){
  if(btn.dataset.tab===(musicMode&&next!=='mix'?'music':reelMode?'feed':next))btn.setAttribute('aria-current','page');
  else btn.removeAttribute('aria-current');
 }
 if(!$('watch').hidden)loadFeed();
}
document.querySelector('nav').onclick=e=>{
 const b=e.target.closest("button[data-tab]");if(b)switchTab(b.dataset.tab);
};
$('createStatus').onclick=()=>switchTab('status');$('createPlaylist').onclick=()=>{switchTab('library');$('player').contentWindow.createPlaylist?.()};
$('account').onclick=()=>{
 switchTab('music');
 const frame=$('player');
 if(frame.contentWindow.openAccount)frame.contentWindow.openAccount();
 else frame.addEventListener('load',()=>frame.contentWindow.openAccount?.(),{once:true});
};
$('feedSignIn').onclick=()=>$('account').click();
function clearCards(){
 for(const v of $('cards').querySelectorAll('video')){
  v.pause();observer.unobserve(v);preloadObserver.unobserve(v);attached.delete(v);
  v.removeAttribute('src');v.load();
 }
 feed.replaceChildren();$('watch').classList.remove('loaded');
 reelPager.hidden=true;
}
function reelButton(name,label,action){
 const button=document.createElement('button');
 button.type='button';
 setIcon(button,name,label);
 button.onclick=action;
 return button;
}
function card(item){
 const el=document.createElement('article');el.id='clip-'+item.id;
 const canLike=!item.starter&&!item.linked;
 el.dataset.style=item.reel_style||'natural';
 const start=Number(item.trim_start)||0,end=Number(item.trim_end)||0;
 const itemBucket=item.snapshot?reelCopies:bucket;
 const video=document.createElement('video');
 video.playsInline=true;video.preload='metadata';video.muted=true;
 video.dataset.source=item.videoUrl;
 if(item.poster)video.poster=item.poster;
 video.onloadedmetadata=()=>video.classList.toggle('vertical',video.videoHeight>video.videoWidth);
 const errorMessage=document.createElement('p');
 errorMessage.className='clipError';errorMessage.hidden=true;
 errorMessage.textContent='Video unavailable.';
 let retries=0, refreshing=false;
 video.onerror=async()=>{
  if(!video.isConnected||refreshing)return;
  if(item.video&&retries++<1){
   refreshing=true;
   try{
    const {data,error}=await itemBucket.createSignedUrl(item.video,120);
    if(!error&&data?.signedUrl&&video.isConnected){
     video.dataset.source=data.signedUrl;
     video.src=data.signedUrl;
     if(!$('watch').hidden&&!document.hidden&&!video.dataset.userPaused&&video.dataset.active==='yes')video.play().catch(()=>{});
     return;
    }
   }catch{}finally{refreshing=false}
  }
  if(video.isConnected)errorMessage.hidden=false;
 };
 video.addEventListener('playing',()=>{errorMessage.hidden=true});
 video.addEventListener('loadedmetadata',()=>{if(start>0&&start<video.duration)video.currentTime=start});
 video.addEventListener('timeupdate',()=>{
  if(end>start&&video.currentTime>=end)video.currentTime=start;
 });

 wire(video);
 if(item.soundUrl)bindSound(video,item.soundUrl);
 observer.observe(video);
 preloadObserver.observe(video);
 const caption=document.createElement('p');caption.textContent=item.caption;
 const mood=document.createElement('small');mood.textContent=item.mood;
 const meta=document.createElement('div');meta.className='caption';
 if(item.starter){
  const studio=document.createElement('div');studio.className='studioCredit';
  studio.append(icon('music'),'VYBE Studio');meta.append(studio);
 }
 meta.append(caption,mood);
 const actions=document.createElement('div');actions.className='rail';
 const heart=reelButton('heart','Like reel',()=>saveLike(!item.liked));
 const burst=document.createElement('div');
 burst.className='reelReaction';
 burst.setAttribute('aria-hidden','true');
 burst.append(icon('heart'));
 let reaction;
 function celebrate(){
  reaction?.cancel();
  const frames=reduceMotion.matches?[{opacity:1},{opacity:0}]:[
   {opacity:0,transform:'scale(.60)'},{opacity:1,transform:'scale(1.12)',offset:.28},
   {opacity:1,transform:'scale(1)',offset:.6},{opacity:0,transform:'scale(1.2)'}
  ];
  reaction=burst.animate(frames,{duration:reduceMotion.matches?240:650});
 }
 async function saveLike(liked){
  if(heart.disabled)return;
  if(liked===Boolean(item.liked)){if(liked)celebrate();return}
  heart.disabled=true;
  if(liked)celebrate();
  try{
   const {data}=await db.auth.getSession();
   if(!data.session){note('Sign in to like a reel.');return}
   const table=db.from('vybe_hearts');
   const {error}=liked?await table.insert({clip:item.id}):await table.delete().eq('clip',item.id).eq('fan',data.session.user.id);
   if(error)throw error;
   item.hearts=Math.max(0,(Number(item.hearts)||0)+(liked?1:-1));item.liked=liked;drawHeart();
  }catch(e){note(e.message)}finally{heart.disabled=false}
 }
 heart.className='heartAction';
 function drawHeart(){
  setIcon(heart,'heart',item.liked?'Unlike reel':'Like reel');
  heart.setAttribute('aria-pressed',String(Boolean(item.liked)));
  if(Number(item.hearts)>0){
   const count=document.createElement('span');count.className='count';count.textContent=item.hearts;
   heart.append(count);
   heart.setAttribute('aria-label',heart.title+', '+item.hearts+(Number(item.hearts)===1?' like':' likes'));
  }
 }
 drawHeart();
 const soundtrack=attached.get(video);
 if(soundtrack)soundtrack.muted=true;
 const playback=reelButton('play','Play reel',event=>{
  if(canLike&&event.detail){tapVideo();return}
  if(video.paused){delete video.dataset.userPaused;prepareVideo(video);video.play().catch(()=>{});}
  else{video.dataset.userPaused='yes';video.pause()}
 });
 playback.className='reelPlayback';
 let pendingTap=0;
 function tapVideo(){
  if(!canLike){playback.click();return}
  if(pendingTap){clearTimeout(pendingTap);pendingTap=0;saveLike(true);return}
  pendingTap=setTimeout(()=>{
   pendingTap=0;
   if(video.isConnected&&video.dataset.active==='yes'&&!document.querySelector('.reelComments[open]'))playback.click();
  },270);
 }
 video.onclick=tapVideo;
 video.addEventListener('ended',()=>{
  if(video.dataset.active!=='yes'||document.hidden||$('watch').hidden)return;
  video.currentTime=start;
  video.play().catch(()=>{});
 });
 for(const event of ['play','pause'])video.addEventListener(event,()=>{
  setIcon(playback,video.paused?'play':'pause',video.paused?'Play reel':'Pause reel');
  playback.classList.toggle('isPlaying',!video.paused);
 });
 const audioSource=soundtrack||video;
 const volume=reelButton('mute','Unmute reel',()=>{
  audioSource.muted=!audioSource.muted;
  setIcon(volume,audioSource.muted?'mute':'sound',audioSource.muted?'Unmute reel':'Mute reel');
  if(!audioSource.muted){
   if(video.paused)playback.click();
   else if(soundtrack&&soundtrack.paused){
    soundtrack.currentTime=video.currentTime;soundtrack.play().catch(()=>note('Tap Play to hear the soundtrack.'));
   }
  }
 });
 const commentButton=reelButton('comment','Comments',()=>{
  const resume=!video.paused;
  video.pause();
  return social.comments(item.id,()=>{
   if(resume&&video.isConnected&&video.dataset.active==='yes'&&!document.hidden)video.play().catch(()=>{});
  },delta=>{
   item.comments=Math.max(0,(Number(item.comments)||0)+delta);
   drawCount(commentButton,'comment','Comments',item.comments);
  });
 });
 function drawCount(button,symbol,label,value){
  setIcon(button,symbol,label);
  if(Number(value)>0){
   const count=document.createElement('span');count.className='count';count.textContent=value;
   button.append(count);button.setAttribute('aria-label',label+' · '+value);
  }
 }
 drawCount(commentButton,'comment','Comments',item.comments);
 const share=reelButton('repost','Repost to your profile',async()=>{
  if(share.disabled)return;
  share.disabled=true;
  const save=!item.shared;
  try{
   const {error}=await db.rpc('vybe_repost_v14',{p_target:item.id,p_save:save});
   if(error)throw error;
   item.shared=save;item.shares=Math.max(0,(Number(item.shares)||0)+(save?1:-1));drawShare();
   note(save?'Reposted to your VYBE profile.':'Repost removed.');
  }catch(error){note(error.message)}finally{share.disabled=false}
 });
 function drawShare(){
  drawCount(share,'repost',item.shared?'Remove repost':'Repost to your profile',item.shares);
  share.setAttribute('aria-pressed',String(Boolean(item.shared)));
 }
 drawShare();
 if(canLike)actions.append(heart);
 if(!item.starter)actions.append(commentButton);
 if(!item.guest)actions.append(share);
 if(!item.starter)actions.append(reelButton('add-status','Add reel to status',async()=>{
  try{await circle.status(item.id)}catch(e){note(e.message+' Open Chats to join first.')}
 }));
 actions.append(volume);
 if(item.starter)actions.append(reelButton('music','Use sound',()=>{
  switchTab('create');$('composer').querySelector('details').open=true;
  $('studioSound').value=item.id;selectSound();
 }));
 if(item.mine)actions.append(reelButton('remove','Delete reel',async()=>{
  if(!confirm('Delete your reel?'))return;
  const {error}=await db.from('vybe_clips').delete().eq('id',item.id);
  if(error){note(error.message);return}
  const removed=await bucket.remove([item.originalVideo||item.video,item.originalSound||item.sound].filter(Boolean));
  await loadFeed();
  if(removed.error)note('Reel removed. Media cleanup needs attention.');
 }));
 const progress=document.createElement('input');
 progress.type='range';progress.className='reelProgress';progress.min='0';progress.max='1000';progress.value='0';progress.disabled=true;
 progress.setAttribute('aria-label','Reel playback position');
 function updateProgress(){
  progress.disabled=!(end>start)&&(!Number.isFinite(video.duration)||video.duration<=0);
  if(progress.disabled)return;
  const length=(end>start?Math.min(end,video.duration||end):video.duration)-start;
  const time=Math.max(0,Math.min(1,(video.currentTime-start)/length));
  progress.value=String(Math.round(time*1000));
  progress.style.setProperty('--played',time*100+'%');
  const seconds=Math.floor(video.currentTime);
  progress.setAttribute('aria-valuetext',Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));
 }
 video.addEventListener('loadedmetadata',updateProgress);
 video.addEventListener('timeupdate',updateProgress);
 progress.oninput=()=>{
  if(!progress.disabled){video.currentTime=start+Number(progress.value)*((end>start?Math.min(end,video.duration||end):video.duration)-start)/1000;updateProgress()}
 };
 el.append(video,meta,actions,playback,errorMessage,burst,progress);
 return el;
}
async function requireMember(){
 const {data,error}=await db.auth.getSession();if(error)throw error;
 if(!data.session)throw Object.assign(Error('Sign in to use community features.'),{code:'sign-in-required'});
 const result=await db.from('vybe_pilot_members').select('user_id')
  .eq('user_id',data.session.user.id).maybeSingle();
 if(result.error)throw Error('Community access unavailable. Please contact support.');
 if(!result.data)throw Error('Verify your email to activate community access.');
 return data;
}
function appendStudioReels(guest=false,engagement=new Map()){
 for(const song of window.VYBE_TRACKS.filter(track=>track.reel)){
  feed.append(card({id:song.id,starter:true,guest,videoUrl:song.reel,poster:song.artwork,caption:song.title,mood:song.genre,hearts:0,...engagement.get(song.id)}));
 }
}
function showFeed(target){
 if(!feed.children.length)return;
 $('watch').classList.add('loaded');
 reelPager.hidden=feed.children.length<2;
 syncPager();
 if(target){
  const reel=document.getElementById('clip-'+target);
  if(reel)reel.scrollIntoView({block:'start'});
 }
}
async function loadFeed(){
 const seq=++request,hot=tab==='hot';
 clearCards();
 $('latest').setAttribute('aria-pressed',String(!hot));
 $('trending').setAttribute('aria-pressed',String(hot));
 const target=!hot?selectedReel:null;
 $('summary').textContent='Loading reels…';$('feedSignIn').hidden=true;
 try{
 await requireMember();
 const {data,error}=await db.rpc('vybe_feed',{hot});
 if(seq!==request)return;
 if(error)throw Error('Reels couldn’t load. Refresh to try again.');
 if(!data.length&&hot){$('summary').textContent='No trending reels yet.';return}
 const rows=data.slice();
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(target&&uuid.test(target)&&!rows.some(row=>row.id===target)){
  const {data:row}=await db.from('vybe_clips').select('id,caption,mood,video,sound').eq('id',target).eq('approved',true).maybeSingle();
  if(seq!==request)return;
  if(row)rows.push({...row,linked:true});
 }
 const demoIds=hot?[]:window.VYBE_TRACKS.filter(track=>track.reel).map(track=>track.id);
 const [media,metrics]=await Promise.all([
  rows.length?db.rpc('vybe_reel_media_v14',{p_clips:rows.map(row=>row.id)}):{data:[]},
  db.rpc('vybe_engagement_v14',{p_targets:[...rows.map(row=>row.id),...demoIds]})
 ]);
 if(media.error)throw media.error;
 if(seq!==request)return;
 const assets=new Map((media.data||[]).map(row=>[row.id,row]));
 const engagement=new Map((metrics.data||[]).map(row=>[row.target,row]));
 const signed=new Map();
 await Promise.all([[bucket,false],[reelCopies,true]].map(async([storage,snapshot])=>{
  const paths=[...new Set([...assets.values()].filter(row=>row.snapshot===snapshot).flatMap(row=>[row.video,row.sound].filter(Boolean)))];
  if(!paths.length)return;
  const response=await storage.createSignedUrls(paths,120);
  if(response.error)throw response.error;
  for(const item of response.data||[])signed.set(item.path,item.signedUrl);
 }));
 if(seq!==request)return;
 for(const row of rows){
  const asset=assets.get(row.id);
  if(asset&&signed.get(asset.video))feed.append(card({...row,...asset,...engagement.get(row.id),
   originalVideo:row.video,originalSound:row.sound,videoUrl:signed.get(asset.video),soundUrl:signed.get(asset.sound)}));
 }
 if(!hot)appendStudioReels(false,engagement);
 if(feed.children.length){
  showFeed(target);
  if(target&&!document.getElementById('clip-'+target))note('This reel is unavailable.');
 }else $('summary').textContent='No reels available yet.';
 }catch(e){
  if(seq!==request)return;
  $('summary').textContent=e.message;
  if(e.code==='sign-in-required'){
   $('feedSignIn').hidden=false;
   if(!hot){
    appendStudioReels(true);showFeed(target);
    if(target&&!document.getElementById('clip-'+target))note('Sign in to view this community reel.');
   }
  }
 }

}
$('refresh').onclick=()=>{note('');loadFeed()};
const preview=$('preview');
const trimStart=$('trimStart'),trimEnd=$('trimEnd');
const startRange=$('trimStartRange'),endRange=$('trimEndRange');
const editor=$('reelEditor');
const reelCamera=mountReelCamera({onRecorded:selectVideo,onOpen:()=>preview.pause()});
wire(preview);
function clipDuration(){
 return Number.isFinite(preview.duration)&&preview.duration>0?preview.duration:recordedSeconds;
}
function selectVideo(file,seconds=0){
 if(!file)return;
 if(file.size>25*1024*1024){$('cameraStatus').textContent='Choose a clip under 25 MB.';return}
 reelCamera.close();
 preview.pause();
 URL.revokeObjectURL(previewUrl);
 videoFile=file;recordedSeconds=seconds;
 previewUrl=URL.createObjectURL(file);
 preview.src=previewUrl;editor.hidden=false;
 trimStart.value='0';trimEnd.value='';
 startRange.value='0';
 $('trimLength').value='';
 $('cameraStatus').textContent='';
}
$('reelStyles').onclick=event=>{
 const button=event.target.closest('[data-style]');
 if(!button)return;
 reelStyle=button.dataset.style;
 $('editPreview').dataset.style=reelStyle;
 for(const option of $('reelStyles').querySelectorAll('button'))option.setAttribute('aria-pressed',String(option===button));
};
$('caption').oninput=()=>{$('previewCaption').textContent=$('caption').value};
function syncTrim(){
 const start=Number(trimStart.value),end=Number(trimEnd.value);
 startRange.value=String(start);
 endRange.value=String(end);
 $('trimLength').value=end-start>=.5?(end-start).toFixed(1)+' s':'';
}
preview.addEventListener('loadedmetadata',()=>{
 const end=clipDuration();
 if(!Number.isFinite(end)||end<=0){
  $('cameraStatus').textContent='Could not read this clip duration. Try an MP4 or record again.';
  return;
 }
 const limit=String(Math.floor(end*10)/10);
 for(const input of [trimStart,trimEnd,startRange,endRange])input.max=limit;
 trimEnd.value=limit;
 syncTrim();
});
preview.addEventListener('error',()=>{
 if(videoFile)$('cameraStatus').textContent='This video could not be opened. Try another file.';
});
startRange.oninput=()=>{
 trimStart.value=Math.max(0,Math.min(Number(startRange.value),Number(trimEnd.value)-.5)).toFixed(1);
 preview.currentTime=Number(trimStart.value);syncTrim();
};
endRange.oninput=()=>{
 trimEnd.value=Math.min(clipDuration(),Math.max(Number(endRange.value),Number(trimStart.value)+.5)).toFixed(1);
 if(preview.currentTime>Number(trimEnd.value))preview.currentTime=Number(trimStart.value);
 syncTrim();
};
trimStart.onchange=()=>{if(videoFile&&trimStart.validity.valid)preview.currentTime=Number(trimStart.value);syncTrim()};
trimEnd.onchange=syncTrim;
$('playTrim').onclick=()=>{
 if(!videoFile)return;
 preview.currentTime=Number(trimStart.value);
 preview.play().catch(()=>$('cameraStatus').textContent='Could not play this clip.');
};
preview.addEventListener('timeupdate',()=>{
 const end=Number(trimEnd.value),start=Number(trimStart.value);
 if(end>start&&preview.currentTime>=end)preview.pause();
});
for(const id of ['pick','camera'])$(id).onchange=event=>{
 selectVideo(event.target.files[0]);
 event.target.value='';
};
const studio=$('studioSound');
for(const s of window.VYBE_TRACKS.filter(t=>t.reuse))studio.add(new Option(s.title,s.id));
function selectSound(){const s=window.VYBE_TRACKS.find(t=>t.id===studio.value);
 $('track').value='';$('preview').pause();URL.revokeObjectURL(soundUrl);soundUrl='';bindSound($('preview'),s?.url||'')}
studio.onchange=selectSound;
$('track').onchange=()=>{studio.value='';
 $('preview').pause();URL.revokeObjectURL(soundUrl);
 const f=$('track').files[0];soundUrl=f?URL.createObjectURL(f):'';
 bindSound($('preview'),soundUrl);
};
$('ai').onclick=async()=>{
 const caption=$('caption').value.trim();
 if(!caption){$('aiNote').textContent='Write a caption first.';return}
 $('ai').disabled=true;$('aiNote').textContent='Loading the mood model…';
 try{
  const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2');
  env.allowLocalModels=false;env.backends.onnx.wasm.numThreads=1;
  classifier??=await pipeline('zero-shot-classification','Xenova/mobilebert-uncased-mnli');
  const result=await classifier(caption,['relaxed','energetic','dreamy','funny']);
  const labels={relaxed:'Chill',energetic:'Hype',dreamy:'Dreamy',funny:'Funny'};
  if($('caption').value.trim()===caption)$('mood').value=labels[result.labels[0]];
  $('aiNote').textContent='Mood suggestion ready. You can change it.';
 }catch{$('aiNote').textContent='AI unavailable here. Choose a mood manually.'}
 finally{$('ai').disabled=false}
};
$('composer').onsubmit=async e=>{
 e.preventDefault();const submit=$('publish');if(submit.disabled)return;
 submit.disabled=true;$('clipSubmission').textContent='Preparing reel…';
 const uploaded=[];let insertStarted=false;
 try{
  const data=await requireMember();
  const seconds=clipDuration();
  let audio=$('track').files[0];
  const song=window.VYBE_TRACKS.find(t=>t.id===studio.value&&t.reuse);
  if(song){const response=await fetch(song.url);if(!response.ok)throw Error('Could not load selected track.');
   audio=new File([await response.blob()],song.id+'.mp3',{type:'audio/mpeg'})}
  if(!videoFile||!Number.isFinite(seconds)||seconds<=0||seconds>=60)
   throw Error('Choose a playable clip under 60 seconds.');
  if([videoFile,audio].some(f=>f&&f.size>25*1024*1024))throw Error('Each file must be 25 MB or smaller.');
  const caption=$('caption').value.trim(),mood=$('mood').value;
  if(!caption)throw Error('Add a caption first.');
  const trim_start=Number($('trimStart').value),trim_end=Number($('trimEnd').value);
  if(trim_start<0||trim_end>seconds||Number((trim_end-trim_start).toFixed(3))<.5)throw Error('Choose a trim range of at least half a second.');
  const id=crypto.randomUUID(),base=data.session.user.id+'/'+id+'/';
  const video=base+'video',sound=audio?base+'sound':null;
  $('clipSubmission').textContent='Uploading video…';
  for(const [path,file] of [[video,videoFile],[sound,audio]]){
   if(!file)continue;
   const {error}=await bucket.upload(path,file,{contentType:file.type});
   if(error)throw error;uploaded.push(path);
  }
  insertStarted=true;
  const {error,status}=await db.from('vybe_clips').insert({id,caption,mood,video,sound,reel_style:reelStyle,trim_start,trim_end,moderation_consent:true});
  if(error){if(status>=400&&status<500)insertStarted=false;throw error}
  $('composer').reset();reelCamera.close();$('preview').pause();$('preview').removeAttribute('src');$('preview').load();
  bindSound($('preview'),'');$('reelEditor').hidden=true;videoFile=null;recordedSeconds=0;
  $('previewCaption').textContent='';$('reelStyles').querySelector('[data-style=natural]').click();
  URL.revokeObjectURL(previewUrl);URL.revokeObjectURL(soundUrl);
  $('clipSubmission').textContent='Reel submitted. Check its status on your profile.';
 }catch(err){
  if(uploaded.length&&!insertStarted)await bucket.remove(uploaded);
  $('clipSubmission').textContent=insertStarted?'Check your profile before retrying. '+err.message:err.message;
 }finally{submit.disabled=false}
};
function showReel(id){
 selectedReel=id;
 switchTab('feed');
}
const social=mountSocial({db,member:requireMember,watch:showReel,openLibrary:()=>switchTab('library'),createReel:()=>switchTab('create')});
$('socialProfile').onclick=()=>social.profile();
$('profileTop').onclick=async()=>{
 const {data}=await db.auth.getSession();
 if(data.session)social.profile();else $('account').click();
};
$("peopleTop").onclick=()=>social.discover();$("activityTop").onclick=()=>social.activity();
const circle=mountCircle({db,member:requireMember,watch:showReel,notice:note,login:()=>$('account').click()});
let circleSession='';
db.auth.onAuthStateChange((event,session)=>{
 const next=session?.user?.id||'';
 if(next!==circleSession){circleSession=next;circle.close();if(next&&['circle','status'].includes(tab))setTimeout(()=>circle.open(),0)}
 if(event==='SIGNED_OUT'){circle.close();if(['circle','status'].includes(tab))note('Sign in to open Circle.')}
 if(event==='SIGNED_OUT'||event==='SIGNED_IN'){
  clearCards();request++;
  if(tab==='feed'||tab==='hot')setTimeout(loadFeed,0);
 }
});
switchTab('music');
