/* All Amazon credentials stay on the server. */
'use strict';
const $ = id => document.getElementById(id);
const record = $('record'), send = $('send'), status = $('status');
const configuredEndpoint = window.DOORBELL_CONFIG?.endpoint?.trim() || '';
const storageEndpoint = window.DOORBELL_CONFIG?.storageEndpoint?.trim() || '';
let endpoint = '';
const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (configuredEndpoint) {
  try {
    const url = new URL(configuredEndpoint, window.location.href);
    if (url.protocol === 'https:' || (url.origin === window.location.origin && ['localhost', '127.0.0.1'].includes(url.hostname))) endpoint = url.href;
  } catch (_) { /* Leave delivery disabled for an invalid configuration. */ }
}
if (!endpoint || storageEndpoint !== 'https://aisenseapi.com/services/v1/storage') message('Message delivery isn’t ready yet. You can still record and save a message.');
let recorder, stream, blob, objectURL, timer, started, busy = false, cooldownUntil = 0;
let iosCapture = null, mp3Prepared = false;

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}
function releaseMicrophone() {
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
  clearInterval(timer);
}
function stopRecording() {
  if (iosCapture) { stopIOSRecording(); return; }
  if (recorder && recorder.state === 'recording') recorder.stop();
}
function fileExtension(type) {
  if (type.includes('mp4')) return 'm4a';
  if (type.includes('mpeg')) return 'mp3';
  if (type.includes('ogg')) return 'ogg';
  return 'webm';
}

function preferredRecordingTypes() {
  if (typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  // iOS Safari's native recording and audio decoders are most reliable with MP4/AAC.
  const types = isIOS
    ? ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus']
    : ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find(type => MediaRecorder.isTypeSupported(type));
}

function finishRecording(recordedBlob, alreadyMp3 = false) {
  releaseMicrophone();
  $('recording-box').classList.remove('is-recording');
  record.classList.remove('is-stop');
  $('record-label').textContent = 'RECORD AGAIN';
  $('record-symbol').textContent = '●';
  $('hint').textContent = 'MICROPHONE OFF';
  $('channel-state').textContent = 'STANDBY';
  if (!recordedBlob?.size) { message('No audio samples were recorded. Check microphone permission and try again.', true); return; }
  blob = recordedBlob;
  mp3Prepared = alreadyMp3;
  if (objectURL) URL.revokeObjectURL(objectURL);
  objectURL = URL.createObjectURL(blob);
  $('audio').src = objectURL;
  $('download').href = objectURL;
  $('download').download = 'doorbell-message.' + fileExtension(blob.type);
  $('preview').hidden = false;
  send.disabled = !endpoint || storageEndpoint !== 'https://aisenseapi.com/services/v1/storage';
  $('channel-state').textContent = 'READY';
  message(endpoint && storageEndpoint === 'https://aisenseapi.com/services/v1/storage' ? 'Have a listen, then send when you’re ready.' : 'Message delivery isn’t ready yet. You can listen and save your recording.');
}

function encodePcmToMp3(chunks, sampleRate) {
  const inputLength = chunks.reduce((total, chunk) => total + chunk.length, 0);
  if (!inputLength || !window.lamejs) throw new Error('No microphone samples were captured. Check microphone permission and try again.');
  const input = new Float32Array(inputLength);
  let inputOffset = 0;
  for (const chunk of chunks) { input.set(chunk, inputOffset); inputOffset += chunk.length; }
  const outLength = Math.ceil(input.length * 24000 / sampleRate);
  const pcm = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const position = i * sampleRate / 24000;
    const left = Math.floor(position), fraction = position - left;
    const a = input[Math.min(left, input.length - 1)];
    const b = input[Math.min(left + 1, input.length - 1)];
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round((a + (b - a) * fraction) * 32767)));
  }
  const encoder = new lamejs.Mp3Encoder(1, 24000, 48);
  const parts = [];
  for (let offset = 0; offset < pcm.length; offset += 1152) {
    const encoded = encoder.encodeBuffer(pcm.subarray(offset, Math.min(offset + 1152, pcm.length)));
    if (encoded.length) parts.push(encoded);
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(tail);
  return new Blob(parts, {type: 'audio/mpeg'});
}

async function stopIOSRecording() {
  const capture = iosCapture;
  iosCapture = null;
  if (!capture) return;
  record.disabled = true;
  capture.processor.onaudioprocess = null;
  try { capture.source.disconnect(); capture.processor.disconnect(); capture.silence.disconnect(); } catch (_) {}
  releaseMicrophone();
  $('recording-box').classList.remove('is-recording');
  record.classList.remove('is-stop');
  $('record-label').textContent = 'PREPARING AUDIO…';
  $('record-symbol').textContent = '●';
  $('hint').textContent = 'ENCODING MESSAGE';
  $('channel-state').textContent = 'PREPARING';
  message('Preparing your recording…');
  try {
    await capture.context.close();
    finishRecording(encodePcmToMp3(capture.chunks, capture.sampleRate), true);
  } catch (error) {
    message(error.message || 'Could not prepare the recording. Please try again.', true);
  } finally {
    $('record-label').textContent = 'RECORD AGAIN';
    $('hint').textContent = 'MICROPHONE OFF';
    $('channel-state').textContent = 'STANDBY';
    record.disabled = false;
  }
}

record.addEventListener('click', async () => {
  if (busy) return;
  if (recorder?.state === 'recording' || iosCapture) { stopRecording(); return; }
  if (!navigator.mediaDevices?.getUserMedia || (!window.MediaRecorder && !isIOS)) {
    message('Recording needs a supported browser and HTTPS (or localhost).', true);
    return;
  }
  record.disabled = true;
  let pendingIOSContext, pendingIOSResume;
  try {
    message('Allow microphone access to record your message.');
    const IOSAudioContext = window.AudioContext || window.webkitAudioContext;
    if (isIOS && IOSAudioContext?.prototype?.createScriptProcessor) {
      pendingIOSContext = new IOSAudioContext();
      pendingIOSResume = pendingIOSContext.resume();
    }
    stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}, video: false});
    if (isIOS && (window.AudioContext || window.webkitAudioContext)?.prototype?.createScriptProcessor) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      const context = pendingIOSContext || new AudioContextClass();
      if (pendingIOSResume) await pendingIOSResume;
      if (context.state !== 'running') await context.resume();
      pendingIOSContext = null;
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      const silence = context.createGain();
      silence.gain.value = 0;
      const chunks = [];
      processor.onaudioprocess = event => chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)));
      source.connect(processor);
      processor.connect(silence);
      silence.connect(context.destination);
      iosCapture = {context, source, processor, silence, chunks, sampleRate: context.sampleRate};
      recorder = null;
    } else {
      if (!window.MediaRecorder) throw new Error('This iPhone browser cannot record audio. Open the page in Safari and allow microphone access.');
      const mimeType = preferredRecordingTypes();
      recorder = new MediaRecorder(stream, mimeType ? {mimeType} : {});
      const chunks = [];
      recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
      recorder.addEventListener('error', () => {
        releaseMicrophone();
        $('recording-box').classList.remove('is-recording');
        record.classList.remove('is-stop');
        $('record-label').textContent = 'RECORD AGAIN';
        $('record-symbol').textContent = '●';
        $('hint').textContent = 'MICROPHONE OFF';
        $('channel-state').textContent = 'STANDBY';
        message('Recording failed. Please try again.', true);
      });
      recorder.addEventListener('stop', () => finishRecording(new Blob(chunks, {type: recorder.mimeType || chunks[0]?.type || 'audio/mp4'})), {once: true});
    }
    $('audio').pause();
    $('preview').hidden = true;
    $('success').hidden = true;
    recorder.start();
    started = performance.now();
    $('elapsed').textContent = '0:00';
    $('recording-box').classList.add('is-recording');
    record.classList.add('is-stop');
    $('record-symbol').textContent = '■';
    $('record-label').textContent = 'STOP RECORDING';
    $('hint').textContent = 'RECORDING YOUR MESSAGE';
    $('channel-state').textContent = 'REC ●';
    message(isIOS ? 'Keep this page open and your screen awake. Tap Stop when you’re finished.' : 'Say hello! Tap Stop when you’re finished.');
    timer = setInterval(() => {
      const seconds = Math.min(15, Math.floor((performance.now() - started) / 1000));
      $('elapsed').textContent = '0:' + String(seconds).padStart(2, '0');
      if (performance.now() - started >= 15000) stopRecording();
    }, 100);
  } catch (error) {
    if (pendingIOSContext) pendingIOSContext.close().catch(() => {});
    releaseMicrophone();
    const denied = error.name === 'NotAllowedError';
    message(denied ? 'Microphone access was blocked. Allow it in your browser’s site settings, then try again.' : 'Couldn’t start your microphone. Check it is connected and try again.', true);
  } finally { record.disabled = false; }
});

async function asMp3(recording, alreadyMp3 = false) {
  if (window.DOORBELL_CONFIG?.mp3 && !alreadyMp3) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const OfflineAudioContextClass = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AudioContextClass || !OfflineAudioContextClass || !window.lamejs) {
      throw new Error('This browser cannot prepare the audio. Please try Safari or Chrome updated to the latest version.');
    }
    const context = new AudioContextClass();
    let decoded;
    try { decoded = await context.decodeAudioData(await recording.arrayBuffer()); }
    catch (_) { throw new Error('iPhone Safari could not read that recording. Please try recording again, then tap Send.'); }
    finally { await context.close(); }
    const frames = Math.max(1, Math.min(360000, Math.ceil(decoded.duration * 24000)));
    let offline;
    try { offline = new OfflineAudioContextClass(1, frames, 24000); }
    catch (_) { throw new Error('This browser could not convert the recording. Please update Safari and try again.'); }
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const mono = (await offline.startRendering()).getChannelData(0);
    const pcm = Int16Array.from(mono, value => Math.max(-1, Math.min(1, value)) * 32767);
    const encoder = new lamejs.Mp3Encoder(1, 24000, 48);
    recording = new Blob([encoder.encodeBuffer(pcm), encoder.flush()], {type:'audio/mpeg'});
  }
  return recording;
}

send.addEventListener('click', async () => {
  if (!blob || busy || !endpoint || storageEndpoint !== 'https://aisenseapi.com/services/v1/storage') return;
  if (Date.now() < cooldownUntil) {
    message(`Please wait ${Math.ceil((cooldownUntil - Date.now()) / 1000)} seconds before sending another message.`, true);
    return;
  }
  if (blob.size > 2_200_000) { message('This recording is too large. Please record a shorter message.', true); return; }
  busy = true;
  record.disabled = send.disabled = true;
  $('audio').pause();
  send.textContent = 'SENDING…';
  $('channel-state').textContent = 'SENDING';
  message('Preparing your recording…');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90000);
  try {
    const mp3 = await asMp3(blob, mp3Prepared);
    if (mp3.size > 96000) throw new Error('This recording is too large. Please record a shorter message.');

    message('Uploading your recording…');
    const uploadForm = new FormData();
    uploadForm.append('file', mp3, 'doorbell.mp3');
    const storageResponse = await fetch(storageEndpoint, {
      method: 'POST', body: uploadForm, signal: controller.signal
    });
    const stored = await storageResponse.json();
    if (!storageResponse.ok || !stored.storage_url) {
      throw new Error(stored.error || stored.message || 'Temporary audio upload failed. Please try again.');
    }

    let storedUrl;
    try { storedUrl = new URL(stored.storage_url); }
    catch (_) { throw new Error('Temporary audio service returned an invalid link.'); }
    if (storedUrl.protocol !== 'https:' || storedUrl.hostname !== 'aisenseapi.com' || storedUrl.port || storedUrl.username || storedUrl.password || !/^\/services\/v1\/storage\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storedUrl.pathname) || storedUrl.search || storedUrl.hash) {
      throw new Error('Temporary audio service returned an invalid link.');
    }

    message('Contacting the speaker…');
    const response = await fetch(endpoint, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({audioUrl: storedUrl.href}), signal: controller.signal
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 429) cooldownUntil = Date.now() + 30000;
      throw new Error(result.message || 'Could not send your message.');
    }
    cooldownUntil = Date.now() + 30000;
    $('preview').hidden = true;
    $('success').hidden = false;
    $('channel-state').textContent = 'SENT';
    message('You can record again if you need to.');
    blob = null;
  } catch (error) {
    $('channel-state').textContent = 'RETRY';
    message(error.name === 'AbortError' ? 'Delivery timed out. It may still play; please wait before trying again.' : error instanceof SyntaxError ? 'The recording service is unavailable. Please try again later.' : error.message || 'Could not connect. Please check your connection.', true);
  } finally {
    clearTimeout(timeout);
    busy = false;
    record.disabled = false;
    send.disabled = !endpoint || storageEndpoint !== 'https://aisenseapi.com/services/v1/storage';
    send.replaceChildren(document.createTextNode('SEND TO THE SPEAKER →'));
  }
});
window.addEventListener('pagehide', () => {
  if (iosCapture) {
    const capture = iosCapture;
    iosCapture = null;
    capture.processor.onaudioprocess = null;
    try { capture.source.disconnect(); capture.processor.disconnect(); capture.silence.disconnect(); capture.context.close(); } catch (_) {}
  } else stopRecording();
  releaseMicrophone();
  if (objectURL) URL.revokeObjectURL(objectURL);
});
