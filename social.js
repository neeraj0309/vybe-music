import {icon,setIcon} from './icons.js?v=14.4';

export function mountSocial({db,member,watch,openLibrary,createReel}) {
 const panel=document.createElement('dialog'); panel.className='socialDialog';panel.setAttribute('aria-labelledby','socialDialogTitle'); document.body.append(panel);
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
 const check=({data,error})=>{if(error)throw error;return data};
 let seq=0; const close=()=>{seq++;panel.close();panel.replaceChildren()}; panel.addEventListener('cancel',e=>{e.preventDefault();close()});
 function button(text,fn){const b=el('button',text);b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){if(panel.open)panel.append(el('p',e.message))}finally{b.disabled=false}};return b}
 async function open(title,render,onClose){const v=++seq;panel.classList.toggle('reelComments',Boolean(onClose));if(onClose)panel.addEventListener('close',onClose,{once:true});const head=el('div');head.className='dialogHead';const heading=el('h2',title);heading.id='socialDialogTitle';const exit=button('',close);exit.className='iconButton';setIcon(exit,'close','Close');head.append(heading,exit);panel.replaceChildren(head);if(!panel.open)panel.showModal();try{const s=await member();if(v!==seq)return;await render(s.session.user.id,v)}catch(e){if(v===seq)panel.append(el('p',e.message))}}
 async function loadPhoto(path,cover){
  if(!path)return null;
  const {data,error}=await db.storage.from('vybe-profile').createSignedUrl(path,120);
  if(error||!data?.signedUrl)return null;
  const img=el('img');
  img.src=data.signedUrl;
  img.alt=cover?'Profile cover':'Profile photo';
  return img;
 }
 async function photo(path,parent,cover=false,onView){
  const img=await loadPhoto(path,cover);
  if(!img)return;
  if(!onView){
   img.className='memberThumbnail';
   parent.append(img);
   return;
  }
  const preview=button('',onView);
  preview.className='profileImageButton';
  preview.setAttribute('aria-label',cover?'View full cover photo':'View full profile photo');
  preview.append(img);
  parent.append(preview);
 }
 async function viewPhoto(path,cover,owner){
  await open(cover?'Cover photo':'Profile photo',async(_,v)=>{
   const image=await loadPhoto(path,cover);
   if(v!==seq)return;
   const preview=el('div');preview.className='fullProfilePhoto';
   preview.append(image||el('p','Photo unavailable.'));
   const back=button('Back to profile',()=>profile(owner));
   panel.append(preview,back);
   back.focus();
  });
 }
 async function compactPhoto(file,cover){
  if(file.size>20*1024*1024)throw Error('Choose an image under 20 MB.');
  const url=URL.createObjectURL(file);
  try{
   const img=new Image();img.src=url;
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Choose a JPEG, PNG or WebP image your browser can open.'));});
   const ratio=Math.min(1,(cover?1200:640)/Math.max(img.naturalWidth,img.naturalHeight));
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
   canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#f8f6fb';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Could not resize the photo.')),'image/jpeg',.83));
  }finally{URL.revokeObjectURL(url)}
 }
 function collection(title,reels){
  const section=el('section');section.className='profileGrid';
  section.append(el('h3',title));
  if(!reels.length){section.append(el('p','Nothing here yet.'));return section}
  const grid=el('div');
  const states={legacy:'Upload again for automatic checks',queued:'Waiting for automated checks',checking:'Checking',withheld:'Not published',unavailable:'Check unavailable'};
  for(const reel of reels){
   const item=el('article');
   if(reel.approved===false)item.append(el('strong',reel.caption),el('small',states[reel.state]||'Pending'));
   else{
    const show=button(reel.caption,()=>{close();watch(reel.target)});
    show.prepend(icon('play'));item.append(show);
   }
   grid.append(item);
  }
  section.append(grid);return section;
 }
 async function editProfile(uid,person){
  await open('Edit profile',async(_,v)=>{
   const form=el('form');form.className='profileEditor';
   const fields={};
   for(const [name,label,max] of [['handle','Username',24],['display_name','Display name',60],['bio','Bio',180]]){
    const input=el(name==='bio'?'textarea':'input');
    input.name=name;input.maxLength=max;input.value=person?.[name]||'';input.required=name!=='bio';
    if(name==='handle'){input.minLength=3;input.autocapitalize='none'}
    const wrapper=el('label',label);wrapper.append(input);form.append(wrapper);fields[name]=input;
   }
   const files={};
   for(const [field,label] of [['avatar_path','Profile photo'],['cover_path','Cover image']]){
    const wrapper=el('label',label),input=el('input');
    input.type='file';input.accept='image/*';wrapper.append(input);form.append(wrapper);files[field]=input;
   }
   const save=el('button','Save profile');save.className='primary';save.type='submit';
   const status=el('p');status.className='profileStatus';status.setAttribute('role','status');
   form.append(save,status);panel.append(form);
   form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    const handle=fields.handle.value.trim().toLowerCase(),displayName=fields.display_name.value.trim();
    if(!/^[a-z0-9_]{3,24}$/.test(handle)||!displayName){status.textContent='Enter a display name and a username with 3–24 letters, numbers or underscores.';return}
    save.disabled=true;status.textContent='Saving profile…';
    try{
     check(await db.from('vybe_social_profiles').upsert({user_id:uid,handle,display_name:displayName,bio:fields.bio.value.trim()}));
     for(const [key,input] of Object.entries(files)){
      if(!input.files[0])continue;
      status.textContent=key==='avatar_path'?'Preparing profile photo…':'Preparing cover photo…';
      const blob=await compactPhoto(input.files[0],key==='cover_path');
      const path=uid+'/'+key;
      status.textContent='Uploading photo…';
      check(await db.storage.from('vybe-profile').upload(path,blob,{upsert:true,contentType:'image/jpeg',cacheControl:'0'}));
      check(await db.from('vybe_social_profiles').update({[key]:path}).eq('user_id',uid));
     }
     if(v===seq)await profile(uid);
    }catch(error){if(v===seq)status.textContent=error.message||'Profile could not be saved.'}
    finally{save.disabled=false}
   };
  });
 }
 async function activity(){await open('Activity',async(uid,v)=>{const rows=check(await db.from('vybe_follows').select('follower,vybe_social_profiles!vybe_follows_follower_fkey(handle,display_name)').eq('followed',uid).limit(100));if(v!==seq)return;panel.append(el('h3','Your followers'));for(const r of rows)panel.append(el('p',r.vybe_social_profiles?.display_name+' @'+r.vybe_social_profiles?.handle));if(!rows.length)panel.append(el('p','No followers yet.'))})}
 async function profile(target){
  await open('VYBE profile',async(uid,v)=>{
   const owner=target||uid;
   const [personResult,profileResult]=await Promise.all([
    db.from('vybe_social_profiles').select('user_id,handle,display_name,bio,avatar_path,cover_path').eq('user_id',owner).maybeSingle(),
    db.rpc('vybe_profiles_v14',{p_user:owner})
   ]);
   if(v!==seq)return;
   const person=check(personResult),stats=check(profileResult);
   const header=el('div');header.className='vybeProfile';
   const cover=el('div');cover.className='profileCover';
   const identity=el('div');identity.className='profileIdentity';
   const avatar=el('div');avatar.className='profileAvatar';
   const name=el('div');name.append(el('h3',person?.display_name||(owner===uid?'Your profile':'VYBE member')));
   if(person?.handle)name.append(el('small','@'+person.handle));
   identity.append(avatar,name);header.append(cover,identity);
   if(person?.bio)header.append(el('p',person.bio));
   const statsBar=el('div');statsBar.className='profileStats';
   for(const [label,n] of [['Reels',stats.posted],['Followers',stats.followers],['Following',stats.following]]){
    const count=el('div');count.append(el('strong',String(n||0)),el('small',label));statsBar.append(count);
   }
   header.append(statsBar);
   if(owner===uid)header.append(button(person?'Edit profile':'Set up profile',()=>editProfile(uid,person)));
   else if(person){
    const mine=check(await db.from('vybe_follows').select('followed').eq('follower',uid).eq('followed',owner).maybeSingle());
    if(v!==seq)return;
    let following=Boolean(mine);
    const follow=button(following?'Unfollow':'Follow',async()=>{
     if(following)check(await db.from('vybe_follows').delete().eq('follower',uid).eq('followed',owner));
     else check(await db.from('vybe_follows').insert({follower:uid,followed:owner}));
     following=!following;
     follow.textContent=following?'Unfollow':'Follow';
     statsBar.children[1].firstChild.textContent=String(Math.max(0,Number(stats.followers)+(following===Boolean(mine)?0:following?1:-1)));
    });
    header.append(follow);
   }
   if(owner===uid){
    const shortcuts=el('div');shortcuts.className='profileShortcuts';
    shortcuts.append(button('Music library',()=>{close();openLibrary()}),button('Create a reel',()=>{close();createReel()}));
    header.append(shortcuts);
   }
   const reelGrid=collection('Reels',stats.reels);
   const repostGrid=collection('Reposts',stats.reposts);
   const tabs=el('div');tabs.className='profileSections';
   tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Profile content');
   const reelsTab=button('Reels',()=>choose(reelsTab));
   const repostsTab=button('Reposts',()=>choose(repostsTab));
   function choose(current){
    reelGrid.hidden=current!==reelsTab;
    repostGrid.hidden=current!==repostsTab;
    for(const entry of [reelsTab,repostsTab])entry.setAttribute('aria-pressed',String(entry===current));
   }
   tabs.append(reelsTab,repostsTab);choose(reelsTab);
   panel.append(header,tabs,reelGrid,repostGrid);
   if(!person?.avatar_path)avatar.append(icon('profile'));
   await Promise.all([
    photo(person?.avatar_path,avatar,false,()=>viewPhoto(person.avatar_path,false,owner)),
    photo(person?.cover_path,cover,true,()=>viewPhoto(person.cover_path,true,owner))
   ]);
  });
 }
 async function discover(){await open('Discover people',async(uid,v)=>{const input=el('input');input.placeholder='Search username';const results=el('div');panel.append(input,button('Search',async()=>{const q=input.value.trim().toLowerCase();if(!/^[a-z0-9_]{1,24}$/.test(q))throw Error('Enter a username.');const rows=check(await db.from('vybe_social_profiles').select('*').ilike('handle',q+'%').limit(30));const follows=check(await db.from('vybe_follows').select('followed').eq('follower',uid));if(v!==seq)return;results.replaceChildren();for(const p of rows){const row=el('div');await photo(p.avatar_path,row);if(v!==seq)return;row.append(el('h3',p.display_name+' @'+p.handle),el('p',p.bio),button('View profile',()=>profile(p.user_id)));if(p.user_id!==uid){let following=follows.some(f=>f.followed===p.user_id);const b=button(following?'Unfollow':'Follow',async()=>{if(following)check(await db.from('vybe_follows').delete().eq('follower',uid).eq('followed',p.user_id));else check(await db.from('vybe_follows').insert({follower:uid,followed:p.user_id}));following=!following;b.textContent=following?'Unfollow':'Follow'});row.append(b,button('Report',async()=>{const reason=prompt('Why are you reporting this profile?');if(!reason?.trim())return;check(await db.from('vybe_social_reports').insert({reporter:uid,subject:p.user_id,reason:reason.trim().slice(0,500)}));if(v===seq)panel.append(el('p','Report submitted for administrator review.'))}))}results.append(row)}if(!rows.length)results.append(el('p','No matches.'))}),results)})}
 async function comments(clip,onClose,onCount){
  await open('Comments',async(uid,v)=>{
   const list=el('div');list.className='reelCommentList';
   const form=el('form');form.className='reelCommentForm';
   const draft=el('textarea');draft.maxLength=500;draft.rows=1;draft.required=true;
   draft.placeholder='Add a comment';draft.setAttribute('aria-label','Your comment');
   const post=el('button','Post');post.type='submit';
   const feedback=el('p');feedback.className='commentFeedback';feedback.setAttribute('role','status');
   form.append(draft,post,feedback);
   async function refresh(){
    const rows=check(await db.from('vybe_comments').select('id,author,body,vybe_social_profiles(handle)').eq('clip',clip).order('created_at',{ascending:false}).limit(50));
    if(v!==seq)return;
    list.replaceChildren();
    if(!rows.length){list.append(el('p','Be the first to comment.'));return}
    for(const r of rows){
     const row=el('article');row.className='reelComment';
     row.append(el('strong','@'+(r.vybe_social_profiles?.handle||'member')),el('p',r.body));
     if(r.author===uid)row.append(button('Delete',async()=>{check(await db.from('vybe_comments').delete().eq('id',r.id));onCount?.(-1);await refresh()}));
     list.append(row);
    }
   }
   form.onsubmit=async event=>{
    event.preventDefault();
    const body=draft.value.trim();
    if(!body||post.disabled)return;
    post.disabled=true;feedback.textContent='';
    try{
     check(await db.from('vybe_comments').insert({clip,author:uid,body}));
     draft.value='';onCount?.(1);
     await refresh();
    }catch(e){feedback.textContent=e.message}
    finally{post.disabled=false}
   };
   panel.append(list,form);
   try{await refresh()}catch(e){if(v===seq)feedback.textContent=e.message}
  },onClose);
 }
 db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')close()});return {profile,discover,comments,activity};
}
