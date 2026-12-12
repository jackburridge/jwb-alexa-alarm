const origin = 'https://jackburridge.github.io';
const host = 'https://layla.amazon.co.uk';
let nextRing = 0;

async function amazonSession(cookieHeader) {
  const language = await fetch(host+'/api/language', {headers:{Cookie:cookieHeader,Origin:host,Referer:host+'/spa/index.html','User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36','Accept-Language':'en-GB,en;q=0.8'},redirect:'manual'});
  const setCookies = language.headers.getSetCookie();
  const csrfCookie = setCookies.map(c=>c.split(';',1)[0]).find(c=>c.startsWith('csrf='));
  if (!csrfCookie) { console.error('alexa-language-response', language.status, language.url, setCookies.map(c=>c.split('=',1)[0])); throw Error('Alexa session expired'); }
  const csrf = csrfCookie.slice(5);
  return {Cookie:cookieHeader+'; '+csrfCookie, csrf, Origin:host, Referer:host+'/spa/index.html'};
}

export default {async fetch(request, env) {
  const requestUrl = new URL(request.url);
  const headers = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store'};
  const reply = (status,message) => Response.json({message},{status,headers});
  if (requestUrl.pathname !== '/recordings') return reply(404,'Unknown route');
  if (request.headers.get('Origin') !== origin) return reply(403,'Open the recording page.');
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
  if (request.method !== 'POST') return reply(405,'Use POST.');
  if (!env.ALEXA_COOKIE) return reply(503,'The owner still needs to connect Alexa.');
  if (Date.now() < nextRing) return reply(429,'Please wait 30 seconds.');
  const size = Number(request.headers.get('Content-Length'));
  if (!size || size > 4096) return reply(413,'Invalid recording link.');
  let stage = 'parse-recording-link';
  try {
    const {audioUrl:audioUrlValue} = await request.json();
    const audioUrl = new URL(audioUrlValue);
    if (audioUrl.protocol !== 'https:' || audioUrl.hostname !== 'aisenseapi.com' || audioUrl.port || audioUrl.username || audioUrl.password || audioUrl.search || audioUrl.hash || !/^\/services\/v1\/storage\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(audioUrl.pathname)) {
      return reply(400,'Upload a recording first.');
    }
    nextRing = Date.now()+30000;
    stage = 'fetch-alexa-csrf';
    const session = await amazonSession(env.ALEXA_COOKIE);
    stage = 'list-echo-devices';
    const deviceResponse = await fetch(host+'/api/devices-v2/device?cached=false',{headers:session,redirect:'manual'});
    if (!deviceResponse.ok) throw Error('Echo device request returned HTTP '+deviceResponse.status);
    const devices = await deviceResponse.json();
    const target = devices.devices.find(d=>d.accountName==="jack's Echo Pop");
    if (!target) throw Error('Device unavailable');
    stage = 'send-to-echo';
    const node = {'@type':'com.amazon.alexa.behaviors.model.OpaquePayloadOperationNode',type:'Alexa.Speak',operationPayload:{deviceType:target.deviceType,deviceSerialNumber:target.serialNumber,customerId:target.deviceOwnerCustomerId,locale:'en-GB',textToSpeak:'<speak><audio src="'+audioUrl.href+'"/></speak>'}};
    const sequence = {'@type':'com.amazon.alexa.behaviors.model.Sequence',startNode:node};
    const sent = await fetch(host+'/api/behaviors/preview',{method:'POST',redirect:'manual',headers:{...session,'Content-Type':'application/json'},body:JSON.stringify({behaviorId:'PREVIEW',sequenceJson:JSON.stringify(sequence),status:'ENABLED'})});
    if (!sent.ok) throw Error('Echo playback request returned HTTP '+sent.status);
    return reply(200,'Amazon accepted the message.');
  } catch (error) {
    console.error('delivery-stage-failed', stage, error instanceof Error ? error.message : 'unknown');
    return reply(502,'Delivery failed. Please contact the owner.');
  }
}};
