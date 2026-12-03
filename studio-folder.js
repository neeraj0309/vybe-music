import {embeddedLyricsFromFile} from './studio-lyrics.js?v=14.12';

export const columns = [
  'file','title','artist','language','genre','mood','album','rights_holder','licence_reference',
  'territory','licence_start','licence_expiry','streaming','commercial','reels','public_licence',
  'licence_url','source_url','cover_file','lyrics_file','lyrics_credit','lyrics_source_url'
];

export const template = '\uFEFF' + columns.join(',') + '\r\n';

function parseCsv(text) {
  const rows = [];
  let row = [], value = '', quoted = false, closed = false;
  function pushValue(){row.push(value.trim());value='';closed=false;}
  function pushRow(){pushValue();rows.push(row);row=[];}
  for (let i=0; i<text.length; i++) {
    const c=text[i];
    if (quoted) {
      if(c!=='"'){value+=c;continue}
      if(text[i+1]==='"'){value+='"';i++;continue}
      quoted=false;closed=true;continue;
    }
    if (c===','){pushValue();continue}
    if (c==='\n'||c==='\r'){
      if(c==='\r'&&text[i+1]==='\n')i++;
      pushRow();continue;
    }
    if (closed) {
      if(c===' '||c==='\t')continue;
      throw Error('Use a comma after the closing quote in row '+(rows.length+1)+'.');
    }
    if (c==='"'){
      if(value.trim())throw Error('Put double quotes around the whole field in row '+(rows.length+1)+'.');
      value='';quoted=true;
    }else value+=c;
  }
  if(quoted)throw Error('A quoted field is still open in row '+(rows.length+1)+'.');
  if(row.length||value||closed)pushRow();
  return rows;
}

function pathKey(path){
  return path.replaceAll('\\','/').normalize('NFC').toLowerCase();
}

function relativePath(value){
  const path=value.replaceAll('\\','/').replace(/^\.\//,'');
  if(!path || /[:\u0000-\u001f]/.test(path) || path.split('/').some(part=>!part||part==='.'||part==='..'))
    throw Error('Enter a file path relative to the folder containing tracks.csv.');
  return path;
}

function date(value){
  if(!value)return null;
  const parsed=new Date(value+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)
    throw Error('Enter licence dates in YYYY-MM-DD format.');
  return value;
}

function permission(value,name){
  if(!value||/^(no|false|0)$/i.test(value))return false;
  if(/^(yes|true|1)$/i.test(value))return true;
  throw Error('Enter Yes or No for '+name+'.');
}

export async function readFolderManifest(files,mime) {
  const byPath=new Map();
  const roots=new Set();
  for(const file of files){
    if(!file.webkitRelativePath)throw Error('Use Choose release folder so Studio can match files to their paths.');
    const [root,...parts]=file.webkitRelativePath.split('/');
    roots.add(root);
    const path=parts.join('/'), key=pathKey(path);
    if(byPath.has(key))throw Error('The folder contains duplicate file paths for '+path+'.');
    byPath.set(key,file);
  }
  if(roots.size!==1)throw Error('Choose one release folder at a time.');
  const manifest=byPath.get('tracks.csv');
  if(!manifest)throw Error('Put tracks.csv directly inside the selected release folder.');
  if(manifest.size>256*1024)throw Error('Keep tracks.csv under 256 KB.');
  const csv=parseCsv((await manifest.text()).replace(/^\uFEFF/,''));
  const header=csv.shift()?.map(cell=>cell.toLowerCase());
  if(!header||!['file','title','artist','rights_holder','licence_reference','territory'].every(key=>header.includes(key)))
    throw Error('Use the tracks.csv template. The file, title, artist, rights_holder, licence_reference and territory columns are required.');
  if(new Set(header).size!==header.length)throw Error('Keep only one of each column header in tracks.csv.');
  const rows=csv.map((cells,i)=>({cells,line:i+2})).filter(({cells})=>cells.some(Boolean));
  if(!rows.length)throw Error('Add at least one song row to tracks.csv.');
  if(rows.length>500)throw Error('Use up to 500 song rows per release folder.');
  const seen=new Set(), entries=[], issues=[];
  for(const {cells,line} of rows){
    try{
      if(cells.length>header.length)throw Error('This row has extra columns. Put titles containing commas inside double quotes.');
      const data=Object.fromEntries(header.map((key,i)=>[key,cells[i]||'']));
      const path=relativePath(data.file);
      const key=pathKey(path), file=byPath.get(key);
      if(seen.has(key))throw Error('This audio file is listed more than once.');
      seen.add(key);
      if(!file)throw Error('Audio file is missing — '+path);
      if(!mime(file)||!file.size||file.size>50*1024*1024)throw Error('Choose a supported audio file up to 50 MB.');
      const read=name=>data[name]||'';
      if(!data.title||!data.artist||!data.rights_holder||!data.licence_reference||!data.territory)
        throw Error('Complete the title, artist, rights holder, licence evidence and territory.');
      const [first,second,third]=path.split('/').slice(0,-1);
      const details={
        album:read('album'),genre:read('genre')||second||first||'',
        language:read('language')||(second?first:''),mood:read('mood')||third||'',
        licence:read('public_licence'),licenceUrl:read('licence_url')
      };
      if(!details.language)throw Error('Enter a language, or use Language/Genre folders.');
      const rights={
        rights_holder:data.rights_holder,licence_reference:data.licence_reference,territory:data.territory,
        valid_from:date(read('licence_start')),valid_until:date(read('licence_expiry')),
        streaming_allowed:permission(read('streaming'),'streaming'),
        commercial_allowed:permission(read('commercial'),'commercial'),reels_allowed:permission(read('reels'),'reels')
      };
      let cover=null, lyrics=null;
      if(read('cover_file')){
        cover=byPath.get(pathKey(relativePath(data.cover_file)));
        if(!cover||!cover.size||cover.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(cover.type))
          throw Error('Choose a JPG, PNG or WebP cover up to 5 MB from this folder.');
      }
      const sidecar=path.replace(/\.[^./]+$/,'.lyrics.txt');
      const explicit=read('lyrics_file');
      const lyricsFile=explicit?byPath.get(pathKey(relativePath(explicit))):byPath.get(pathKey(sidecar));
      if((explicit||lyricsFile)&&(!lyricsFile||!lyricsFile.name.toLowerCase().endsWith('.txt')||lyricsFile.size>48*1024))
        throw Error('Choose the matching UTF-8 .txt lyrics file.');
      const body=lyricsFile?(await lyricsFile.text()).trim():/\.mp3$/i.test(path)?await embeddedLyricsFromFile(file):'';
      if((explicit||lyricsFile)&&!body)throw Error('The lyrics file is empty.');
      if(body){
        const credit=read('lyrics_credit')||[data.artist,details.licence].filter(Boolean).join(' · ');
        if(Array.from(body).length>12000||credit.length>300)
          throw Error('Enter up to 12,000 characters of lyrics and a credit of up to 300 characters.');
        lyrics={body,credit,source_url:read('lyrics_source_url')||read('source_url')||null};
      }
      entries.push({file,path,title:data.title,artist:data.artist,source:read('source_url'),state:'Ready',manifest:{details,rights,cover,lyrics}});
    }catch(error){issues.push('Row '+line+' — '+error.message);}
  }
  if(issues.length)return {entries:[],issues,unlisted:0};
  const unlisted=[...byPath].filter(([key,file])=>mime(file)&&!seen.has(key)).length;
  return {entries,issues:[],unlisted};
}
