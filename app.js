import {icon,setIcon} from './icons.js?v=14.4';
import {mountSocial} from './social.js?v=14.4';
import {mountReelCamera} from './reel-camera.js?v=14.15';
import {applyFrame,mountReelEditor,renderReelCaption} from './reel-edit.js?v=15.0';
import {recordMetric} from './metrics.js?v=14';
import {mountCircle} from './circle.js?v=15.0';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
const db=createClient('https://tatpzzyzegquynfgaxoc.supabase.co','sb_publishable_yKjsocVguLbup2MuMJAasA_zey6hS-O');
const bucket=db.storage.from('vybe-media');
const reelCopies=db.storage.from('vybe-reel-copy');
const musicStorage=db.storage.from('vybe-music');
window.addEventListener('appinstalled',()=>recordMetric(db,'install'));
const $=id=>document.getElementById(id);
const note=text=>{$('notice').textContent=text};

for (const [id, name, label] of [
 ['peopleTop', 'people', 'Find people'],
 ['activityTop', 'activity', 'Activity'],
 ['account', 'account', 'Account'],
 ['profileTop', 'profile', 'Your profile'],
 ['createFromFeed', 'camera', 'Create a reel'],
 ['previousReel', 'up', 'Previous reel'],
 ['nextReel', 'down', 'Next reel']
]) setIcon($(id), name, label);

let tab='music',beforeCreate='music',request=0,selectedReel=null,classifier=null;
const attached=new Map();
const feed=$('cards');
const reelPager=document.querySelector('.feedPager');
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
 try{$('player').contentWindow?.pauseMusic?.()}catch{}
}
function bindSound(video,url,{soundStart=0,videoStart=0}={}){
 const previous=attached.get(video);
 if(previous){previous.pause();previous.removeAttribute('src');previous.load()}
 if(!url){attached.delete(video);video.muted=false;return}
 const sound=new Audio(url);
 sound.preload='none';
 sound.dataset.soundStart=String(soundStart);
 sound.dataset.videoStart=String(videoStart);
 attached.set(video,sound);
 video.muted=true;
}
function wire(video){
 video.addEventListener('play',()=>{
  stopTunes();
  document.querySelectorAll('main video').forEach(v=>{if(v!==video)v.pause()});
 });
 function syncSound(){
  const sound=attached.get(video);
  if(!sound||video.paused||video.seeking)return;
  video.muted=true;
  const position=Math.max(0,video.currentTime-Number(sound.dataset.videoStart)+Number(sound.dataset.soundStart));
  if(Number.isFinite(sound.duration)&&position>=sound.duration){sound.pause();return}
  sound.currentTime=position;
  sound.play().catch(()=>{if(!video.paused&&attached.get(video)===sound)note('Soundtrack unavailable. Try play again.')});
 }
 video.addEventListener('playing',syncSound);
 video.addEventListener('seeked',syncSound);
 for(const event of ['pause','waiting','ended','seeking'])
  video.addEventListener(event,()=>attached.get(video)?.pause());
 video.addEventListener('ratechange',()=>{
  const s=attached.get(video);if(s)s.playbackRate=video.playbackRate;
 });
 video.addEventListener('volumechange',()=>{
  const s=attached.get(video);if(s){s.volume=video.volume;video.muted=true}
 });
}
window.addEventListener('message',event=>{
 const player=$('player');
 if(event.source!==player.contentWindow||event.origin!==location.origin)return;
 if(event.data?.type==='vybe-lyrics-view'){
  document.body.classList.toggle('fullLyrics',event.data.open===true&&!$('music').hidden);
 }else if(event.data?.type==='vybe-assistant-open'&&tab==='mix'&&['circle','create','feed'].includes(event.data.target)){
  switchTab(event.data.target);
 }
});
function switchTab(next){
 if(next==='create'&&tab==='create')return;
 if(next==='create')beforeCreate=tab;
 closeStatusViewer();
 circle.close();const socialMode=['circle','status'].includes(next);$('circle').hidden=!socialMode;document.body.classList.toggle('statusMode',next==='status');$('circleHeading').textContent=next==='status'?'Status':'Chats';if(socialMode)circle.open();
 stopClips();if(['feed','hot','create'].includes(next))stopTunes();
 request++;tab=next;note('');
 if(next!=='feed')selectedReel=null;
 const reelMode=next==='feed'||next==='hot';
 $('watch').hidden=!reelMode;
 document.body.classList.toggle('reelMode',reelMode);
 document.querySelector('meta[name="theme-color"]').content=reelMode?'#171322':'#f6f5fa';
 $('openStatus').textContent=next==='status'?'Back to Chats':'Status';
 if(!reelMode)clearCards();
 document.body.classList.toggle('createMode',next==='create');
 if(next!=='create'){reelCamera.close();reelEditor.pause()}
 $('create').hidden=next!=='create';
 if(next==='create')reelEditor.enter();
 const musicMode=['music','search','library','discover','mix'].includes(next);
 $('music').hidden=!musicMode;
 if(!musicMode)document.body.classList.remove('fullLyrics');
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
$('account').onclick=()=>{
 switchTab('music');
 const frame=$('player');
 if(frame.contentWindow.openAccount)frame.contentWindow.openAccount();
 else frame.addEventListener('load',()=>frame.contentWindow.openAccount?.(),{once:true});
};
$('feedSignIn').onclick=()=>$('account').click();
$('createFromFeed').onclick=()=>switchTab('create');
$('openStatus').onclick=()=>switchTab(tab==='status'?'circle':'status');
$('exitCapture').onclick=()=>switchTab(beforeCreate);
$('reelCamera').addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('deviceAccess').open)switchTab(beforeCreate)});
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
function reelOwner(path){
 const owner=path?.split('/')[0];
 return uuid.test(owner||'')?owner:null;
}
async function hydrateReelAuthors(rows,seq){
 const owners=[...new Set(rows.map(row=>reelOwner(row.video)).filter(Boolean))];
 if(!owners.length)return;
 const result=await db.from('vybe_social_profiles').select('user_id,handle,display_name,avatar_path').in('user_id',owners);
 if(result.error||seq!==request)return;
 const profiles=new Map((result.data||[]).map(person=>[person.user_id,person]));
 const photoPaths=[...new Set([...profiles.values()].map(person=>person.avatar_path).filter(Boolean))];
 const photos=photoPaths.length?await db.storage.from('vybe-profile').createSignedUrls(photoPaths,120):{data:[]};
 if(seq!==request)return;
 const avatars=new Map((photos.data||[]).map(photo=>[photo.path,photo.signedUrl]));
 for(const row of rows){
  const person=profiles.get(reelOwner(row.video));
  const identity=document.getElementById('clip-'+row.id)?.querySelector('.reelCreator');
  if(!person||!identity)continue;
  const creator=document.createElement('button');
  creator.className='reelCreatorLink';
  creator.type='button';
  creator.setAttribute('aria-label','View profile of '+(person.display_name||person.handle));
  creator.onclick=()=>social.profile(person.user_id);
  creator.append(reelAvatar(person.display_name||person.handle,avatars.get(person.avatar_path)));
  const label=document.createElement('span');
  label.textContent=person.handle?'@'+person.handle:person.display_name;
  creator.append(label);
  identity.replaceChildren(creator);
 }
}
function reelAvatar(name,url){
 const avatar=document.createElement('span');
 avatar.className='reelCreatorAvatar';
 if(url){
  const image=document.createElement('img');
  image.src=url;image.alt='';image.loading='lazy';
  avatar.append(image);
 }else if(name){
  avatar.textContent=Array.from(name.trim())[0]?.toUpperCase()||'';
 }else avatar.append(icon('wave'));
 return avatar;
}
function soundtrackCredit(item){
 if(!item.music_title)return null;
 const details=document.createElement('details'), summary=document.createElement('summary'), credit=document.createElement('p');
 details.className='reelMusicCredit';
 summary.textContent='Sound credits';
 credit.textContent=[item.music_credit||item.music_title+' by '+item.music_artist,item.music_licence,'Excerpt'].filter(Boolean).join(' · ');
 details.append(summary,credit);
 for(const [url,label] of [[item.music_source_url,'Original track'],[item.music_licence_url,'Licence terms']]){
  if(!url?.startsWith('https://'))continue;
  const link=document.createElement('a');
  link.href=url;link.textContent=label;link.target='_blank';link.rel='noopener noreferrer';
  details.append(link);
 }
 if(!item.music_source_url||!item.music_licence_url){
  const link=document.createElement('a');
  link.href='./MUSIC-RIGHTS.txt';link.textContent='Catalogue credits';link.target='_blank';link.rel='noopener noreferrer';
  details.append(link);
 }
 return details;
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
 const errorMessage=document.createElement('div');
 errorMessage.className='clipError';errorMessage.hidden=true;
 const unavailable=document.createElement('p');unavailable.textContent='Video unavailable';
 const retry=document.createElement('button');retry.type='button';retry.textContent='Try again';retry.onclick=loadFeed;
 errorMessage.append(unavailable,retry);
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
 if(item.soundUrl)bindSound(video,item.soundUrl,item.edit_state?{soundStart:item.edit_state.sound_start,videoStart:start}:{});
 observer.observe(video);
 preloadObserver.observe(video);
 const meta=document.createElement('div');meta.className='caption';
 const creator=document.createElement('div');creator.className='reelCreator';
 const name=document.createElement('span');
 name.textContent=item.starter?'VYBE Studio':item.mine?'Your reel':'VYBE member';
 creator.append(item.starter?reelAvatar():reelAvatar('V'),name);
 const caption=document.createElement('p');
 const text=item.caption||'';
 caption.id='reel-caption-'+item.id;
 caption.textContent=text;
 meta.append(creator,caption);
 if(Array.from(text).length>80){
  const short=Array.from(text).slice(0,77).join('').trimEnd()+'…';
  caption.textContent=short;
  const more=document.createElement('button');
  more.type='button';more.className='reelCaptionToggle';
  more.textContent='More';
  more.setAttribute('aria-expanded','false');
  more.setAttribute('aria-controls',caption.id);
  more.onclick=()=>{
   const expanded=more.getAttribute('aria-expanded')==='true';
   more.setAttribute('aria-expanded',String(!expanded));
   more.textContent=expanded?'More':'Less';
   caption.textContent=expanded?short:text;
  };
  meta.append(more);
 }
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
  if(item.music_track_id&&!soundtrack){note('This soundtrack is currently unavailable.');return}
  audioSource.muted=!audioSource.muted;
  updateVolume();
  if(!audioSource.muted){
   if(video.paused)playback.click();
   else if(soundtrack&&soundtrack.paused){
    soundtrack.currentTime=Math.max(0,video.currentTime-Number(soundtrack.dataset.videoStart)+Number(soundtrack.dataset.soundStart));soundtrack.play().catch(()=>note('Tap Play to hear the soundtrack.'));
   }
  }
 });
 function updateVolume(){
  setIcon(volume,audioSource.muted?'mute':'sound',audioSource.muted?'Unmute reel':'Mute reel');
  const label=document.createElement('span');
  label.textContent=item.music_title?item.music_title+' · '+item.music_artist:item.music_track_id?'Soundtrack unavailable':item.starter?item.caption+' · VYBE Studio':item.soundUrl?'Added soundtrack':'Original audio';
  volume.append(label);
  volume.setAttribute('aria-pressed',String(!audioSource.muted));
 }
 volume.className='reelAudio';
 updateVolume();
 meta.append(volume);
 const musicCredit=soundtrackCredit(item);
 if(musicCredit)meta.append(musicCredit);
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
  if(item.guest){note('Join VYBE or sign in to repost to your profile.');return}
  if(share.disabled)return;
  share.disabled=true;
  const save=!item.shared;
  try{
   const {data,error}=await db.rpc('vybe_repost_v14',{p_target:item.id,p_save:save});
   if(error)throw error;
   if(typeof data!=='boolean'||data!==save)throw Error('The server did not confirm the repost.');
   if(data!==Boolean(item.shared))item.shares=Math.max(0,(Number(item.shares)||0)+(data?1:-1));
   item.shared=data;drawShare();
   if(share.isConnected)note(data?'Reposted to your VYBE profile.':'Repost removed from your profile.');
   await refreshRepost();
  }catch(error){
   if(share.isConnected)note('Could not confirm your repost. '+(error.message||'Try again.'));
   await refreshRepost();
  }finally{share.disabled=false}

 });
 share.className='repostAction';
 async function refreshRepost(){
  try{
   const {data,error}=await db.rpc('vybe_engagement_v14',{p_targets:[item.id]});
   const confirmed=!error&&data?.find(row=>row.target===item.id);
   if(confirmed){item.shared=confirmed.shared;item.shares=confirmed.shares;drawShare()}
  }catch{}
 }
 function drawShare(){
  const label=item.guest?'Sign in to repost':item.shared?'Remove repost':'Repost to your profile';
  drawCount(share,'repost',label,item.guest?0:item.shares);
  share.setAttribute('aria-pressed',String(!item.guest&&Boolean(item.shared)));
 }
 drawShare();
 if(canLike)actions.append(heart);
 if(!item.starter)actions.append(commentButton);
 actions.append(share);
 if(!item.starter)actions.append(reelButton('add-status','Add reel to status',async()=>{
  try{await circle.status(item.id)}catch(e){note(e.message+' Open Chats to join first.')}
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
 if(item.edit_state){
  const stage=document.createElement('div');stage.className='reelMediaStage';
  const frame=document.createElement('div');frame.className='reelFrame';
  frame.append(video);stage.append(frame);el.append(stage);
  applyFrame(frame,video,item.edit_state,item.reel_style);
  const draw=()=>renderReelCaption(frame,video,item.edit_state,item.caption,start);
  for(const event of ['loadedmetadata','timeupdate','seeked'])video.addEventListener(event,draw);
 }else el.append(video);
 el.append(meta,actions,playback,errorMessage,burst,progress);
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
async function reelMedia(ids){
 for(const name of ['vybe_reel_media_v150','vybe_reel_media_v1410','vybe_reel_media_v147']){
  const response=await db.rpc(name,{p_clips:ids});
  if(response.error?.code!=='PGRST202')return response;
 }
 return db.rpc('vybe_reel_media_v14',{p_clips:ids});
}
async function signReelMusic(items){
 const paths=[...new Set(items.map(item=>item.music_audio_path).filter(Boolean))];
 if(!paths.length)return new Map();
 try{
  const {data}=await musicStorage.createSignedUrls(paths,300);
  return new Map((data||[]).filter(item=>item.signedUrl).map(item=>[item.path,item.signedUrl]));
 }catch{return new Map()}
}
async function loadFeed(){
 const seq=++request,hot=tab==='hot';
 clearCards();
 $('latest').setAttribute('aria-pressed',String(!hot));
 $('trending').setAttribute('aria-pressed',String(hot));
 const target=!hot?selectedReel:null;
 $('summary').textContent='Loading reels…';$('feedSignIn').hidden=true;$('refresh').hidden=true;
 try{
 await requireMember();
 const {data,error}=await db.rpc('vybe_feed',{hot});
 if(seq!==request)return;
 if(error)throw Error('Reels couldn’t load. Refresh to try again.');
 if(!data.length&&hot){$('summary').textContent='No trending reels yet.';return}
 const rows=data.slice();
 if(target&&uuid.test(target)&&!rows.some(row=>row.id===target)){
  const {data:row}=await db.from('vybe_clips').select('id,caption,mood,video,sound').eq('id',target).eq('approved',true).maybeSingle();
  if(seq!==request)return;
  if(row)rows.push({...row,linked:true});
 }
 const demoIds=hot?[]:window.VYBE_TRACKS.filter(track=>track.reel).map(track=>track.id);
 const [media,metrics]=await Promise.all([
  rows.length?reelMedia(rows.map(row=>row.id)):{data:[]},
  db.rpc('vybe_engagement_v14',{p_targets:[...rows.map(row=>row.id),...demoIds]})
 ]);
 if(media.error)throw media.error;
 if(seq!==request)return;
 const assets=new Map((media.data||[]).map(row=>[row.id,row]));
 const engagement=new Map((metrics.data||[]).map(row=>[row.target,row]));
 const signed=new Map();
 const [musicUrls]=await Promise.all([signReelMusic([...assets.values()]),...[[bucket,false],[reelCopies,true]].map(async([storage,snapshot])=>{
  const paths=[...new Set([...assets.values()].filter(row=>row.snapshot===snapshot).flatMap(row=>[row.video,row.sound].filter(Boolean)))];
  if(!paths.length)return;
  const response=await storage.createSignedUrls(paths,120);
  if(response.error)throw response.error;
  for(const item of response.data||[])signed.set(item.path,item.signedUrl);
 })]);
 if(seq!==request)return;
 for(const row of rows){
  const asset=assets.get(row.id);
  if(asset&&signed.get(asset.video))feed.append(card({...row,...asset,...engagement.get(row.id),
   originalVideo:row.video,originalSound:row.sound,videoUrl:signed.get(asset.video),soundUrl:asset.music_track_id?musicUrls.get(asset.music_audio_path):signed.get(asset.sound)}));
 }
 if(!hot)appendStudioReels(false,engagement);
 if(feed.children.length){
  showFeed(target);
  void hydrateReelAuthors(rows,seq).catch(()=>{});
  if(target&&!document.getElementById('clip-'+target))note('This reel is unavailable.');
 }else $('summary').textContent='No reels available yet.';
 }catch(e){
  if(seq!==request)return;
  $('summary').textContent=e.message;
  $('refresh').hidden=e.code==='sign-in-required';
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
const reelCamera=mountReelCamera({onRecorded:(...args)=>reelEditor.selectVideo(...args)});
const reelEditor=mountReelEditor({
 camera:reelCamera,bindSound,stopTunes,
 async findSongs(term){
  await requireMember();
  const {data,error}=await db.rpc('vybe_reel_sound_search_v1410',{p_query:term});
  if(error)throw Error(error.code==='PGRST202'?'Run the Studio Sounds database update to search songs.':'Song search is unavailable. Try again.');
  return data||[];
 },
 async previewSong(track){
  const {data,error}=await musicStorage.createSignedUrl(track.audio_path,900);
  if(error||!data?.signedUrl)throw Error('Could not preview this track. Choose another song or try again.');
  return data.signedUrl;
 }
});
wire($('preview'));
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
 e.preventDefault();const submit=$('publish');if(submit.disabled||!reelEditor.inReview)return;
 submit.disabled=$('backToEdit').disabled=true;$('clipSubmission').textContent='Preparing reel…';
 const uploaded=[];let insertStarted=false;
 try{
  const data=await requireMember();
  const videoFile=reelEditor.file;
  const {start:trim_start,end:trim_end}=reelEditor.trim();
  const edit_state=reelEditor.edit();
  if(!videoFile||!reelEditor.validWindow())throw Error('Choose a playable clip under 60 seconds and a trim of at least half a second.');
  const caption=$('caption').value.trim(),mood=$('mood').value;
  if(!caption)throw Error('Add a caption first.');
  const audio=reelEditor.audioFile;
  const song=reelEditor.song;
  const reel_style=reelEditor.style;
  if(song){
   const {data:allowed,error}=await db.rpc('vybe_can_attach_music_v1410',{p_track:song.id});
   if(error||!allowed)throw Error('This track is no longer available for Reels. Go back and choose another soundtrack.');
  }
  if([videoFile,audio].some(f=>f&&f.size>25*1024*1024))throw Error('Each file must be 25 MB or smaller.');
  const id=crypto.randomUUID(),base=data.session.user.id+'/'+id+'/';
  const video=base+'video',sound=audio?base+'sound':null;
  $('clipSubmission').textContent='Uploading video…';
  for(const [path,file] of [[video,videoFile],[sound,audio]]){
   if(!file)continue;
   const {error}=await bucket.upload(path,file,{contentType:file.type});
   if(error)throw error;uploaded.push(path);
  }
  insertStarted=true;
  const {error,status}=await db.from('vybe_clips').insert({id,caption,mood,video,sound,reel_style,trim_start,trim_end,edit_state,music_track_id:song?.id||null,moderation_consent:true});
  if(error){if(status>=400&&status<500)insertStarted=false;throw error}
  reelEditor.reset();
  $('clipSubmission').textContent='Reel submitted. Check its status on your profile.';
 }catch(err){
  if(uploaded.length&&!insertStarted)await bucket.remove(uploaded);
  $('clipSubmission').textContent=err.code==='PGRST204'?'Reel editing setup is incomplete. Apply the database update and retry.':insertStarted?'Check your profile before retrying. '+err.message:err.message;
 }finally{submit.disabled=$('backToEdit').disabled=false}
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
const statusViewer=$('statusViewer'),statusVideo=$('statusVideo'),statusMessage=$('statusViewerMessage');
const statusFrame=$('statusFrame'),statusPlay=$('statusPlay');
let statusRequest=0,statusStart=0,statusEnd=0,statusItem=null;
setIcon($('closeStatusViewer'),'close','Close status');
wire(statusVideo);
statusPlay.onclick=()=>{if(statusVideo.paused)statusVideo.play().catch(()=>{});else statusVideo.pause()};
statusVideo.addEventListener('play',()=>{statusPlay.textContent='Pause'});
statusVideo.addEventListener('pause',()=>{statusPlay.textContent='Play'});
function resetStatusVideo(){
 statusRequest++;
 statusStart=statusEnd=0;
 statusItem=null;
 statusFrame.querySelector('.videoCaption')?.remove();
 statusVideo.pause();
 bindSound(statusVideo,null);
 statusVideo.removeAttribute('src');
 statusVideo.load();
 statusFrame.hidden=statusPlay.hidden=true;
 $('statusMusicCredit').replaceChildren();
 applyFrame(statusFrame,statusVideo,null);
 statusVideo.removeAttribute('data-style');
 statusMessage.textContent='';
}
function closeStatusViewer(){
 resetStatusVideo();
 if(statusViewer.open)statusViewer.close();
}
$('closeStatusViewer').onclick=closeStatusViewer;
statusViewer.addEventListener('cancel',event=>{event.preventDefault();closeStatusViewer()});
statusVideo.addEventListener('loadedmetadata',()=>{if(statusStart)statusVideo.currentTime=statusStart});
statusVideo.addEventListener('timeupdate',()=>{
 if(statusEnd>statusStart&&statusVideo.currentTime>=statusEnd)statusVideo.currentTime=statusStart;
 renderReelCaption(statusFrame,statusVideo,statusItem?.edit_state,statusItem?.caption,statusStart);
});
statusVideo.addEventListener('ended',()=>{
 if(!statusViewer.open||tab!=='status')return;
 statusVideo.currentTime=statusStart;
 statusVideo.play().catch(()=>{});
});
statusVideo.addEventListener('error',()=>{
 if(statusViewer.open&&statusVideo.hasAttribute('src'))statusMessage.textContent='This status video couldn’t play. Close it and try again.';
});
async function watchStatus(reel,label){
 if(tab!=='status'||!uuid.test(String(reel)))return;
 resetStatusVideo();
 const current=statusRequest;
 $('statusViewerTitle').textContent=label;
 statusMessage.textContent='Loading status…';
 if(!statusViewer.open)statusViewer.showModal();
 try{
  await requireMember();
  const {data,error}=await reelMedia([reel]);
  if(error)throw error;
  const item=data?.find(row=>row.id===reel);
  if(!item?.video)throw Error('This status is unavailable.');
  const storage=item.snapshot?reelCopies:bucket;
  const [signed,musicUrls]=await Promise.all([storage.createSignedUrls([item.video,item.sound].filter(Boolean),120),signReelMusic([item])]);
  if(signed.error)throw signed.error;
  const urls=new Map((signed.data||[]).map(entry=>[entry.path,entry.signedUrl]));
  if(!urls.get(item.video))throw Error('This status is unavailable.');
  if(current!==statusRequest||tab!=='status'||!statusViewer.open)return;
  stopClips();
  stopTunes();
  statusStart=Number(item.trim_start)||0;
  statusEnd=Number(item.trim_end)||0;
  statusItem=item;
  statusVideo.dataset.style=item.reel_style||'natural';
  statusVideo.src=urls.get(item.video);
  applyFrame(statusFrame,statusVideo,item.edit_state,item.reel_style);
  const soundtrack=item.music_track_id?musicUrls.get(item.music_audio_path):urls.get(item.sound);
  if(soundtrack)bindSound(statusVideo,soundtrack,item.edit_state?{soundStart:item.edit_state.sound_start,videoStart:statusStart}:{});
  else if(item.music_track_id)statusVideo.muted=true;
  const credit=soundtrackCredit(item);
  if(credit)$('statusMusicCredit').append(credit);
  statusFrame.hidden=statusPlay.hidden=false;
  statusMessage.textContent='';
  statusVideo.play().catch(()=>{if(current===statusRequest)statusMessage.textContent='Tap Play to start.'});
 }catch(error){
  if(current===statusRequest&&statusViewer.open)statusMessage.textContent=error.message||'This status is unavailable.';
 }
}
const circle=mountCircle({db,member:requireMember,watchStatus,notice:note,login:()=>$('account').click()});
let circleSession;
db.auth.onAuthStateChange((event,session)=>{
 const next=session?.user?.id||'';
 if(next===circleSession)return;
 circleSession=next;
 closeStatusViewer();
 circle.close();
 clearCards();
 request++;
 if(next&&['circle','status'].includes(tab))setTimeout(()=>circle.open(),0);
 if(event==='SIGNED_OUT'&&['circle','status'].includes(tab))note('Sign in to open Circle.');
 if(tab==='feed'||tab==='hot')setTimeout(loadFeed,0);
});
const requestedView=new URLSearchParams(location.search).get('view');
switchTab(['circle','create','feed'].includes(requestedView)?requestedView:'music');
