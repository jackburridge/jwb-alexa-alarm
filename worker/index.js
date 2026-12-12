const origin = 'https://jackburridge.github.io';
const host = 'https://layla.amazon.co.uk';
let nextRing = 0;

async function amazonSession(cookieHeader) {
  const language = await fetch(host+'/api/language', {headers:{Cookie:cookieHeader},redirect:'manual'});
  const csrfCookie = language.headers.getSetCookie().map(c=>c.split(';',1)[0]).find(c=>c.startsWith('csrf='));
  if (!csrfCookie) throw Error('Alexa session expired');
  const csrf = csrfCookie.slice(5);
  return {Cookie:cookieHeader+'; '+csrfCookie, csrf, Origin:host, Referer:host+'/spa/index.html'};
}

export default {async fetch(request, env) {
  const headers = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store'};
  const reply = (status,message) => Response.json({message},{status,headers});
  if (new URL(request.url).pathname !== '/recordings') return reply(404,'Unknown route');
  if (request.headers.get('Origin') !== origin) return reply(403,'Open the recording page.');
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
  if (request.method !== 'POST') return reply(405,'Use POST.');
  if (!env.ALEXA_COOKIE) return reply(503,'The owner still needs to connect Alexa.');
  if (Date.now() < nextRing) return reply(429,'Please wait 30 seconds.');
  const size = Number(request.headers.get('Content-Length'));
  if (!size || size > 180000) return reply(413,'Recording too large.');
  try {
    const {audio} = await request.json();
    const bytes = Uint8Array.from(atob(audio), c=>c.charCodeAt(0));
    const frameOffset = bytes[0]===73 && bytes[1]===68 && bytes[2]===51 ? 10+((bytes[6]&127)<<21)+((bytes[7]&127)<<14)+((bytes[8]&127)<<7)+(bytes[9]&127) : 0;
    if (bytes.length > 96000 || frameOffset+1>=bytes.length || bytes[frameOffset]!==255 || (bytes[frameOffset+1]&224)!==224) return reply(400,'Record a short MP3.');
    nextRing = Date.now()+30000;
    const session = await amazonSession(env.ALEXA_COOKIE);
    const devices = await (await fetch(host+'/api/devices-v2/device?cached=false',{headers:session,redirect:'error'})).json();
    const target = devices.devices.find(d=>d.accountName==="jack's Echo Pop");
    if (!target) throw Error('Device unavailable');
    const form = new FormData();
    form.set('reqtype','fileupload');
    form.set('fileToUpload',new Blob([bytes],{type:'audio/mpeg'}),'doorbell.mp3');
    const upload = await fetch('https://catbox.moe/user/api.php',{method:'POST',body:form});
    const url=(await upload.text()).trim();
    if (!upload.ok || !/^https:\/\/files\.catbox\.moe\/[\w-]+\.mp3$/.test(url)) throw Error('Upload failed');
    const node = {'@type':'com.amazon.alexa.behaviors.model.OpaquePayloadOperationNode',type:'Alexa.Speak',operationPayload:{deviceType:target.deviceType,deviceSerialNumber:target.serialNumber,customerId:target.deviceOwnerCustomerId,locale:'en-GB',textToSpeak:'<speak><audio src="'+url+'"/></speak>'}};
    const sequence = {'@type':'com.amazon.alexa.behaviors.model.Sequence',startNode:node};
    const sent = await fetch(host+'/api/behaviors/preview',{method:'POST',redirect:'error',headers:{...session,'Content-Type':'application/json'},body:JSON.stringify({behaviorId:'PREVIEW',sequenceJson:JSON.stringify(sequence),status:'ENABLED'})});
    if (!sent.ok) throw Error('Playback failed');
    return reply(200,'Amazon accepted the message.');
  } catch { return reply(502,'Delivery failed. Please contact the owner.'); }
}};
