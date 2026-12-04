// Pilot device keys stay in IndexedDB. Account switching changes the key namespace.
export function mountCircle({db,member,watchStatus,notice,login}){
 const $=id=>document.getElementById(id);
 const phoneDialog=$('phoneContact');
 const filters=$('chatFilters');
 let chatFilter='friend';
 let pinned=new Set();
 let epoch=0,uid='',peer=null,profile=null,pair=null,open=false,loading=false,threadSeq=0,lastThread='',lastContacts='',lastStatuses='';
 const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
 const enc=new TextEncoder();
 async function call(op,j={}){
  const {data,error}=await db.rpc('circle_api',{op,j});if(error)throw error;
  if(data===false)throw Error('Contact unavailable.');return data;
 }
 async function device(owner){
  const store=await new Promise((yes,no)=>{
   const req=indexedDB.open('vybe-circle-device',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('keys');
   req.onsuccess=()=>yes(req.result);req.onerror=()=>no(req.error);
  });
  const generated=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
  return new Promise((yes,no)=>{
   const tx=store.transaction('keys','readwrite'),keys=tx.objectStore('keys'),req=keys.get(owner);let value;
   req.onsuccess=()=>{value=req.result||generated;if(!req.result)keys.put(value,owner)};
   tx.oncomplete=()=>{store.close();yes(value)};tx.onabort=()=>{store.close();no(tx.error)};
  });
 }
 function clearThread(){threadSeq++;lastThread='';peer=null;$('circle').classList.remove('chatOpen');$('thread').hidden=true;$('history').replaceChildren();$('draft').value=''}
 function close(){epoch++;open=false;lastContacts='';lastStatuses='';clearThread();uid='';pair=null;profile=null;
  phoneDialog.close();$('contactForm').reset();$('contactStatus').textContent='';$('chatSearch').value='';chatFilter='friend';pinned=new Set();
  $('contacts').replaceChildren();$('stories').replaceChildren();$('code').value='';$('code').hidden=true;$('join').hidden=true;$('socialPanel').hidden=true;}
 const action=(label,fn)=>{
  const b=document.createElement('button');b.textContent=label;
  b.onclick=async()=>{const v=epoch;b.disabled=true;try{await fn()}catch(e){if(v===epoch)notice(e.message)}finally{b.disabled=false}};return b;
 };
 function row(parent,label,...controls){
  const el=document.createElement('div');el.className='contactRow';
  const s=document.createElement('span');s.textContent=label;el.append(s,...controls);parent.append(el);
 }
 function filterChats(){
  const query=$('chatSearch').value.trim().toLocaleLowerCase();
  let count=0;
  for(const entry of $('contacts').children){
   const filter=entry.dataset.state==='friend'?'friend':'requests';
   entry.hidden=filter!==chatFilter||!entry.dataset.name.includes(query);
   if(!entry.hidden)count++;
  }
  $('chatEmpty').hidden=count>0;
  $('chatEmpty').textContent=query?'No matches.':chatFilter==='requests'?'No chat requests.':'Start a conversation with New chat.';
  for(const button of filters.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.chatFilter===chatFilter));
 }
 function initials(name){return name.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]||'').join('').toLocaleUpperCase()||'V'}
 function chatEntry(p,buttons,message){
  const entry=document.createElement('div');entry.className='chatEntry';entry.dataset.name=p.alias.toLocaleLowerCase();entry.dataset.state=p.state;
  const person=message||document.createElement('div');person.className='chatPerson';
  const avatar=document.createElement('span');avatar.className='chatAvatar';avatar.setAttribute('aria-hidden','true');
  avatar.textContent=initials(p.alias);
  const title=document.createElement('strong');title.textContent=p.alias;person.replaceChildren(avatar,title);
  if(pinned.has(p.id)&&message){
   const badge=document.createElement('small');badge.className='pinnedChat';badge.textContent='Pinned';person.append(badge);
  }
  if(!message){
   const status=document.createElement('small');status.textContent=p.state==='incoming'?'Chat request':'Request pending';person.append(status);
  }
  const controls=document.createElement('div');controls.className='row';controls.append(...buttons);
  entry.append(person,controls);$('contacts').append(entry);
 }
 async function openCircle(){
  close();open=true;const version=epoch;
  try{const session=await member();if(version!==epoch)return;uid=session.session.user.id;
   try{
    const saved=JSON.parse(localStorage.getItem('vybe-chat-pins:'+uid)||'[]');
    if(Array.isArray(saved))pinned=new Set(saved.filter(id=>typeof id==='string'));
   }catch{}
   const key=await device(uid);if(version!==epoch)return;pair=key;await refresh();
  }catch(e){if(version===epoch)notice(e.message)}
 }
 async function refresh(){
  const v=epoch,data=await call('home');if(v!==epoch)return;
  profile=data.profile;$('join').hidden=!!profile;$('socialPanel').hidden=!profile;
  if(!profile)return;
  const local=b64(await crypto.subtle.exportKey('raw',pair.publicKey));if(v!==epoch)return;
  $('deviceHint').textContent=local===profile.pub?'Messages use this browser’s device key.':'Open your original browser to read or send encrypted messages.';
  $('code').value=profile.code;
  const contactsRevision=JSON.stringify([local===profile.pub,data.links,[...pinned]]);
  if(contactsRevision!==lastContacts){
   lastContacts=contactsRevision;
   $('contacts').replaceChildren();
   const pending=data.links.filter(p=>p.state==='incoming').length;
   $('requestCount').textContent=String(pending);$('requestCount').hidden=pending===0;
   for(const p of [...data.links].sort((a,b)=>Number(pinned.has(b.id))-Number(pinned.has(a.id)))){
    const act=(label,op)=>action(label,async()=>{await call(op,{peer:p.id});await refresh()});
    const buttons=[];
    const more=document.createElement('details');more.className='contactOptions';
    const summary=document.createElement('summary');summary.textContent='More';
    summary.setAttribute('aria-label','More actions for '+p.alias);
    const menu=document.createElement('div');menu.className='contactMenu';
    more.append(summary,menu);
    const message=p.state==='friend'?action('Message',async()=>{
     if(local!==profile.pub)throw Error('Open your original browser to use messages.');
     clearThread();peer=p;$('thread').hidden=false;$('who').textContent=p.alias;$('threadAvatar').textContent=initials(p.alias);$('circle').classList.add('chatOpen');
     $('backToChats').focus();await history();
    }):null;
    if(message)message.setAttribute('aria-label','Message '+p.alias);
    if(p.state==='incoming')buttons.push(act('Accept','accept'));
    if(p.state==='friend')menu.append(action(pinned.has(p.id)?'Unpin chat':'Pin chat',async()=>{
     if(pinned.has(p.id))pinned.delete(p.id);else pinned.add(p.id);
     try{localStorage.setItem('vybe-chat-pins:'+uid,JSON.stringify([...pinned]))}catch{}
     await refresh();
    }));
    menu.append(act(p.state==='friend'?'Remove':'Dismiss','remove'));
    menu.append(action('Report',async()=>{const reason=prompt('Describe the issue for the pilot administrator.');if(reason){await call('report',{peer:p.id,reason});notice('Report saved for review.')}}));
    menu.append(action('Block',async()=>{if(confirm('Block this contact?')){await call('block',{peer:p.id});await refresh()}}));
    chatEntry(p,[...buttons,more],message);
   }
   filterChats();
  }
  if(peer&&!data.links.some(p=>p.id===peer.id&&p.state==='friend'))clearThread();
  const statuses=data.statuses||[];
  const statusRevision=JSON.stringify(statuses);
  if(statusRevision!==lastStatuses){
   lastStatuses=statusRevision;
   $('stories').replaceChildren();
   $('emptyStatus').hidden=statuses.length>0;
   for(const s of statuses){
    const label=s.mine?'Your status':s.alias;
    const play=action('Watch',()=>watchStatus(s.reel,label));
    play.setAttribute('aria-label',s.mine?'Watch your status':'Watch status from '+s.alias);
    const buttons=[play];
    if(s.mine)buttons.push(action('Remove',async()=>{await call('clear_status');await refresh()}));
    row($('stories'),label,...buttons);
   }
  }
 }
 async function secret(p,keys){
  const pub=await crypto.subtle.importKey('raw',bytes(p.pub),{name:'ECDH',namedCurve:'P-256'},false,[]);
  return crypto.subtle.deriveKey({name:'ECDH',public:pub},keys.privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }
 const aad=(id,from,to)=>enc.encode(JSON.stringify(['vybe-msg-v1',id,from,to]));
 async function history(){
  if(!peer)return;const seq=++threadSeq,p=peer,me=uid,k=pair;
  const rows=await call('thread',{peer:p.id});
  const revision=JSON.stringify(rows.map(m=>[m.id,m.a,m.envelope]));
  if(seq!==threadSeq||peer!==p||revision===lastThread)return;
  const key=await secret(p,k),fragment=document.createDocumentFragment();
  for(const m of rows){
   let body='Message unavailable on this device.';
   try{const [iv,ct]=m.envelope.split('.');
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:aad(m.id,m.a,m.a===me?p.id:me)},key,bytes(ct));
    body=new TextDecoder().decode(clear);
   }catch{}
   const bubble=document.createElement('div');bubble.className='chatBubble '+(m.a===me?'mine':'theirs');const name=document.createElement('small');name.textContent=m.a===me?'You':p.alias;const text=document.createElement('div');text.textContent=body;bubble.append(name,text);fragment.append(bubble);
  }
  if(!rows.length){
   const empty=document.createElement('p');empty.className='emptyThread';empty.textContent='Say hi to '+p.alias+'.';fragment.append(empty);
  }
  if(seq===threadSeq&&peer===p){
   lastThread=revision;const h=$('history'),bottom=h.scrollHeight-h.scrollTop-h.clientHeight<70;
   h.replaceChildren(fragment);if(bottom)h.scrollTop=h.scrollHeight;
  }
 }
 // Bind visible controls with their own busy state.
 function click(id,fn){$(id).onclick=async()=>{const v=epoch;$(id).disabled=true;try{await fn()}catch(e){if(v===epoch)notice(e.message)}finally{$(id).disabled=false}}}
 click('joinBtn',async()=>{
  const v=epoch,owner=uid;
  const {data,error}=await db.from('vybe_social_profiles').select('handle').eq('user_id',owner).maybeSingle();
  if(v!==epoch)return;
  if(error)throw error;
  if(!data?.handle){login();throw Error('Choose your username in Music before setting up Chats.')}
  const pub=b64(await crypto.subtle.exportKey('raw',pair.publicKey));
  if(v!==epoch)return;
  await call('join',{alias:data.handle,pub});await refresh();
 });
 click('inviteBtn',async()=>{await call('invite',{code:$('inviteCode').value.trim()});$('inviteCode').value='';await refresh()});
 click('showCode',()=>{$('code').hidden=!$('code').hidden});
 async function contactRpc(name,args={}){
  const {data,error}=await db.rpc(name,args);
  if(error)throw Error(error.code==='PGRST202'?'Phone contact lookup requires the database update.':error.message);
  return data;
 }
 const discovery=(args={})=>contactRpc('vybe_phone_discovery_v1414',args);
 const contactStatus=text=>{$('contactStatus').textContent=text};
 function canonicalPhone(value){
  const compact=value.trim().replace(/[\s().-]/g,'');
  const phone=/^[6-9]\d{9}$/.test(compact)?'+91'+compact:compact.replace(/^00/,'+');
  if(!/^\+[1-9]\d{7,14}$/.test(phone))throw Error('Enter a phone number with its country code.');
  return phone;
 }
 click('rotateCode',async()=>{
  await call('rotate');await refresh();
  if(await discovery().catch(()=>false))await discovery({enabled:true});
 });
 $('chatSearch').oninput=filterChats;
 filters.onclick=event=>{
  const button=event.target.closest('[data-chat-filter]');if(!button)return;
  chatFilter=button.dataset.chatFilter;filterChats();
 };
 $('backToChats').onclick=()=>{clearThread();$('chatSearch').focus()};
 const discoveryBox=$('discoverablePhone');
 let contactView=0;
 phoneDialog.addEventListener('close',()=>{if(!phoneDialog.open){contactView++;$('contactForm').reset();contactStatus('')}});
 $('closePhoneContact').onclick=()=>phoneDialog.close();
 $('newContact').onclick=async()=>{
  const v=epoch,view=++contactView;
  const current=()=>v===epoch&&view===contactView&&phoneDialog.open;
  contactStatus('');$('contactForm').reset();$('invitePhone').disabled=false;
  discoveryBox.checked=false;discoveryBox.disabled=true;$('pickContact').hidden=!navigator.contacts?.select;
  phoneDialog.showModal();
  try{const enabled=await discovery();if(current()){discoveryBox.checked=enabled;discoveryBox.disabled=false}}
  catch(e){if(current())contactStatus(e.message)}
 };
 discoveryBox.onchange=async()=>{
  const v=epoch,view=contactView,checked=discoveryBox.checked;
  const current=()=>v===epoch&&view===contactView&&phoneDialog.open;
  discoveryBox.disabled=true;contactStatus('');
  try{const enabled=await discovery({enabled:checked});if(current())discoveryBox.checked=enabled}
  catch(e){if(current()){discoveryBox.checked=!checked;contactStatus(e.message)}}
  finally{if(current())discoveryBox.disabled=false}
 };
 $('pickContact').onclick=async()=>{
  const v=epoch,view=contactView;
  try{
   const [selected]=await navigator.contacts.select(['tel'],{multiple:false});
   if(v===epoch&&view===contactView&&phoneDialog.open&&selected?.tel?.[0])$('contactPhone').value=selected.tel[0];
  }catch(e){if(v===epoch&&view===contactView&&phoneDialog.open&&e.name!=='AbortError')contactStatus('Enter the contact’s number to continue.')}
 };
 $('contactForm').onsubmit=async event=>{
  event.preventDefault();
  const v=epoch,view=contactView,send=$('invitePhone');
  const current=()=>v===epoch&&view===contactView&&phoneDialog.open;
  send.disabled=true;contactStatus('');
  try{
   const sent=await contactRpc('vybe_invite_contact_v1414',{p_phone:canonicalPhone($('contactPhone').value)});
   if(!current())return;
   contactStatus(sent?'Chat request sent. You can message when it’s accepted.':'A chat request couldn’t be sent to this number. Check the number or ask the member to turn on phone discovery.');
   if(sent)await refresh();
  }catch(e){if(current())contactStatus(e.message)}
  finally{if(current())send.disabled=false}
 };
 click('sendMsg',async()=>{
  if(!peer)return;const p=peer,me=uid,v=epoch,txt=$('draft').value.trim();if(!txt)return;
  const key=await secret(p,pair),iv=crypto.getRandomValues(new Uint8Array(12)),id=crypto.randomUUID();
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id,me,p.id)},key,enc.encode(txt));
  if(v!==epoch||p!==peer)return;
  await call('send',{peer:p.id,id,envelope:b64(iv)+'.'+b64(ct)});
  if(v===epoch&&p===peer){$('draft').value='';await history()}
 });
 $('signCircle').onclick=login;
 setInterval(async()=>{
  if(!open||!uid||document.hidden||loading)return;
  loading=true;
  try{await refresh();await history()}
  catch{/* Keep this thread visible during transient errors. A successful refresh reconciles contact access. */}
  finally{loading=false}
 },7000);
 // Faster thread-only polling; no database publication changes required.
 let threadBusy=false;setInterval(async()=>{if(!open||!peer||document.hidden||loading||threadBusy)return;threadBusy=true;try{await history()}catch(e){/* regular refresh handles access changes */}finally{threadBusy=false}},2000);
 $('draft').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!$('sendMsg').disabled)$('sendMsg').click()}});
 return {open:openCircle,close,status:async reel=>{await member();await call('status',{reel});notice('Added to your friends-only status for 24 hours.')}};
}
