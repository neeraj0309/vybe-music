const $=id=>document.getElementById(id), msg=t=>{$('status').textContent=t;$('actionStatus').textContent=t};let db,admin=false;const check=r=>{if(r.error)throw r.error;return r.data};const run=fn=>async e=>{e?.preventDefault();try{await fn(e)}catch(err){msg(err.message||String(err))}};async function gate(){
 admin=false;$('lyricsDialog').close();$('creditDialog').close();showPanel(null);$('reports').replaceChildren();$('accountRows').replaceChildren();$('metrics').replaceChildren();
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
async function list(){if(!admin)return;catalogue=check(await db.from('vybe_tracks').select('id,title,audio_path,is_published,public_credit,public_licence,public_licence_url,public_source_url,vybe_artists(name),vybe_music_rights(*)').order('created_at',{ascending:false}));selected=new Set([...selected].filter(id=>catalogue.some(t=>t.id===id)));draw()}
function catalogueButton(label, handler, accessibleLabel=label){
 const button=document.createElement('button');
 button.type='button';
 button.textContent=label;
 button.setAttribute('aria-label',accessibleLabel);
 button.onclick=handler;
 return button;
}
function drawRights(track, rights){
 const group=document.createElement('div'), info=document.createElement('p');
 info.textContent=[rights.rights_holder,rights.licence_reference,rights.territory,rights.valid_from,
  rights.valid_until||'No expiry',rights.verified?'Verified':'Unverified',rights.streaming_allowed?'Streaming allowed':'No streaming',
  rights.commercial_allowed?'Commercial allowed':'No commercial permission',rights.reels_allowed?'Reels allowed':'Reels disabled'].join(' | ');
 group.append(info);
 const enabled=!rights.reels_allowed;
 const label=enabled?'Allow in Reels':'Disable in Reels';
 const action=catalogueButton(label,run(async()=>{
  if(!admin||busy||managing||action.disabled)return;
  if(enabled&&!confirm('Confirm the licence permits this song to be used in Reels.'))return;
  action.disabled=true;
  try{
   check(await db.from('vybe_music_rights').update({reels_allowed:enabled}).eq('id',rights.id).eq('track_id',track.id));
   msg(enabled?'Reels permission saved for '+track.title+'.':'Reels permission removed for '+track.title+'.');
   await list();
  }finally{action.disabled=false}
 }),label+' for '+track.title);
 group.append(action);
 return group;
}
function draw(){
 $('selectionCount').textContent=selected.size+' selected';
 const container=$('tracks'),rows=visible();
 container.replaceChildren();
 $('selectall').checked=rows.length>0&&rows.every(t=>selected.has(t.id));
 for(const track of rows){
  const article=document.createElement('article'), heading=document.createElement('strong'), checkbox=document.createElement('input');
  checkbox.type='checkbox';
  checkbox.checked=selected.has(track.id);
  checkbox.setAttribute('aria-label','Select '+track.title);
  checkbox.onchange=()=>{
   if(checkbox.checked)selected.add(track.id);else selected.delete(track.id);
   $('selectall').checked=rows.every(row=>selected.has(row.id));
   $('selectionCount').textContent=selected.size+' selected';
  };
  heading.textContent=track.title+' — '+(track.vybe_artists?.name||'Unknown artist')+' · '+(track.is_published?'Published':'Draft');
  article.append(checkbox,heading,
   catalogueButton('Edit lyrics',()=>openLyricsEditor(track),'Edit lyrics for '+track.title),
   catalogueButton('Edit credits',()=>openCreditEditor(track),'Edit credits for '+track.title));
  for(const rights of track.vybe_music_rights||[])article.append(drawRights(track,rights));
  if(track.audio_path){
   article.append(catalogueButton('Preview audio',run(async()=>{
    const data=check(await db.storage.from('vybe-music').createSignedUrl(track.audio_path,600));
    let audio=article.querySelector('audio');
    if(!audio){audio=document.createElement('audio');audio.controls=true;article.append(audio)}
    audio.src=data.signedUrl;
    await audio.play();
   })));
  }
  container.append(article);
 }
 if(!rows.length)container.textContent='No matching tracks.';
}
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
let managing=false;function action(fn){return run(async()=>{if(!admin||busy||managing)return;const rows=catalogue.filter(t=>selected.has(t.id));if(!rows.length)throw Error('Select tracks first.');managing=true;msg('Processing '+rows.length+' tracks…');for(const id of ['publish','unpublish','verify','refresh','save','saveDraft','logout'])$(id).disabled=true;try{await fn(rows)}finally{managing=false;for(const id of ['publish','unpublish','verify','refresh','save','saveDraft','logout'])$(id).disabled=false;await list()}})}
$('publish').onclick=action(async rows=>{const ready=rows.filter(t=>t.audio_path&&t.vybe_music_rights.some(eligible));const skipped=rows.filter(t=>!ready.includes(t));if(!ready.length)throw Error('0 published; '+skipped.length+' skipped: missing verified current worldwide commercial streaming rights or audio.');if(!confirm('Publish '+ready.length+' tracks; skip '+skipped.length+'?'))return;check(await db.from('vybe_tracks').update({is_published:true}).in('id',ready.map(t=>t.id)));ready.forEach(t=>selected.delete(t.id));msg(ready.length+' publishing flags updated; '+skipped.length+' skipped (rights or audio). Listener access remains subject to database checks.')});
$('unpublish').onclick=action(async rows=>{check(await db.from('vybe_tracks').update({is_published:false}).in('id',rows.map(t=>t.id)));msg('Selected tracks unpublished. Previously issued playback URLs may remain valid until expiry.')});
$('verify').onclick=action(async rows=>{if(rows.some(t=>t.is_published||t.vybe_music_rights.length!==1))throw Error('Verify only private drafts with exactly one reviewed rights record.');if(!confirm('I have reviewed actual ownership or written licence evidence for EVERY selected track and confirm the recorded rights, territory and dates are accurate.'))return;check(await db.from('vybe_music_rights').update({verified:true}).in('id',rows.map(t=>t.vybe_music_rights[0].id)));msg('Selected rights records marked verified by administrator. This does not publish tracks.')});
$('auth').onsubmit=run(async()=>{check(await db.auth.signInWithPassword({email:$('email').value,password:$('password').value}));$('password').value='';await gate()});$('logout').onclick=run(async()=>{check(await db.auth.signOut());await gate()});$('refresh').onclick=run(list);
let queue=[], busy=false;
const standardLinks={
 'cc by 4.0':'https://creativecommons.org/licenses/by/4.0/',
 'cc0 1.0':'https://creativecommons.org/publicdomain/zero/1.0/'
};
const types={mp3:'audio/mpeg',wav:'audio/wav',flac:'audio/flac',ogg:'audio/ogg',m4a:'audio/mp4',aac:'audio/aac'};
function mime(file){return types[file.name.split('.').pop().toLowerCase()]||(['audio/mpeg','audio/mp4','audio/wav','audio/x-wav','audio/ogg','audio/flac','audio/aac'].includes(file.type)?file.type:null)}
function uploadStatus(message){
 msg(message);
 $('uploadStatus').textContent=message;
}
function addFiles(files){
 if(busy)return;
 let skipped=0;
 for(const file of files){
  if(!mime(file)||!file.size||file.size>50*1048576){skipped++;continue}
  if(queue.some(q=>q.file.name===file.name&&q.file.size===file.size&&q.file.lastModified===file.lastModified))continue;
  queue.push({file,title:file.name.replace(/\.[^.]+$/,'').replaceAll('_',' '),artist:'',source:'',state:'Ready'});
 }
 render();
 if(skipped)uploadStatus(skipped+' unsupported, empty or oversized files skipped.');
}
function queueInput(entry,key,labelText,placeholder){
 const label=document.createElement('label'), input=document.createElement('input');
 label.textContent=labelText;
 input.value=entry[key];
 input.placeholder=placeholder;
 input.maxLength=key==='source'?1200:200;
 input.oninput=()=>{entry[key]=input.value};
 input.disabled=busy||entry.done||Boolean(entry.release);
 label.append(input);
 return label;
}
function render(){
 $('queue').replaceChildren();
 $('count').textContent=queue.length+' songs selected';
 for(const entry of queue){
  const row=document.createElement('article'), status=document.createElement('small'), remove=document.createElement('button');
  row.className='releaseFile';
  status.textContent=entry.file.name+' · '+entry.state;
  remove.type='button';
  remove.textContent='Remove';
  remove.disabled=busy||Boolean(entry.release&&!entry.done);
  remove.onclick=()=>{queue=queue.filter(item=>item!==entry);render()};
  row.append(status,queueInput(entry,'title','Song title','Song title'),
   queueInput(entry,'artist','Artist override','Use default artist'),
   queueInput(entry,'source','Original track link','https://'),remove);
  $('queue').append(row);
 }
}
$('files').onchange=e=>{addFiles(e.target.files);e.target.value=''};
$('folder').onchange=e=>{addFiles(e.target.files);e.target.value=''};
const drop=$('dropSongs');
drop.ondragover=event=>{event.preventDefault();drop.dataset.dragging='true'};
drop.ondragleave=()=>{delete drop.dataset.dragging};
drop.ondrop=event=>{event.preventDefault();delete drop.dataset.dragging;addFiles(event.dataTransfer.files)};

function webLink(value){
 if(!value)return null;
 try{
  const link=new URL(value);
  if(link.protocol==='https:'&&link.hostname&&!link.username&&!link.password)return link.href;
 }catch{}
 throw Error('Enter a valid HTTPS link.');
}
function publicCredit({name,licence,licenceUrl,source},publishing){
 const label=licence.trim(), original=webLink(source.trim());
 const link=webLink(licenceUrl.trim()||standardLinks[label.toLowerCase()]);
 if(publishing&&!label)throw Error('Enter the public licence, such as CC BY 4.0 or Used with permission.');
 if(publishing&&label.toLowerCase()==='cc by 4.0'&&!original)
  throw Error('Enter the original track link for each CC BY 4.0 song.');
 return {public_credit:name.trim()||null,public_licence:label||null,public_licence_url:link,public_source_url:original};
}

const creditDialog=$('creditDialog'),creditForm=$('creditForm');
let creditTrack=null;
function openCreditEditor(track){
 creditTrack=track;
 $('creditTrack').textContent=track.title;
 $('creditStatus').textContent='';
 creditForm.elements.credit.value=track.public_credit||track.title+' by '+(track.vybe_artists?.name||'Unknown artist');
 creditForm.elements.licence.value=track.public_licence||'';
 creditForm.elements.source.value=track.public_source_url||'';
 creditForm.elements.licenceUrl.value=track.public_licence_url||'';
 creditDialog.showModal();
}
$('cancelCredit').onclick=()=>creditDialog.close();
creditForm.onsubmit=async event=>{
 event.preventDefault();
 if(!admin||!creditTrack||$('saveCredit').disabled)return;
 const track=creditTrack, values=new FormData(creditForm);
 $('saveCredit').disabled=true;
 try{
  const credit=publicCredit({
   name:values.get('credit'),licence:values.get('licence'),licenceUrl:values.get('licenceUrl'),source:values.get('source')
  },true);
  if(!credit.public_credit)throw Error('Enter the public artist or rights credit.');
  check(await db.from('vybe_tracks').update(credit).eq('id',track.id));
  if(creditTrack===track&&creditDialog.open)creditDialog.close();
  msg('Public credits saved for '+track.title+'.');
  await list();
 }catch(err){if(creditTrack===track)$('creditStatus').textContent=err.message}
 finally{$('saveCredit').disabled=false}
};

function releaseSettings(data, publishing){
 const read=name=>data.get(name).trim();
 const cover=data.get('cover');
 const rights={
  rights_holder:read('holder'),licence_reference:read('reference'),territory:read('territory'),
  valid_from:read('start')||null,valid_until:read('end')||null,
  streaming_allowed:data.has('stream'),reels_allowed:data.has('reels'),commercial_allowed:data.has('commercial')
 };
 if(!rights.rights_holder||!rights.licence_reference||!rights.territory)throw Error('Complete the rights holder, licence evidence and territory.');
 if(cover.size&&(cover.size>5*1048576||!['image/jpeg','image/png','image/webp'].includes(cover.type)))throw Error('Choose a JPG, PNG or WebP cover up to 5 MB.');
 if(rights.valid_from&&rights.valid_until&&rights.valid_from>rights.valid_until)throw Error('The licence expiry must be on or after its start.');
 if(publishing&&!data.has('reviewed'))throw Error('Confirm you reviewed the publishing rights for the batch.');
 if(publishing&&!eligible({...rights,verified:true}))throw Error('Publishing needs current Worldwide rights with on-demand streaming and commercial use checked.');
 return {read,cover,rights};
}

async function releaseMedia(entry, settings, metadata, artistCache, albumCache, publishing){
 const {read,cover,rights}=settings, {name,title,credit}=metadata;
 if(!artistCache.has(name)){
  const found=check(await db.from('vybe_artists').select('id').eq('name',name).limit(1));
  artistCache.set(name,found[0]||check(await db.from('vybe_artists').insert({name}).select('id').single()));
 }
 const artist=artistCache.get(name), albumName=read('album'), key=artist.id+'|'+albumName;
 let album=null;
 if(albumName){
  if(!albumCache.has(key)){
   const found=check(await db.from('vybe_albums').select('id').eq('artist_id',artist.id).eq('title',albumName).limit(1));
   albumCache.set(key,found[0]||check(await db.from('vybe_albums').insert({title:albumName,artist_id:artist.id}).select('id').single()));
  }
  album=albumCache.get(key);
 }
 const id=crypto.randomUUID(), audioPath=id+'/audio', coverPath=cover.size?id+'/cover':null;
 const track={
  id,title,artist_id:artist.id,album_id:album?.id||null,genre:read('genre'),language:read('language'),mood:read('mood'),
  audio_path:audioPath,cover_url:coverPath,...credit
 };
 let audioUploaded=false;
 try{
  check(await db.storage.from('vybe-music').upload(audioPath,entry.file,{contentType:mime(entry.file)}));
  audioUploaded=true;
  if(coverPath)check(await db.storage.from('vybe-covers').upload(coverPath,cover,{contentType:cover.type}));
 }catch(err){
  if(audioUploaded)await db.storage.from('vybe-music').remove([audioPath]);
  throw err;
 }
 return {p_track:track,p_rights:rights,p_publish:publishing};
}

$('upload').onsubmit=async event=>{
 event.preventDefault();
 if(!admin||busy||managing)return;
 const form=event.currentTarget, publishing=event.submitter?.value==='publish';
 const pending=queue.filter(entry=>!entry.done);
 if(!pending.length){uploadStatus('Select songs first.');return}
 const controls=[...form.elements,$('logout')];
 try{
  const fresh=pending.filter(entry=>!entry.release);
  let settings, metadata;
  if(fresh.length){
   settings=releaseSettings(new FormData(form),publishing);
   metadata=new Map(fresh.map(entry=>{
    const title=entry.title.trim(), name=entry.artist.trim()||settings.read('artist');
    if(!title||!name)throw Error('Complete each song title and artist.');
    const credit=publicCredit({
     name:title+' by '+name,licence:settings.read('licence'),licenceUrl:settings.read('licenceUrl'),source:entry.source
    },publishing);
    return [entry,{name,title,credit}];
   }));
  }
  busy=true;
  controls.forEach(el=>el.disabled=true);
  const artists=new Map(), albums=new Map();
  let published=0,drafts=0,failed=0;
  for(const entry of pending){
   try{
    entry.state=entry.release?'Confirming release':'Uploading';
    render();
    uploadStatus(entry.state+' · '+entry.title);
    entry.release||=await releaseMedia(entry,settings,metadata.get(entry),artists,albums,publishing);
    const released=check(await db.rpc('vybe_studio_save_track_v149',entry.release));
    entry.done=true;
    entry.state=released?'Published':'Draft saved';
    if(released)published++;else drafts++;
   }catch(err){
    failed++;
    entry.state=err.message+(entry.release?' · Retry to confirm the same release.':'');
   }
   render();
  }
  uploadStatus(published+' published · '+drafts+' drafts saved · '+failed+' need attention.');
  await list();
 }catch(err){uploadStatus(err.message)}
 finally{busy=false;controls.forEach(el=>el.disabled=false);render()}
};
$('loadReports').onclick=run(async()=>{if(!admin)return;const rows=check(await db.from('vybe_social_reports').select('id,reporter,subject,reason,created_at').order('created_at',{ascending:false}).limit(100));if(!admin)return;$('reports').replaceChildren();$('reportStatus').textContent=rows.length+' reports (latest 100)';for(const r of rows){const a=document.createElement('article');for(const t of [new Date(r.created_at).toLocaleString(),'Reported user: '+r.subject,'Reporter: '+r.reporter,r.reason]){const p=document.createElement('p');p.textContent=t;a.append(p)}$('reports').append(a)}});
(async()=>{try{db=window.supabase.createClient('https://tatpzzyzegquynfgaxoc.supabase.co','sb_publishable_yKjsocVguLbup2MuMJAasA_zey6hS-O');await gate()}catch(e){msg(e.message||'Connection failed. Reload and try again.')}})();
