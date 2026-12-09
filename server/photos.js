import decode from './vendor/jpeg-decoder.cjs';
import { requireThat } from './security.js';

export function inspectJpeg(value) {
  const prefix='data:image/jpeg;base64,';
  requireThat(typeof value==='string' && value.startsWith(prefix) && value.length<3200000,'Use a JPEG photograph under 2.4 MB.');
  const encoded=value.slice(prefix.length);
  const bytes=Buffer.from(encoded,'base64');
  requireThat(bytes.length>=4 && bytes.toString('base64')===encoded && bytes.readUInt16BE(0)===0xffd8 && bytes.readUInt16BE(bytes.length-2)===0xffd9,'The JPEG is incomplete or unreadable.');
  let pixels;
  try{
    pixels=decode(bytes,{maxResolutionInMP:4,maxMemoryUsageInMB:80,tolerantDecoding:false,formatAsRGBA:false});
  }catch{requireThat(false,'Choose a readable JPEG up to four megapixels.');}
  const {width,height,data}=pixels;
  requireThat(width>0 && height>0,'The photograph has no visible pixels.');
  const rgb=[0,0,0];
  let count=0;
  const stride=3*Math.max(1,Math.floor(width*height/8192));
  for(let offset=0;offset<data.length;offset+=stride){
    for(let channel=0;channel<3;channel++)rgb[channel]+=data[offset+channel];
    count++;
  }
  const r=Math.round(rgb[0]/count),g=Math.round(rgb[1]/count),b=Math.round(rgb[2]/count);
  const meanColour='#'+[r,g,b].map(channel=>channel.toString(16).padStart(2,'0')).join('');
  const luminance=Math.round((0.2126*r+0.7152*g+0.0722*b)/255*100);
  return {width,height,bytes:bytes.length,aspectRatio:Math.round((width/height)*100)/100,meanColour,luminance};
}
export function jpeg(value){
  if(value===null || value===undefined || value==='')return null;
  inspectJpeg(value);
  return value;
}
