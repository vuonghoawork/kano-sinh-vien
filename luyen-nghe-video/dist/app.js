const byId = (id) => document.getElementById(id);
const fileInput = byId('upload');
const video = byId('video');
const dropZone = byId('drop-zone');
const segmentList = byId('segments');
const speed = byId('speed');
const repeat = byId('repeat');
const hideText = byId('hide-text');
const save = byId('save');
const retry = byId('retry');
const progress = byId('progress');
const announcement = byId('announcement');
const baseFormats = byId('file-formats').textContent;
const sampleRate = 16000;
const maxFileSize = 300 * 1024 * 1024;

let currentFile;
let objectUrl;
let worker;
let workerBusy = false;
let selection = 0;
let segments = [];
let active = -1;
let loopIndex = -1;
let hiddenText = false;

for (let index = 0; index < 84; index++) {
  const bar = document.createElement('i');
  bar.style.setProperty('--height', `${9 + 81 * Math.abs(Math.sin(index * 1.37) * Math.cos(index * .41))}px`);
  dropZone.firstElementChild.append(bar);
}

function showState(title, detail, { busy = false, retryable = false } = {}) {
  byId('placeholder').hidden = false;
  segmentList.hidden = true;
  byId('state-title').textContent = title;
  byId('state-detail').textContent = detail;
  progress.hidden = !busy;
  progress.removeAttribute('value');
  retry.hidden = !retryable;
  announcement.textContent = `${title}. ${detail}`;
}

function resetTranscript() {
  segments = [];
  segmentList.replaceChildren();
  byId('segment-count').textContent = 'Tiếng Anh';
  active = -1;
  loopIndex = -1;
  repeat.setAttribute('aria-pressed', 'false');
  repeat.disabled = hideText.disabled = save.disabled = true;
}

function setMedia(url, title) {
  video.pause();
  video.src = url;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = url.startsWith('blob:') ? url : undefined;
  video.hidden = false;
  dropZone.hidden = true;
  byId('filename').textContent = title;
  speed.disabled = false;
  video.playbackRate = Number(speed.value);
}

function stopPending() {
  if (workerBusy) {
    worker.terminate();
    worker = undefined;
    workerBusy = false;
  }
  return ++selection;
}

async function transcribe(file, request) {
  showState('Đang đọc âm thanh', 'Đang chuẩn bị phần tiếng trong video.', { busy: true });
  let decoded;
  try {
    const audio = new OfflineAudioContext(1, 1, sampleRate);
    decoded = await audio.decodeAudioData(await file.arrayBuffer());
  } catch {
    if (request === selection) showState('Không đọc được âm thanh', 'Kiểm tra video có tiếng hoặc thử bản MP4 với âm thanh AAC.');
    return;
  }
  if (request !== selection) return;

  const samples = new Float32Array(decoded.length);
  let peak = 0;
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const track = decoded.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) samples[i] += track[i] / decoded.numberOfChannels;
  }
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  if (peak < .0001) {
    showState('Video không có tiếng', 'Hãy chọn video có lời thoại tiếng Anh.');
    return;
  }

  const duration = samples.length / sampleRate;
  showState('Đang chuẩn bị nhận dạng', 'Lần đầu có thể mất một lúc để tải mô hình tiếng Anh.', { busy: true });
  try {
    worker ??= new Worker('./transcribe.js', { type: 'module' });
    worker.onerror = () => handleWorkerFailure('model');
    worker.onmessage = ({ data }) => {
      if (request !== selection) return;
      if (data.type === 'download') {
        progress.max = 100;
        progress.value = data.percent;
        byId('state-detail').textContent = `Đang tải mô hình tiếng Anh · ${data.percent}%`;
      }
      if (data.type === 'recognizing') showState('Đang chép lời thoại', 'Thời gian xử lý tùy độ dài video và tốc độ thiết bị.', { busy: true });
      if (data.type === 'error') handleWorkerFailure(data.phase);
      if (data.type === 'done') {
        workerBusy = false;
        const chunks = data.result.chunks ?? [];
        const transcript = chunks.map(({ text, timestamp: [start, end] }, index) => ({
          text: text.trim(), start, end: end ?? chunks[index + 1]?.timestamp[0] ?? duration,
        })).filter(({ text, start, end }) => text && Number.isFinite(start) && end > start);
        const fullText = data.result.text?.trim();
        const fallback = fullText ? [{ text: fullText, start: 0, end: duration }] : [];
        renderTranscript(transcript.length ? transcript : fallback);
      }
    };
    workerBusy = true;
    worker.postMessage(samples, [samples.buffer]);
  } catch {
    handleWorkerFailure('model');
  }
}

function handleWorkerFailure(phase) {
  worker?.terminate();
  worker = undefined;
  workerBusy = false;
  const detail = phase === 'model' ? 'Hãy kiểm tra kết nối mạng rồi thử lại trên trình duyệt.' : 'Hãy thử lại hoặc chọn video ngắn hơn.';
  showState('Chưa thể chép lời thoại', detail, { retryable: true });
}

function chooseFile(file) {
  if (!file) return;
  if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v)$/i.test(file.name)) {
    announceFileProblem('Hãy chọn một tệp video MP4, WebM hoặc MOV.');
    return;
  }
  if (file.size > maxFileSize) {
    announceFileProblem('Video vượt quá 300 MB. Hãy chọn tệp nhỏ hơn.');
    return;
  }
  const request = stopPending();
  currentFile = file;
  byId('file-formats').textContent = baseFormats;
  resetTranscript();
  setMedia(URL.createObjectURL(file), file.name);
  transcribe(file, request);
}

function announceFileProblem(message) {
  if (video.hidden) {
    byId('file-formats').textContent = message;
  } else {
    byId('filename').textContent = message;
  }
  announcement.textContent = message;
}

function timestamp(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const parts = [Math.floor(whole / 60) % 60, whole % 60].map((part) => String(part).padStart(2, '0'));
  if (hours) parts.unshift(String(hours));
  return parts.join(':');
}

function renderTranscript(items) {
  segments = items;
  if (!segments.length) {
    showState('Chưa tìm thấy lời thoại', 'Hãy thử video có giọng nói rõ hơn hoặc ít nhạc nền hơn.');
    return;
  }
  byId('placeholder').hidden = true;
  segmentList.hidden = false;
  segmentList.scrollTop = 0;
  byId('segment-count').textContent = `${segments.length} đoạn · Tiếng Anh`;
  repeat.disabled = hideText.disabled = save.disabled = false;
  announcement.textContent = `Đã có ${segments.length} đoạn lời thoại.`;
  const rows = segments.map((segment, index) => {
    const button = document.createElement('button');
    button.className = 'segment';
    button.type = 'button';
    const time = document.createElement('span');
    time.className = 'timestamp';
    time.textContent = timestamp(segment.start);
    const text = document.createElement('span');
    text.lang = 'en';
    button.append(time, text);
    button.addEventListener('click', () => playSegment(index));
    return button;
  });
  segmentList.replaceChildren(...rows);
  updateTextVisibility();
  syncPlayback();
}

function updateTextVisibility() {
  hideText.setAttribute('aria-pressed', hiddenText);
  hideText.firstElementChild.textContent = hiddenText ? 'visibility' : 'visibility_off';
  hideText.lastElementChild.textContent = hiddenText ? 'Hiện chữ' : 'Ẩn chữ';
  segments.forEach(({ text }, index) => {
    const content = segmentList.children[index].lastElementChild;
    content.lang = hiddenText ? 'vi' : 'en';
    content.textContent = hiddenText ? `Đoạn ${index + 1}` : text;
  });
}

function playSegment(index) {
  if (repeat.getAttribute('aria-pressed') === 'true') loopIndex = index;
  video.currentTime = segments[index].start;
  syncPlayback();
  video.play().catch(() => { announcement.textContent = 'Không phát được video này.'; });
}

function syncPlayback() {
  let time = video.currentTime;
  if (loopIndex !== -1 && !video.paused) {
    const { start, end } = segments[loopIndex];
    if (time >= Math.min(end, video.duration || end) || time < start - .05) {
      video.currentTime = time = start;
    }
  }
  const index = segments.findIndex(({ start, end }) => time >= start && time < end);
  if (active === index) return;
  segmentList.children[active]?.removeAttribute('aria-current');
  active = index;
  const row = segmentList.children[active];
  if (!row) return;
  row.setAttribute('aria-current', 'true');
  const bounds = segmentList.getBoundingClientRect();
  const position = row.getBoundingClientRect();
  if (position.top < bounds.top) segmentList.scrollTop -= bounds.top - position.top;
  if (position.bottom > bounds.bottom) segmentList.scrollTop += position.bottom - bounds.bottom;
}

byId('pick').addEventListener('click', () => fileInput.click());
byId('pick-text').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  chooseFile(fileInput.files[0]);
  fileInput.value = '';
});
for (const event of ['dragenter', 'dragover', 'dragleave', 'drop']) {
  window.addEventListener(event, (drag) => {
    if (!drag.dataTransfer.types.includes('Files')) return;
    drag.preventDefault();
    if (event === 'dragover') drag.dataTransfer.dropEffect = 'copy';
    dropZone.classList.toggle('dragging', event === 'dragenter' || event === 'dragover');
    if (event === 'drop') chooseFile(drag.dataTransfer.files[0]);
  });
}
retry.addEventListener('click', () => transcribe(currentFile, stopPending()));
speed.addEventListener('change', () => { video.playbackRate = Number(speed.value); });
video.addEventListener('timeupdate', syncPlayback);
video.addEventListener('ended', () => { if (loopIndex >= 0) playSegment(loopIndex); });
video.addEventListener('error', () => {
  byId('filename').textContent = 'Không phát được video. Hãy thử MP4 hoặc WebM.';
  announcement.textContent = byId('filename').textContent;
});
repeat.addEventListener('click', () => {
  const enable = repeat.getAttribute('aria-pressed') === 'false';
  repeat.setAttribute('aria-pressed', enable);
  if (!enable) { loopIndex = -1; return; }
  playSegment(active >= 0 ? active : 0);
});
hideText.addEventListener('click', () => { hiddenText = !hiddenText; updateTextVisibility(); });
save.addEventListener('click', () => {
  const content = segments.map(({ start, text }) => `[${timestamp(start)}] ${text}`).join('\n');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'loi-thoai-tieng-anh.txt' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId('demo').addEventListener('click', async () => {
  const request = stopPending();
  currentFile = undefined;
  resetTranscript();
  setMedia('./sample.mp4', 'Video mẫu · Listening practice');
  showState('Đang mở video mẫu', 'Bạn có thể nghe và bấm từng đoạn lời thoại.', { busy: true });
  try {
    const response = await fetch('./sample.json');
    if (!response.ok) throw new Error('Demo unavailable');
    const items = await response.json();
    if (request === selection) renderTranscript(items);
  } catch {
    if (request === selection) showState('Không tải được video mẫu', 'Bạn vẫn có thể chọn video từ thiết bị.');
  }
});
