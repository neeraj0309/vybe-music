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
let managing=false;function action(fn){return run(async()=>{if(!admin||busy||managing)return;const rows=catalogue.filter(t=>selected.has(t.id));if(!rows.length)throw Error('Select tracks first.');managing=true;msg('Processing '+rows.length+' tracks…');for(const id of ['publish','unpublish','verify','importOfficialLyrics','importEmbeddedLyrics','refresh','save','saveDraft','logout'])$(id).disabled=true;try{await fn(rows)}finally{managing=false;for(const id of ['publish','unpublish','verify','importOfficialLyrics','importEmbeddedLyrics','refresh','save','saveDraft','logout'])$(id).disabled=false;await list()}})}
$('publish').onclick=action(async rows=>{const ready=rows.filter(t=>t.audio_path&&t.vybe_music_rights.some(eligible));const skipped=rows.filter(t=>!ready.includes(t));if(!ready.length)throw Error('0 published; '+skipped.length+' skipped: missing verified current worldwide commercial streaming rights or audio.');if(!confirm('Publish '+ready.length+' tracks; skip '+skipped.length+'?'))return;check(await db.from('vybe_tracks').update({is_published:true}).in('id',ready.map(t=>t.id)));ready.forEach(t=>selected.delete(t.id));msg(ready.length+' publishing flags updated; '+skipped.length+' skipped (rights or audio). Listener access remains subject to database checks.')});
$('unpublish').onclick=action(async rows=>{check(await db.from('vybe_tracks').update({is_published:false}).in('id',rows.map(t=>t.id)));msg('Selected tracks unpublished. Previously issued playback URLs may remain valid until expiry.')});
$('verify').onclick=action(async rows=>{if(rows.some(t=>t.is_published||t.vybe_music_rights.length!==1))throw Error('Verify only private drafts with exactly one reviewed rights record.');if(!confirm('I have reviewed actual ownership or written licence evidence for EVERY selected track and confirm the recorded rights, territory and dates are accurate.'))return;check(await db.from('vybe_music_rights').update({verified:true}).in('id',rows.map(t=>t.vybe_music_rights[0].id)));msg('Selected rights records marked verified by administrator. This does not publish tracks.')});
async function saveMissingLyrics(id,lyrics){
 const data=check(await db.from('vybe_track_lyrics').upsert(
  {track_id:id,...lyrics},{onConflict:'track_id',ignoreDuplicates:true}
 ).select('track_id'));
 return Boolean(data?.length);
}
$('importOfficialLyrics').onclick=action(async rows=>{
 if(!confirm('Import permitted lyrics from the official artist pages for the selected songs? Existing lyrics will be kept.'))return;
 const existing=new Map(check(await db.from('vybe_track_lyrics').select('track_id,body,credit,source_url').in('track_id',rows.map(track=>track.id))).map(row=>[row.track_id,row]));
 const importedCredit='Abhishek Chaudhary · CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/';
 const pending=rows.filter(track=>{
  const previous=existing.get(track.id);
  return !previous||previous.credit===importedCredit&&!/^\[\d{1,3}:\d{2}\./.test(previous.body);
 });
 let saved=0,synced=0,kept=rows.length-pending.length;
 const unavailable=[],unsupported=[];
 for(let offset=0;offset<pending.length;offset++){
  const group=pending.slice(offset,offset+1);
  msg('Finding lyrics and timing for '+group[0].title+'…');
  const {data,error}=await db.functions.invoke('vybe-source-lyrics',{body:{track_ids:group.map(track=>track.id)}});
  if(error&&offset===0)throw Error(error.context?.status===404?'Deploy the vybe-source-lyrics function to enable artist imports.':'Artist import could not connect. Check that vybe-source-lyrics is deployed and you are signed in as an administrator.');
  const results=new Map((data?.results||[]).map(row=>[row.track_id,row]));
  for(const track of group){
   const item=results.get(track.id);
   if(item?.status==='unsupported'){unsupported.push(track.title);continue;}
   if(item?.status!=='ready'){unavailable.push(track.title);continue;}
   try{
    const previous=existing.get(track.id);
    let changed;
    if(previous){
     const comparable=value=>value.replace(/^\[\d{1,3}:\d{2}\.\d+\]/gm,'').replace(/\s+/g,' ').trim();
     if(!item.synced||previous.source_url!==item.source_url||comparable(previous.body)!==comparable(item.body)){kept++;continue}
     const updated=check(await db.from('vybe_track_lyrics').update({body:item.body}).eq('track_id',track.id).eq('body',previous.body).select('track_id'));
     changed=Boolean(updated?.length);
    }else changed=await saveMissingLyrics(track.id,{body:item.body,credit:item.credit,source_url:item.source_url});
    if(changed){saved++;if(item.synced)synced++}else kept++;
   }catch{unavailable.push(track.title);}
  }
 }
 msg(saved+' tracks received lyrics, '+synced+' synced. '+kept+' existing lyrics kept.'+
  (unsupported.length?' Artist import is unavailable for '+unsupported.join(', ')+'.':'')+
  (unavailable.length?' Could not import '+unavailable.join(', ')+'. Try again or use Edit lyrics.':''));
});
$('importEmbeddedLyrics').onclick=action(async rows=>{
 if(!confirm('Confirm you have permission to display embedded lyrics for the selected songs.'))return;
 const {embeddedLyricsFromUrl}=await import('./studio-lyrics.js?v=14.12');
 const existing=new Set(check(await db.from('vybe_track_lyrics').select('track_id').in('track_id',rows.map(track=>track.id))).map(row=>row.track_id));
 const missing=[], failed=[];
 let saved=0, kept=0;
 for(const track of rows){
  if(existing.has(track.id)){kept++;continue}
  if(!track.audio_path){missing.push(track.title);continue}
  msg('Checking lyrics for '+track.title+'…');
  try{
   const audio=check(await db.storage.from('vybe-music').createSignedUrl(track.audio_path,120));
   const body=await embeddedLyricsFromUrl(audio.signedUrl);
   if(!body){missing.push(track.title);continue}
   const credit=track.public_credit||[track.title+' by '+(track.vybe_artists?.name||'Unknown artist'),track.public_licence].filter(Boolean).join(' · ');
   if(await saveMissingLyrics(track.id,{body,credit,source_url:track.public_source_url||null}))saved++;else kept++;
  }catch{failed.push(track.title)}
 }
 msg(saved+' lyrics added. '+kept+' existing lyrics kept.'+
   (missing.length?' No embedded lyrics found for '+missing.join(', ')+'.':'')+
   (failed.length?' Could not check '+failed.join(', ')+'. Try again.':''));
});
$('auth').onsubmit=run(async()=>{check(await db.auth.signInWithPassword({email:$('email').value,password:$('password').value}));$('password').value='';await gate()});$('logout').onclick=run(async()=>{check(await db.auth.signOut());await gate()});$('refresh').onclick=run(list);
let queue=[], busy=false, mode='folder', folderLoading=false;
const queues={folder:[],manual:[]};
function folderModule(){return import('./studio-folder.js?v=14.12')}
function switchUploadMode(next){
 if(busy||folderLoading||next===mode)return;
 queues[mode]=queue;
 mode=next;queue=queues[mode];
 const manual=mode==='manual';
 $('folderImport').hidden=manual;
 $('dropSongs').hidden=!manual;
 for(const id of ['manualRelease','manualRights']){
  $(id).hidden=$(id).disabled=!manual;
 }
 $('folderMode').setAttribute('aria-pressed',String(!manual));
 $('manualMode').setAttribute('aria-pressed',String(manual));
 for(const name of ['storageConfirmed','reviewed','lyricsConfirmed'])$('upload').elements[name].checked=false;
 uploadStatus('');
 render();
}
$('folderMode').onclick=()=>switchUploadMode('folder');
$('manualMode').onclick=()=>switchUploadMode('manual');
$('downloadManifest').onclick=run(async()=>{
 const {template}=await folderModule();
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([template],{type:'text/csv;charset=utf-8'}));
 link.download='tracks.csv';
 link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),1000);
});
$('releaseFolder').onchange=async event=>{
 const files=[...event.target.files];
 event.target.value='';
 if(!files.length||busy||folderLoading)return;
 if(queue.some(entry=>entry.release&&!entry.done)){
  $('folderStatus').textContent='Finish confirming the previous release before choosing another folder.';
  return;
 }
 folderLoading=true;
 queue=[];
 render();
 for(const name of ['storageConfirmed','reviewed','lyricsConfirmed'])$('upload').elements[name].checked=false;
 $('folderStatus').textContent='Reading tracks.csv…';
 $('folderIssues').replaceChildren();
 $('folderIssues').hidden=true;
 try{
  const {readFolderManifest}=await folderModule();
  const {entries,issues,unlisted}=await readFolderManifest(files,mime);
  if(issues.length){
   for(const issue of issues){
    const item=document.createElement('li');
    item.textContent=issue;$('folderIssues').append(item);
   }
   $('folderIssues').hidden=false;
   $('folderStatus').textContent='Correct tracks.csv and choose the folder again.';
  }else{
   queue=entries;
   const categories=new Set(entries.map(entry=>[entry.manifest.details.language,entry.manifest.details.genre].filter(Boolean).join(' / ')));
   $('folderStatus').textContent=entries.length+' songs ready across '+categories.size+' language and genre groups.'+
      (unlisted?' '+unlisted+' audio files outside tracks.csv will be skipped.':'');
  }
 }catch(err){$('folderStatus').textContent=err.message}
 finally{folderLoading=false;render()}
};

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
 if(busy||mode!=='manual')return;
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
 $('folderLyricsPermission').hidden=mode!=='folder'||!queue.some(entry=>entry.manifest?.lyrics);
 for(const entry of queue){
  const row=document.createElement('article'), status=document.createElement('small'), remove=document.createElement('button');
  row.className='releaseFile';
  status.textContent=entry.file.name+' · '+entry.state;
  remove.type='button';
  remove.textContent='Remove';
  remove.disabled=busy||Boolean(entry.release&&!entry.done);
  remove.onclick=()=>{queue=queue.filter(item=>item!==entry);render()};
  if(entry.manifest){
   row.classList.add('folderReleaseFile');
   const info=document.createElement('div'), name=document.createElement('strong'), meta=document.createElement('small');
   info.className='folderSongInfo';
   name.textContent=entry.title+' — '+entry.artist;
   const {language,genre,mood}=entry.manifest.details;
   meta.textContent=[language,genre,mood,entry.manifest.cover?'Cover':'',entry.manifest.lyrics?'Lyrics':'',entry.path].filter(Boolean).join(' · ');
   status.textContent=entry.state;
   info.append(name,meta);
   row.append(info,status,remove);
  }else row.append(status,queueInput(entry,'title','Song title','Song title'),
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

function releaseSettings(data, entry, publishing){
 const field=name=>String(data.get(name)||'').trim();
 const imported=entry.manifest;
 const read=name=>imported?imported.details[name]||'':field(name);
 const cover=imported?imported.cover:data.get('cover');
 const rights=imported?.rights||{
  rights_holder:field('holder'),licence_reference:field('reference'),territory:field('territory'),
  valid_from:field('start')||null,valid_until:field('end')||null,
  streaming_allowed:data.has('stream'),reels_allowed:data.has('reels'),commercial_allowed:data.has('commercial')
 };
 if(!rights.rights_holder||!rights.licence_reference||!rights.territory)throw Error('Complete the rights holder, licence evidence and territory.');
 if(cover?.size&&(cover.size>5*1048576||!['image/jpeg','image/png','image/webp'].includes(cover.type)))throw Error('Choose a JPG, PNG or WebP cover up to 5 MB.');
 if(rights.valid_from&&rights.valid_until&&rights.valid_from>rights.valid_until)throw Error('The licence expiry must be on or after its start.');
 if(publishing&&!data.has('reviewed'))throw Error('Confirm you reviewed the publishing rights for the batch.');
 if(publishing&&!eligible({...rights,verified:true}))throw Error('Publishing needs current Worldwide rights with on-demand streaming and commercial use checked.');
 const title=entry.title.trim(), name=entry.artist.trim()||field('artist');
 if(!title||!name)throw Error('Complete each song title and artist.');
 const credit=publicCredit({
  name:title+' by '+name,licence:read('licence'),licenceUrl:read('licenceUrl'),source:entry.source
 },publishing);
 let lyrics=null;
 if(imported?.lyrics){
  if(!data.has('lyricsConfirmed'))throw Error('Confirm permission to display the lyrics included in this folder.');
  lyrics={...imported.lyrics,source_url:webLink(imported.lyrics.source_url)};
 }
 return {read,cover,rights,title,name,credit,lyrics};
}

async function releaseMedia(entry, settings, artistCache, albumCache, publishing){
 const {read,cover,rights,name,title,credit}=settings;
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
 const id=crypto.randomUUID(), audioPath=id+'/audio', coverPath=cover?.size?id+'/cover':null;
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

const catalogueKey=(title,artist)=>JSON.stringify([title,artist].map(value=>String(value||'').trim().normalize('NFC').toLowerCase()));

$('upload').onsubmit=async event=>{
 event.preventDefault();
 if(!admin||busy||managing||folderLoading)return;
 const form=event.currentTarget, publishing=event.submitter?.value==='publish';
 const pending=queue.filter(entry=>!entry.done);
 if(!pending.length){uploadStatus('Select songs first.');return}
 const controls=[...form.elements,$('logout')].map(el=>[el,el.disabled]);
 const data=new FormData(form), prepared=new Map();
 try{
  for(const entry of pending){
   if(entry.release)continue;
   try{prepared.set(entry,releaseSettings(data,entry,publishing))}
   catch(err){throw Error(entry.title+' — '+err.message)}
  }
  busy=true;
  controls.forEach(([el])=>el.disabled=true);
  if(mode==='folder'&&prepared.size)await list();
  const known=new Map();
  for(const row of catalogue){
   const key=catalogueKey(row.title,row.vybe_artists?.name);
   known.set(key,known.has(key)?null:row.id);
  }
  const artists=new Map(), albums=new Map();
  let published=0,drafts=0,failed=0,skipped=0,lyricsAdded=0;
  for(const entry of pending){
   const settings=prepared.get(entry);
   const key=settings?catalogueKey(settings.title,settings.name):null;
   try{
    if(entry.manifest&&key&&known.has(key)){
     const id=known.get(key);
     if(settings.lyrics&&id&&await saveMissingLyrics(id,settings.lyrics)){
      entry.state='Lyrics added to existing track';lyricsAdded++;
     }else{
      entry.state=settings.lyrics&&!id?'Multiple matching tracks. Use Edit lyrics on the correct one.':'Already in Catalogue';
      skipped++;
     }
     entry.done=true;
     render();continue;
    }
    entry.state=entry.release?'Confirming release':'Uploading';
    render();
    uploadStatus(entry.state+' · '+entry.title);
    if(!entry.release){
     entry.release=await releaseMedia(entry,settings,artists,albums,publishing);
     entry.pendingLyrics=settings.lyrics;
    }
    entry.saved??=check(await db.rpc('vybe_studio_save_track_v149',entry.release));
    if(key)known.set(key,entry.release.p_track.id);
    if(entry.pendingLyrics){
     check(await db.from('vybe_track_lyrics').upsert({
      track_id:entry.release.p_track.id,...entry.pendingLyrics
     },{onConflict:'track_id'}));
     entry.pendingLyrics=null;
    }
    entry.done=true;
    entry.state=entry.saved?'Published':'Draft saved';
    if(entry.saved)published++;else drafts++;
   }catch(err){
    failed++;
    const state=entry.saved===true?'Published, lyrics pending. ':entry.saved===false?'Draft saved, lyrics pending. ':'';
    entry.state=state+err.message+(entry.release?' · Retry to finish the same release.':'');
   }
   render();
  }
  uploadStatus(published+' published · '+drafts+' drafts saved · '+failed+' need attention.'+(skipped?' '+skipped+' already in Catalogue.':'')+(lyricsAdded?' '+lyricsAdded+' existing tracks received lyrics.':''));
  await list();
 }catch(err){uploadStatus(err.message)}
 finally{busy=false;controls.forEach(([el,wasDisabled])=>el.disabled=wasDisabled);render()}
};
render();
$('loadReports').onclick=run(async()=>{if(!admin)return;const rows=check(await db.from('vybe_social_reports').select('id,reporter,subject,reason,created_at').order('created_at',{ascending:false}).limit(100));if(!admin)return;$('reports').replaceChildren();$('reportStatus').textContent=rows.length+' reports (latest 100)';for(const r of rows){const a=document.createElement('article');for(const t of [new Date(r.created_at).toLocaleString(),'Reported user: '+r.subject,'Reporter: '+r.reporter,r.reason]){const p=document.createElement('p');p.textContent=t;a.append(p)}$('reports').append(a)}});
(async()=>{try{db=window.supabase.createClient('https://tatpzzyzegquynfgaxoc.supabase.co','sb_publishable_yKjsocVguLbup2MuMJAasA_zey6hS-O');await gate()}catch(e){msg(e.message||'Connection failed. Reload and try again.')}})();
