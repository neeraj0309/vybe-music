const $=id=>document.getElementById(id), msg=t=>{$('status').textContent=t;$('actionStatus').textContent=t};let db,admin=false;const check=r=>{if(r.error)throw r.error;return r.data};const run=fn=>async e=>{e?.preventDefault();try{await fn(e)}catch(err){msg(err.message||String(err))}};async function gate(){
 admin=false;$('lyricsDialog').close();showPanel(null);$('reports').replaceChildren();$('accountRows').replaceChildren();$('metrics').replaceChildren();
 $('adminTabs').hidden=$('logout').hidden=true;$('login').hidden=false;
 const {session}=check(await db.auth.getSession());
 if(!session){msg('');return}
 const member=check(await db.from('vybe_admins').select('user_id').eq('user_id',session.user.id).maybeSingle());
 if(!member){await db.auth.signOut();msg('This account has no administrator access.');return}
 admin=true;$('adminTabs').hidden=$('logout').hidden=false;$('login').hidden=true;
 accountOffset=0;showPanel('overview');msg('');await dashboard();
}
const panels=['overview','studio','library','moderation'];
let accountOffset=0, statRequest=0;
function showPanel(panel){
 for(const id of panels)$(id).hidden=id!==panel;
 for(const tab of $('adminTabs').querySelectorAll('button'))tab.setAttribute('aria-pressed',String(tab.dataset.panel===panel));
}
function displayDate(value){return value?new Date(value).toLocaleDateString():'—'}
async function dashboard(){
 if(!admin)return;
 const request=++statRequest;
 const m=check(await db.rpc('vybe_studio_v14',{p_offset:accountOffset}));
 if(!admin||request!==statRequest)return;
 const fragment=document.createDocumentFragment();
 for(const [label,key] of [['Accounts','users'],['Email verified','verified'],['Web installs tracked','installs'],['Listening · 7 days','plays'],['Tracks published','published_tracks'],['Reels published','published_reels']]){
  const field=document.createElement('div'),term=document.createElement('dt'),value=document.createElement('dd');
  term.textContent=label;value.textContent=Number(m[key]||0).toLocaleString();field.append(term,value);fragment.append(field);
 }
 $('metrics').replaceChildren(fragment);
 $('moderationCounts').textContent=m.queued+' queued or checking · '+m.withheld+' withheld · '+m.unavailable+' check failures';
 $('accountRows').replaceChildren();
 for(const account of m.accounts||[]){
  const tr=document.createElement('tr');
  for(const value of [account.email||'—',account.handle?('@'+account.handle):'—',displayDate(account.created_at),account.verified?'Yes':'No',displayDate(account.last_sign_in_at)]){
   const td=document.createElement('td');td.textContent=value;tr.append(td);
  }
  $('accountRows').append(tr);
 }
 $('previousPage').disabled=accountOffset===0;
 $('nextPage').disabled=accountOffset+25>=m.users;
}
$('adminTabs').onclick=run(async event=>{
 const button=event.target.closest('button[data-panel]');
 if(!admin||!button)return;
 showPanel(button.dataset.panel);
 if(button.dataset.panel==='overview'||button.dataset.panel==='moderation')await dashboard();
 if(button.dataset.panel==='library')await list();
});
$('reloadStats').onclick=run(dashboard);
$('previousPage').onclick=run(async()=>{accountOffset=Math.max(0,accountOffset-25);await dashboard()});
$('nextPage').onclick=run(async()=>{accountOffset+=25;await dashboard()});

let catalogue=[], selected=new Set();
function eligible(r){const today=new Date().toISOString().slice(0,10);return r.verified&&r.streaming_allowed&&r.commercial_allowed&&r.territory?.trim().toLowerCase()==='worldwide'&&r.valid_from&&r.valid_from<=today&&(!r.valid_until||r.valid_until>=today)}
function visible(){return catalogue.filter(t=>(t.title+' '+(t.vybe_artists?.name||'')).toLowerCase().includes($('search').value.toLowerCase()))}
async function list(){if(!admin)return;catalogue=check(await db.from('vybe_tracks').select('id,title,audio_path,is_published,vybe_artists(name),vybe_music_rights(*)').order('created_at',{ascending:false}));selected=new Set([...selected].filter(id=>catalogue.some(t=>t.id===id)));draw()}
function draw(){$('selectionCount').textContent=selected.size+' selected';$('tracks').replaceChildren();const rows=visible();$('selectall').checked=rows.length>0&&rows.every(t=>selected.has(t.id));for(const t of rows){const a=document.createElement('article'),h=document.createElement('strong'),c=document.createElement('input');c.type='checkbox';c.checked=selected.has(t.id);c.setAttribute('aria-label','Select '+t.title);c.onchange=()=>{if(c.checked)selected.add(t.id);else selected.delete(t.id);$('selectall').checked=rows.every(x=>selected.has(x.id));$('selectionCount').textContent=selected.size+' selected'};h.textContent=t.title+' — '+(t.vybe_artists?.name||'Unknown artist')+' · '+(t.is_published?'Published':'Draft');a.append(c,h);const lyrics=document.createElement('button');lyrics.type='button';lyrics.textContent='Edit lyrics';lyrics.setAttribute('aria-label','Edit lyrics for '+t.title);lyrics.onclick=()=>openLyricsEditor(t);a.append(lyrics);for(const r of t.vybe_music_rights||[]){const p=document.createElement('p');p.textContent=[r.rights_holder,r.licence_reference,r.territory,r.valid_from,r.valid_until||'No expiry',r.verified?'Verified':'Unverified',r.streaming_allowed?'Streaming allowed':'No streaming',r.commercial_allowed?'Commercial allowed':'No commercial permission'].join(' | ');a.append(p)}if(t.audio_path){const b=document.createElement('button');b.textContent='Preview audio';b.onclick=run(async()=>{const data=check(await db.storage.from('vybe-music').createSignedUrl(t.audio_path,600));let audio=a.querySelector('audio');if(!audio){audio=document.createElement('audio');audio.controls=true;a.append(audio)}audio.src=data.signedUrl;await audio.play()});a.append(b)}$('tracks').append(a)}if(!rows.length)$('tracks').textContent='No matching tracks.'}
const lyricsDialog=$('lyricsDialog'), lyricsForm=$('lyricsForm');
let lyricsEdit=null, lyricsRevision=0;

async function openLyricsEditor(track){
 if(!admin)return;
 const revision=++lyricsRevision;
 lyricsEdit=track;
 lyricsForm.reset();
 $('lyricsEditTrack').textContent=track.title;
 $('lyricsEditStatus').textContent='Loading…';
 $('lyricsSave').disabled=true;
 $('lyricsRemove').hidden=true;
 $('lyricsRemove').disabled=false;
 lyricsDialog.showModal();
 try{
  const data=check(await db.from('vybe_track_lyrics').select('body,credit,source_url').eq('track_id',track.id).maybeSingle());
  if(revision!==lyricsRevision||!lyricsDialog.open)return;
  $('lyricsBody').value=data?.body||'';
  $('lyricsAuthor').value=data?.credit||'';
  $('lyricsLink').value=data?.source_url||'';
  $('lyricsRemove').hidden=!data;
  $('lyricsSave').disabled=false;
  $('lyricsEditStatus').textContent='';
 }catch(err){
  if(revision===lyricsRevision&&lyricsDialog.open)$('lyricsEditStatus').textContent=err.code==='PGRST205'?'Run the lyrics database update first.':err.message;
 }
}
$('lyricsCancel').onclick=()=>lyricsDialog.close();
lyricsDialog.addEventListener('close',()=>{lyricsRevision++;lyricsEdit=null;});

async function writeLyrics(remove){
 const track=lyricsEdit;
 if(!admin||!track||$('lyricsSave').disabled)return;
 const body=$('lyricsBody').value.trim(), credit=$('lyricsAuthor').value.trim(), source=$('lyricsLink').value.trim();
 if(!remove&&(!body||!credit||!$('lyricsPermission').checked||source&&!source.startsWith('https://'))){
  $('lyricsEditStatus').textContent='Enter the lyrics and credit, confirm permission, and use an HTTPS source link if you provide one.';
  return;
 }
 const revision=lyricsRevision;
 $('lyricsSave').disabled=$('lyricsRemove').disabled=true;
 try{
  if(remove)check(await db.from('vybe_track_lyrics').delete().eq('track_id',track.id));
  else check(await db.from('vybe_track_lyrics').upsert({track_id:track.id,body,credit,source_url:source||null},{onConflict:'track_id'}));
  if(revision===lyricsRevision&&lyricsDialog.open){
   lyricsDialog.close();
   msg(remove?'Lyrics removed from '+track.title+'.':'Lyrics saved for '+track.title+'.');
  }
 }catch(err){
  if(revision===lyricsRevision&&lyricsDialog.open)$('lyricsEditStatus').textContent=err.message;
 }finally{
  if(revision===lyricsRevision){
   $('lyricsSave').disabled=$('lyricsRemove').disabled=false;
  }
 }
}
lyricsForm.onsubmit=event=>{event.preventDefault();void writeLyrics(false)};
$('lyricsRemove').onclick=()=>{if(confirm('Remove lyrics for this track?'))void writeLyrics(true)};

$('search').oninput=()=>{selected=new Set([...selected].filter(id=>catalogue.some(t=>t.id===id)));draw()};$('selectall').onchange=()=>{for(const t of visible()){if($('selectall').checked)selected.add(t.id);else selected.delete(t.id)}draw()};
let managing=false;function action(fn){return run(async()=>{if(!admin||busy||managing)return;const rows=catalogue.filter(t=>selected.has(t.id));if(!rows.length)throw Error('Select tracks first.');managing=true;msg('Processing '+rows.length+' tracks…');for(const id of ['publish','unpublish','verify','refresh','save','logout'])$(id).disabled=true;try{await fn(rows)}finally{managing=false;for(const id of ['publish','unpublish','verify','refresh','save','logout'])$(id).disabled=false;await list()}})}
$('publish').onclick=action(async rows=>{const ready=rows.filter(t=>t.audio_path&&t.vybe_music_rights.some(eligible));const skipped=rows.filter(t=>!ready.includes(t));if(!ready.length)throw Error('0 published; '+skipped.length+' skipped: missing verified current worldwide commercial streaming rights or audio.');if(!confirm('Publish '+ready.length+' tracks; skip '+skipped.length+'?'))return;check(await db.from('vybe_tracks').update({is_published:true}).in('id',ready.map(t=>t.id)));ready.forEach(t=>selected.delete(t.id));msg(ready.length+' publishing flags updated; '+skipped.length+' skipped (rights or audio). Listener access remains subject to database checks.')});
$('unpublish').onclick=action(async rows=>{check(await db.from('vybe_tracks').update({is_published:false}).in('id',rows.map(t=>t.id)));msg('Selected tracks unpublished. Previously issued playback URLs may remain valid until expiry.')});
$('verify').onclick=action(async rows=>{if(rows.some(t=>t.is_published||t.vybe_music_rights.length!==1))throw Error('Verify only private drafts with exactly one reviewed rights record.');if(!confirm('I have reviewed actual ownership or written licence evidence for EVERY selected track and confirm the recorded rights, territory and dates are accurate.'))return;check(await db.from('vybe_music_rights').update({verified:true}).in('id',rows.map(t=>t.vybe_music_rights[0].id)));msg('Selected rights records marked verified by administrator. This does not publish tracks.')});
$('auth').onsubmit=run(async()=>{check(await db.auth.signInWithPassword({email:$('email').value,password:$('password').value}));$('password').value='';await gate()});$('logout').onclick=run(async()=>{check(await db.auth.signOut());await gate()});$('refresh').onclick=run(list);
let queue=[], busy=false;
const types={mp3:'audio/mpeg',wav:'audio/wav',flac:'audio/flac',ogg:'audio/ogg',m4a:'audio/mp4',aac:'audio/aac'};
function mime(file){return types[file.name.split('.').pop().toLowerCase()]||(['audio/mpeg','audio/mp4','audio/wav','audio/x-wav','audio/ogg','audio/flac','audio/aac'].includes(file.type)?file.type:null)}
function addFiles(files){if(busy)return;let skipped=0;for(const file of files){if(!mime(file)||!file.size||file.size>50*1048576){skipped++;continue}if(queue.some(q=>q.file.name===file.name&&q.file.size===file.size&&q.file.lastModified===file.lastModified))continue;queue.push({file,title:file.name.replace(/\.[^.]+$/,''),artist:'',state:'Ready'})}render();if(skipped)msg(skipped+' unsupported, empty or oversized files skipped.');}
function render(){ $('queue').replaceChildren();$('count').textContent=queue.length+' songs selected';for(const q of queue){const row=document.createElement('article'),title=document.createElement('input'),artist=document.createElement('input'),status=document.createElement('small'),remove=document.createElement('button');title.value=q.title;title.placeholder='Song title';title.setAttribute('aria-label','Song title');title.oninput=()=>q.title=title.value;artist.value=q.artist;artist.placeholder='Artist override (optional)';artist.oninput=()=>q.artist=artist.value;status.textContent=q.file.name+' · '+q.state;remove.type='button';remove.textContent='Remove';remove.onclick=()=>{queue=queue.filter(x=>x!==q);render()};for(const el of [title,artist,remove])el.disabled=busy||q.state==='Saved'||q.state.startsWith('Check');row.append(status,title,artist,remove);$('queue').append(row)}}
$('files').onchange=e=>{addFiles(e.target.files);e.target.value=''};$('folder').onchange=e=>{addFiles(e.target.files);e.target.value=''};
const drop=$('dropSongs');
drop.ondragover=event=>{event.preventDefault();drop.dataset.dragging='true'};
drop.ondragleave=()=>{delete drop.dataset.dragging};
drop.ondrop=event=>{event.preventDefault();delete drop.dataset.dragging;addFiles(event.dataTransfer.files)};
$('upload').onsubmit=run(async e=>{if(!admin||busy||managing)return;const f=new FormData(e.target),cover=f.get('cover'),pending=queue.filter(q=>q.state!=='Saved'&&!q.state.startsWith('Check'));if(!pending.length)throw Error('Select songs first.');if(pending.some(q=>!q.title.trim()||!(q.artist||f.get('artist')).trim())||!f.get('holder').trim()||!f.get('reference').trim()||!f.get('territory').trim())throw Error('Complete song titles, artists and rights details.');if(cover.size&&(cover.size>5*1048576||!['image/jpeg','image/png','image/webp'].includes(cover.type)))throw Error('Invalid cover image.');if(f.get('start')&&f.get('end')&&f.get('start')>f.get('end'))throw Error('Invalid licence dates.');busy=true;const controls=[...e.target.elements,$('logout')];controls.forEach(x=>x.disabled=true);render();let saved=0,failed=0;const artists=new Map(),albums=new Map();try{for(const q of pending){const id=crypto.randomUUID(),path=id+'/audio',cp=id+'/cover';let uploaded=false,covered=false,attempted=false;try{q.state='Uploading';render();msg('Uploading '+(saved+failed+1)+' of '+pending.length+': '+q.title);check(await db.storage.from('vybe-music').upload(path,q.file,{contentType:mime(q.file)}));uploaded=true;if(cover.size){check(await db.storage.from('vybe-covers').upload(cp,cover,{contentType:cover.type}));covered=true}const name=(q.artist||f.get('artist')).trim();if(!artists.has(name)){let rows=check(await db.from('vybe_artists').select('id').eq('name',name).limit(1));artists.set(name,rows[0]||check(await db.from('vybe_artists').insert({name}).select('id').single()))}const artist=artists.get(name),albumName=f.get('album').trim(),key=artist.id+'|'+albumName;let album=null;if(albumName){if(!albums.has(key)){let rows=check(await db.from('vybe_albums').select('id').eq('artist_id',artist.id).eq('title',albumName).limit(1));albums.set(key,rows[0]||check(await db.from('vybe_albums').insert({title:albumName,artist_id:artist.id}).select('id').single()))}album=albums.get(key)}attempted=true;check(await db.from('vybe_tracks').insert({id,title:q.title.trim(),artist_id:artist.id,album_id:album?.id||null,genre:f.get('genre'),language:f.get('language'),mood:f.get('mood'),audio_path:path,cover_url:covered?cp:null,is_published:false}));check(await db.from('vybe_music_rights').insert({track_id:id,rights_holder:f.get('holder'),licence_reference:f.get('reference'),territory:f.get('territory'),valid_from:f.get('start')||null,valid_until:f.get('end')||null,streaming_allowed:f.has('stream'),reels_allowed:f.has('reels'),commercial_allowed:f.has('commercial'),verified:false}));q.state='Saved';saved++}catch(err){failed++;if(!attempted){if(uploaded)await db.storage.from('vybe-music').remove([path]);if(covered)await db.storage.from('vybe-covers').remove([cp]);q.state='Failed: '+err.message}else{q.state='Check catalogue before retry: '+id+' — '+err.message}}render()}msg(saved+' private drafts saved; '+failed+' failed. Review queue. Saved tracks are skipped on retry.');await list()}finally{busy=false;controls.forEach(x=>x.disabled=false);render()}});
$('loadReports').onclick=run(async()=>{if(!admin)return;const rows=check(await db.from('vybe_social_reports').select('id,reporter,subject,reason,created_at').order('created_at',{ascending:false}).limit(100));if(!admin)return;$('reports').replaceChildren();$('reportStatus').textContent=rows.length+' reports (latest 100)';for(const r of rows){const a=document.createElement('article');for(const t of [new Date(r.created_at).toLocaleString(),'Reported user: '+r.subject,'Reporter: '+r.reporter,r.reason]){const p=document.createElement('p');p.textContent=t;a.append(p)}$('reports').append(a)}});
(async()=>{try{db=window.supabase.createClient('https://tatpzzyzegquynfgaxoc.supabase.co','sb_publishable_yKjsocVguLbup2MuMJAasA_zey6hS-O');await gate()}catch(e){msg(e.message||'Connection failed. Reload and try again.')}})();
