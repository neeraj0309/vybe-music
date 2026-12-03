const maxTagSize = 1024 * 1024;
const textEncodings = ['windows-1252', 'utf-16le', 'utf-16be', 'utf-8'];

function numberAt(bytes, offset, width, bits) {
  let result=0;
  for(const value of bytes.subarray(offset,offset+width))result=(result<<bits)+value;
  return result;
}

function decodeFrame(frame) {
  const encoding=frame[0];
  if(frame.length<5||encoding>=textEncodings.length)return '';
  const wide=encoding===1||encoding===2;
  let at=4;
  while(at<frame.length&&(frame[at]!==0||wide&&frame[at+1]!==0))at+=wide?2:1;
  const value=frame.subarray(at+(wide?2:1));
  let decoder=textEncodings[encoding];
  if(encoding===1&&value[0]!==255&&value[0]!==254){
    if(frame[4]===254&&frame[5]===255)decoder='utf-16be';
  }
  return new TextDecoder(decoder).decode(value).replace(/^\uFEFF/,'').replace(/\0+$/,'').trim();
}

function tagSize(header){
  if(header.length<10||header[0]!==73||header[1]!==68||header[2]!==51||
     ![2,3,4].includes(header[3])||header[5]&0x80||header.slice(6,10).some(byte=>byte>127))return 0;
  const length=numberAt(header,6,4,7);
  return length<=maxTagSize?length:0;
}

function parseLyrics(header,bytes){
  const version=header[3], old=version===2, width=old?6:10;
  const ext=Boolean(header[5]&0x40);
  if(old&&ext)return '';
  let at=ext?numberAt(bytes,0,4,version===4?7:8)+(version===3?4:0):0;
  const decoder=new TextDecoder();
  while(at>=0&&at+width<=bytes.length){
    const id=decoder.decode(bytes.subarray(at,at+(old?3:4)));
    const limit=numberAt(bytes,at+(old?3:4),old?3:4,version===4?7:8);
    const complex=!old&&(version===4?bytes[at+9]&0x4f:bytes[at+9]&0xe0);
    at+=width;
    if(limit<=0||at+limit>bytes.length)return '';
    if(id===(old?'ULT':'USLT')&&!complex){
      const value=decodeFrame(bytes.subarray(at,at+limit));
      if(value&&Array.from(value).length<=12000)return value;
    }
    at+=limit;
  }
  return '';
}

export async function embeddedLyricsFromFile(file){
  const header=new Uint8Array(await file.slice(0,10).arrayBuffer());
  const size=tagSize(header);
  if(!size)return '';
  return parseLyrics(header,new Uint8Array(await file.slice(10,10+size).arrayBuffer()));
}

export async function embeddedLyricsFromUrl(url){
  const response=await fetch(url,{headers:{Range:'bytes=0-'+(maxTagSize+9)}});
  if(!response.ok||!response.body)throw Error('Audio download failed.');
  const reader=response.body.getReader(), header=new Uint8Array(10);
  let headerBytes=0, tag, used=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)return '';
      let at=0;
      if(!tag){
        at=Math.min(value.length,10-headerBytes);
        header.set(value.subarray(0,at),headerBytes);
        headerBytes+=at;
        if(headerBytes<10)continue;
        const size=tagSize(header);
        if(!size)return '';
        tag=new Uint8Array(size);
      }
      const length=Math.min(tag.length-used,value.length-at);
      tag.set(value.subarray(at,at+length),used);
      used+=length;
      if(used===tag.length)return parseLyrics(header,tag);
    }
  }finally{await reader.cancel().catch(()=>{});}
}
