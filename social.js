import {setIcon} from './icons.js?v=13.1';

export function mountSocial({db,member}) {
 const panel=document.createElement('dialog'); panel.className='socialDialog';panel.setAttribute('aria-labelledby','socialDialogTitle'); document.body.append(panel);
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
 const check=({data,error})=>{if(error)throw error;return data};
 let seq=0; const close=()=>{seq++;panel.close();panel.replaceChildren()}; panel.addEventListener('cancel',e=>{e.preventDefault();close()});
 function button(text,fn){const b=el('button',text);b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){if(panel.open)panel.append(el('p',e.message))}finally{b.disabled=false}};return b}
 async function open(title,render,onClose){const v=++seq;panel.classList.toggle('reelComments',Boolean(onClose));if(onClose)panel.addEventListener('close',onClose,{once:true});const head=el('div');head.className='dialogHead';const heading=el('h2',title);heading.id='socialDialogTitle';const exit=button('',close);exit.className='iconButton';setIcon(exit,'close','Close');head.append(heading,exit);panel.replaceChildren(head);if(!panel.open)panel.showModal();try{const s=await member();if(v!==seq)return;await render(s.session.user.id,v)}catch(e){if(v===seq)panel.append(el('p',e.message))}}
 async function photo(path,parent,cover=false){if(!path)return;const {data,error}=await db.storage.from('vybe-profile').createSignedUrl(path,120);if(error)return;const img=el('img');img.src=data.signedUrl;img.alt=cover?'Profile cover':'Profile photo';img.style.cssText=cover?'width:100%;height:120px;object-fit:cover;border-radius:12px':'width:72px;height:72px;object-fit:cover;border-radius:50%';parent.append(img)}
 async function media(uid,p,v){for(const [field,label] of [['avatar_path','Profile photo'],['cover_path','Cover image']]){const area=el('div');panel.append(el('h3',label),area);await photo(p?.[field],area,field==='cover_path');if(v!==seq)return;const file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';panel.append(file,button('Upload '+label,async()=>{if(!p)throw Error('Save your profile first, then reopen it.');const f=file.files[0];if(!f||f.size>5242880||!['image/jpeg','image/png','image/webp'].includes(f.type))throw Error('Choose a JPEG, PNG or WebP under 5 MB.');const path=uid+'/'+field;check(await db.storage.from('vybe-profile').upload(path,f,{upsert:true,contentType:f.type}));check(await db.from('vybe_social_profiles').update({[field]:path}).eq('user_id',uid));if(v===seq){area.replaceChildren();await photo(path,area,field==='cover_path')}}))}}
 async function activity(){await open('Activity',async(uid,v)=>{const rows=check(await db.from('vybe_follows').select('follower,vybe_social_profiles!vybe_follows_follower_fkey(handle,display_name)').eq('followed',uid).limit(100));if(v!==seq)return;panel.append(el('h3','Your followers'));for(const r of rows)panel.append(el('p',r.vybe_social_profiles?.display_name+' @'+r.vybe_social_profiles?.handle));if(!rows.length)panel.append(el('p','No followers yet.'))})}
 async function profile(){await open('Your social profile',async(uid,v)=>{const p=check(await db.from('vybe_social_profiles').select('*').eq('user_id',uid).maybeSingle());if(v!==seq)return;const fields=['handle','display_name','bio'].map(k=>{const i=el('input');i.placeholder=k;i.value=p?.[k]||'';i.maxLength=k==='handle'?24:k==='bio'?180:60;panel.append(el('label',k.replace('_',' ')),i);return i});panel.append(button('Save profile',async()=>{check(await db.from('vybe_social_profiles').upsert({user_id:uid,handle:fields[0].value.trim().toLowerCase(),display_name:fields[1].value.trim(),bio:fields[2].value.trim()}));if(v===seq)panel.append(el('p','Profile saved. Reopen to upload photos.'))}));await media(uid,p,v)})}
 async function discover(){await open('Discover people',async(uid,v)=>{const input=el('input');input.placeholder='Search username';const results=el('div');panel.append(input,button('Search',async()=>{const q=input.value.trim().toLowerCase();if(!/^[a-z0-9_]{1,24}$/.test(q))throw Error('Enter a username.');const rows=check(await db.from('vybe_social_profiles').select('*').ilike('handle',q+'%').limit(30));const follows=check(await db.from('vybe_follows').select('followed').eq('follower',uid));if(v!==seq)return;results.replaceChildren();for(const p of rows){const row=el('div');await photo(p.avatar_path,row);if(v!==seq)return;row.append(el('h3',p.display_name+' @'+p.handle),el('p',p.bio));if(p.user_id!==uid){let following=follows.some(f=>f.followed===p.user_id);const b=button(following?'Unfollow':'Follow',async()=>{if(following)check(await db.from('vybe_follows').delete().eq('follower',uid).eq('followed',p.user_id));else check(await db.from('vybe_follows').insert({follower:uid,followed:p.user_id}));following=!following;b.textContent=following?'Unfollow':'Follow'});row.append(b,button('Report',async()=>{const reason=prompt('Why are you reporting this profile?');if(!reason?.trim())return;check(await db.from('vybe_social_reports').insert({reporter:uid,subject:p.user_id,reason:reason.trim().slice(0,500)}));if(v===seq)panel.append(el('p','Report submitted for administrator review.'))}))}results.append(row)}if(!rows.length)results.append(el('p','No matches.'))}),results)})}
 async function comments(clip,onClose){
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
     if(r.author===uid)row.append(button('Delete',async()=>{check(await db.from('vybe_comments').delete().eq('id',r.id));await refresh()}));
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
     draft.value='';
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
