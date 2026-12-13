import { loadYouTubeApi, parsePastedTranscript, parseSubtitles, parseVideoLink, readRemoteVideo, subtitleLanguage } from './media-links.js?v=4';

const byId = (id) => document.getElementById(id);
const fileInput = byId('upload');
const video = byId('video');
const dropZone = byId('drop-zone');
const segmentList = byId('segments');
const speed = byId('speed');
const speechLanguage = byId('speech-language');
const repeat = byId('repeat');
const repeatVideo = byId('repeat-video');
const hideText = byId('hide-text');
const toggleTranslation = byId('toggle-translation');
const translationFeedback = byId('translation-feedback');
const translationStatus = byId('translation-status');
const retryTranslation = byId('retry-translation');
const save = byId('save');
const retry = byId('retry');
const progress = byId('progress');
const announcement = byId('announcement');
const linkInput = byId('video-link');
const linkFeedback = byId('link-feedback');
const youtubeHost = byId('youtube-player');
const youtubeLink = byId('youtube-link');
const subtitleTools = byId('subtitle-tools');
const captionFallback = byId('caption-fallback');
const captionLanguage = byId('caption-language');
const captionLanguagePicker = byId('caption-language-picker');
const generateTranscript = byId('generate-transcript');
const subtitleFile = byId('subtitle-file');
const subtitleFeedback = byId('subtitle-feedback');
const pasteTranscript = byId('paste-transcript');
const transcriptText = byId('transcript-text');
const baseFormats = byId('file-formats').textContent;
const sampleRate = 16000;
const maxFileSize = 300 * 1024 * 1024;
const languageNames = { en: 'tiếng Anh', vi: 'tiếng Việt' };
const untranslated = new Map();

let currentFile;
let objectUrl;
let remoteRequest;
let youtube;
let importedSubtitles;
let importedLanguage;
let importedSource;
let subtitleLoad = 0;
let worker;
let workerBusy = false;
let selection = 0;
let segments = [];
let sourceLanguage;
let active = -1;
let loopIndex = -1;
let hiddenText = false;
let translationVisible = false;
let translationBusy = false;
let translationWorker;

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
  if (translationBusy) {
    translationWorker.terminate();
    translationWorker = undefined;
    translationBusy = false;
  }
  untranslated.clear();
  translationVisible = false;
  updateTranslationVisibility();
  setTranslationStatus();
  segments = [];
  segmentList.replaceChildren();
  byId('segment-count').textContent = 'Tiếng Anh / Tiếng Việt';
  byId('segment-count').removeAttribute('title');
  active = -1;
  loopIndex = -1;
  repeat.setAttribute('aria-pressed', 'false');
  repeat.disabled = hideText.disabled = toggleTranslation.disabled = save.disabled = true;
}

function setLinkFeedback(message = '') {
  linkFeedback.textContent = message;
  linkFeedback.hidden = !message;
}

function setVideoLoop(enabled) {
  video.loop = enabled;
  repeatVideo.setAttribute('aria-pressed', enabled);
}

function beginMedia() {
  const request = stopPending();
  remoteRequest?.abort();
  remoteRequest = undefined;
  const previousYoutube = youtube;
  youtube = undefined;
  previousYoutube?.transcriptRequest?.abort();
  clearInterval(previousYoutube?.timer);
  previousYoutube?.controller?.destroy();
  youtubeHost.replaceChildren();
  youtubeHost.hidden = subtitleTools.hidden = youtubeLink.hidden = true;
  importedSubtitles = undefined;
  importedLanguage = undefined;
  importedSource = undefined;
  captionFallback.hidden = captionLanguagePicker.hidden = true;
  captionLanguage.replaceChildren();
  pasteTranscript.open = false;
  transcriptText.value = '';
  subtitleLoad++;
  currentFile = undefined;
  video.pause();
  video.hidden = true;
  if (video.hasAttribute('src')) {
    video.removeAttribute('src');
    video.load();
  }
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
  setLinkFeedback();
  setVideoLoop(false);
  resetTranscript();
  return request;
}

function setMedia(url, title) {
  repeatVideo.disabled = false;
  video.hidden = false;
  video.src = url;
  objectUrl = url.startsWith('blob:') ? url : undefined;
  dropZone.hidden = true;
  byId('filename').textContent = title;
  for (const option of speed.options) option.disabled = false;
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
  const requestedLanguage = speechLanguage.value;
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
    showState('Video không có tiếng', 'Hãy chọn video có lời thoại tiếng Anh hoặc tiếng Việt.');
    return;
  }

  const duration = samples.length / sampleRate;
  showState('Đang chuẩn bị nhận dạng', 'Lần đầu có thể mất một lúc để tải mô hình nhận dạng.', { busy: true });
  try {
    worker ??= new Worker('./transcribe.js?v=2', { type: 'module' });
    worker.onerror = () => handleWorkerFailure('model');
    worker.onmessage = ({ data }) => {
      if (request !== selection) return;
      if (data.type === 'download') {
        progress.max = 100;
        progress.value = data.percent;
        byId('state-detail').textContent = `Đang tải mô hình nhận dạng · ${data.percent}%`;
      }
      if (data.type === 'detecting') showState('Đang nhận biết ngôn ngữ', 'Đang kiểm tra lời thoại tiếng Anh hoặc tiếng Việt.', { busy: true });
      if (data.type === 'recognizing') showState(`Đang chép lời thoại ${languageNames[data.language]}`, 'Thời gian xử lý tùy độ dài video và tốc độ thiết bị.', { busy: true });
      if (data.type === 'unsupported') {
        workerBusy = false;
        showState('Chưa nhận ra tiếng Anh hoặc tiếng Việt', 'Bạn có thể chọn ngôn ngữ lời thoại ở khung video để thử lại.');
      }
      if (data.type === 'error') handleWorkerFailure(data.phase);
      if (data.type === 'done') {
        workerBusy = false;
        const chunks = data.result.chunks ?? [];
        const transcript = chunks.map(({ text, timestamp: [start, end] }, index) => ({
          text: text.trim(), start, end: end ?? chunks[index + 1]?.timestamp[0] ?? duration,
        })).filter(({ text, start, end }) => text && Number.isFinite(start) && end > start);
        const fullText = data.result.text?.trim();
        const fallback = fullText ? [{ text: fullText, start: 0, end: duration }] : [];
        renderTranscript(transcript.length ? transcript : fallback, data.language);
      }
    };
    workerBusy = true;
    worker.postMessage({ samples, language: requestedLanguage }, [samples.buffer]);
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
  const request = beginMedia();
  currentFile = file;
  byId('file-formats').textContent = baseFormats;
  setMedia(URL.createObjectURL(file), file.name);
  transcribe(file, request);
}

async function openVideoLink(event) {
  event.preventDefault();
  const value = linkInput.value.trim();
  let link;
  try {
    link = parseVideoLink(value);
  } catch (error) {
    setLinkFeedback(error instanceof TypeError ? 'Hãy kiểm tra lại link video.' : error.message);
    return;
  }

  const request = beginMedia();
  if (link.youtubeId) {
    openYouTube(link.youtubeId);
    return;
  }

  const { url } = link;
  const filename = url.pathname.split('/').pop();
  setMedia(url.href, filename || url.hostname);
  showState('Đang tải video từ link', 'Trình duyệt đang đọc tệp để chép lời thoại.', { busy: true });
  const controller = new AbortController();
  remoteRequest = controller;
  try {
    const file = await readRemoteVideo(url, maxFileSize, controller.signal);
    if (request !== selection) return;
    currentFile = file;
    transcribe(file, request);
  } catch (error) {
    if (request !== selection) return;
    const detail = error instanceof TypeError ? 'Máy chủ có thể chặn trang đọc tệp. Hãy thử link MP4/WebM khác hoặc chọn tệp video từ thiết bị.' : error.message;
    showState('Không thể chép lời từ link này', detail);
  } finally {
    if (remoteRequest === controller) remoteRequest = undefined;
  }
}

function openYouTube(id) {
  const frame = document.createElement('iframe');
  const url = new URL(`https://www.youtube.com/embed/${id}`);
  url.search = new URLSearchParams({ enablejsapi: '1', origin: location.origin, playsinline: '1' });
  frame.src = url.href;
  frame.title = 'Video YouTube dùng để luyện nghe';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  dropZone.hidden = true;
  youtubeHost.hidden = false;
  youtubeHost.replaceChildren(frame);
  youtubeLink.href = `https://www.youtube.com/watch?v=${id}`;
  setSubtitleFeedback();
  byId('filename').textContent = 'Video YouTube';
  speed.disabled = repeatVideo.disabled = true;
  const session = { id };
  youtube = session;
  requestYouTubeTranscript(session);

  loadYouTubeApi().then(({ Player }) => {
    if (youtube !== session) return;
    session.controller = new Player(frame, { events: {
      onReady({ target }) {
        if (youtube !== session) return;
        session.player = target;
        repeatVideo.disabled = false;
        repeat.disabled = !segments.length;
        updateYouTubeSpeed(target);
        session.timer = setInterval(syncPlayback, 200);
      },
      onStateChange({ target, data }) {
        if (youtube !== session || !session.player) return;
        if (data === 1) updateYouTubeSpeed(target);
        if (data !== 0) return;
        if (loopIndex >= 0) playSegment(loopIndex);
        else if (repeatVideo.getAttribute('aria-pressed') === 'true') playAt(0);
      },
      onPlaybackRateChange({ data }) {
        if (youtube === session && [...speed.options].some((option) => Number(option.value) === data)) speed.value = String(data);
      },
      onError() {
        if (youtube !== session) return;
        clearInterval(session.timer);
        session.player = undefined;
        speed.disabled = repeatVideo.disabled = repeat.disabled = true;
        youtubeLink.hidden = false;
        setLinkFeedback('Không thể phát video này trong ListenLab. Bạn có thể mở video trực tiếp trên YouTube.');
      },
    } });
  }).catch(() => {
    if (youtube !== session) return;
    youtubeLink.hidden = false;
    setLinkFeedback('Chưa kết nối được điều khiển YouTube. Bạn có thể dùng các nút trên trình phát hoặc mở video trực tiếp.');
  });
}

const captionErrors = {
  no_captions: 'Nguồn phụ đề không tìm thấy phụ đề có sẵn cho video này.',
  language_unavailable: 'Nguồn không trả phụ đề tiếng Anh hoặc tiếng Việt như yêu cầu.',
  video_unavailable: 'Nguồn phụ đề không truy cập được video này.',
  not_ready: 'Nguồn phụ đề chưa trả kết quả. Bạn có thể mở lại link để thử sau.',
  quota: 'Dịch vụ đã hết hạn mức hoặc đang giới hạn lượt yêu cầu.',
  provider_auth: 'Dịch vụ từ chối khóa API hoặc quyền truy cập.',
  billing: 'Gói dịch vụ hiện tại không cho phép yêu cầu này hoặc có vấn đề thanh toán.',
  empty: 'AI không tìm thấy lời tiếng Anh hoặc tiếng Việt đủ rõ trong video.',
  timeout: 'Hết thời gian chờ phản hồi từ dịch vụ.',
};

function setSubtitleFeedback(message = '') {
  subtitleFeedback.textContent = message;
  subtitleFeedback.hidden = !message;
}

function updateCaptionLanguages(languages, selected) {
  if (!Array.isArray(languages) || !languages.length) return;
  const placeholder = new Option('Chọn phụ đề', '', true, !selected);
  placeholder.disabled = true;
  captionLanguage.replaceChildren(placeholder, ...languages.map((language) => (
    new Option(languageNames[language], language, false, language === selected)
  )));
  captionLanguagePicker.hidden = languages.length === 1 && Boolean(selected);
}

async function requestYouTubeTranscript(session, { ai = false, language } = {}) {
  session.transcriptRequest?.abort();
  const controller = new AbortController();
  session.transcriptRequest = controller;
  const current = () => youtube === session && session.transcriptRequest === controller;
  const title = ai ? 'Đang chép lời bằng AI' : 'Đang tìm phụ đề có sẵn';
  if (segments.length) setSubtitleFeedback(`${title}…`);
  else showState(title, 'Bạn có thể xem video trong lúc chờ.', { busy: true });
  generateTranscript.disabled = captionLanguage.disabled = true;
  let detail = ai ? 'Gemini chưa trả được lời thoại cho video này.' : 'Không thể kết nối nguồn phụ đề.';
  try {
    const response = await fetch(ai ? './api/youtube-transcript' : './api/youtube-captions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: session.id, language }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(ai ? 65000 : 30000)]),
    });
    const payload = await response.json();
    if (!current()) return;
    if (!ai) updateCaptionLanguages(payload.languages, response.ok ? payload.language : importedSource === 'youtube' ? importedLanguage : undefined);
    if (response.ok && payload.segments?.length) {
      importedSubtitles = payload.segments;
      importedLanguage = payload.language;
      importedSource = ai ? 'ai' : 'youtube';
      subtitleTools.hidden = false;
      captionFallback.hidden = !ai;
      setSubtitleFeedback(ai ? 'Bản chép bằng AI có thể sai chữ hoặc lệch mốc thời gian.' : 'Đã dùng phụ đề có sẵn. Chữ và mốc thời gian lấy từ bản phụ đề nhận được.');
      showImportedSubtitles();
      return;
    }
    detail = payload.error === 'not_configured'
      ? ai ? 'Chưa kết nối Gemini để chép lời bằng AI.' : 'Chưa kết nối Supadata để lấy phụ đề YouTube có sẵn.'
      : captionErrors[payload.error] || detail;
  } catch (error) {
    if (!current()) return;
    if (error.name === 'TimeoutError') detail = captionErrors.timeout;
  } finally {
    if (current()) generateTranscript.disabled = captionLanguage.disabled = false;
  }
  subtitleTools.hidden = captionFallback.hidden = youtubeLink.hidden = false;
  if (!ai && importedSource === 'youtube') captionLanguage.value = importedLanguage;
  setSubtitleFeedback(detail);
  if (!segments.length) showState('Cần thêm lời thoại cho video này', 'Bạn có thể dán bản chép lời có mốc thời gian hoặc thêm tệp SRT/VTT.');
}

function updateYouTubeSpeed(player) {
  const rates = player.getAvailablePlaybackRates();
  for (const option of speed.options) option.disabled = !rates.includes(Number(option.value));
  if (!rates.includes(Number(speed.value))) speed.value = '1';
  if (player.getPlaybackRate() !== Number(speed.value)) player.setPlaybackRate(Number(speed.value));
  speed.disabled = rates.length <= 1;
}

function showImportedSubtitles() {
  stopPending();
  resetTranscript();
  renderTranscript(importedSubtitles, importedLanguage || speechLanguage.value || subtitleLanguage(importedSubtitles));
  const label = importedSource === 'ai' ? 'Chép bằng AI' : importedSource === 'youtube' ? 'Phụ đề YouTube' : 'Phụ đề bạn nhập';
  byId('segment-count').textContent += ` · ${label}`;
}

function useImportedSubtitles(items, message) {
  youtube.transcriptRequest?.abort();
  youtube.transcriptRequest = undefined;
  generateTranscript.disabled = captionLanguage.disabled = false;
  importedSubtitles = items;
  importedLanguage = undefined;
  importedSource = 'manual';
  showImportedSubtitles();
  setSubtitleFeedback(message);
}

function usePastedTranscript(event) {
  event.preventDefault();
  if (!youtube) return;
  const items = parsePastedTranscript(transcriptText.value, youtube.player?.getDuration());
  if (!items.length) {
    setSubtitleFeedback('Chưa thấy mốc thời gian. Hãy sao chép cả mốc giờ từ bản chép lời YouTube.');
    return;
  }
  subtitleLoad++;
  useImportedSubtitles(items, 'Đã dùng lời thoại vừa dán.');
  pasteTranscript.open = false;
}

async function loadSubtitleFile() {
  const file = subtitleFile.files[0];
  subtitleFile.value = '';
  if (!file || !youtube) return;
  const request = ++subtitleLoad;
  try {
    const items = parseSubtitles(await file.text());
    if (request !== subtitleLoad) return;
    if (!items.length) throw new Error('The file has no timed subtitles.');
    useImportedSubtitles(items, `Đã dùng tệp ${file.name}.`);
  } catch {
    if (request === subtitleLoad) setSubtitleFeedback('Không đọc được phụ đề. Hãy chọn tệp SRT hoặc VTT có mốc thời gian.');
  }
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

function englishTranslationGroups(items) {
  const groups = new Map();
  let first;
  let text = '';
  const finish = (last) => {
    if (first !== undefined) groups.set(first, { last, text });
    first = undefined;
    text = '';
  };

  for (const [index, cue] of items.entries()) {
    if (cue.translation) {
      finish(index - 1);
      continue;
    }
    const line = cue.text.replace(/\s+/g, ' ').trim();
    const previous = items[index - 1];
    const sentenceEnd = /[.!?…]["'”’)]*$/.test(text) && !/\b(?:Mr|Mrs|Ms|Dr|Prof|St|e\.g|i\.e)\.$/i.test(text);
    const rollingCaption = first !== undefined && cue.start <= previous.end + .2 && (line.startsWith(`${text} `) || line === text);
    if (rollingCaption) {
      text = line;
      continue;
    }
    if (first !== undefined && (sentenceEnd || /^>>/.test(line) || cue.start - previous.end > 1.5 || text.length + line.length > 360 || index - first >= 5)) {
      finish(index - 1);
    }
    first ??= index;
    const words = line.replace(/^>>\s*/, '');
    text = text ? `${text} ${words}` : words;
  }
  finish(items.length - 1);
  return groups;
}

function renderTranscript(items, language) {
  sourceLanguage = language;
  segments = items;
  if (!segments.length) {
    showState('Chưa tìm thấy lời thoại', 'Hãy thử video có giọng nói rõ hơn hoặc ít nhạc nền hơn.');
    return;
  }
  byId('placeholder').hidden = true;
  segmentList.hidden = false;
  segmentList.scrollTop = 0;
  const target = language === 'vi' ? 'en' : 'vi';
  byId('segment-count').textContent = `${segments.length} đoạn · ${languageNames[language]} → ${languageNames[target]}`;
  repeat.disabled = Boolean(youtube && !youtube.player);
  hideText.disabled = toggleTranslation.disabled = save.disabled = false;
  announcement.textContent = `Đã có ${segments.length} đoạn lời thoại.`;
  const englishGroups = language === 'en' ? englishTranslationGroups(segments) : null;
  const sentenceSegmenter = !englishGroups && importedSource !== 'youtube' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(language, { granularity: 'sentence' }) : null;
  const rows = segments.map((segment, index) => {
    const button = document.createElement('button');
    button.className = 'segment';
    button.type = 'button';
    const time = document.createElement('span');
    time.className = 'timestamp';
    time.textContent = timestamp(segment.start);
    const placeholder = document.createElement('span');
    placeholder.className = 'segment-placeholder';
    placeholder.textContent = `Đoạn ${index + 1}`;
    const lines = document.createElement('span');
    lines.className = 'segment-lines';
    const sentences = sentenceSegmenter ? Array.from(sentenceSegmenter.segment(segment.text), ({ segment }) => segment.trim()).filter(Boolean) : [segment.text];
    for (const sentence of sentences) {
      const pair = document.createElement('span');
      pair.className = 'sentence';
      const original = document.createElement('span');
      original.className = 'original';
      original.lang = language;
      original.textContent = sentence;
      const translation = document.createElement('span');
      translation.className = 'translation';
      translation.lang = target;
      if (segment.translation && sentences.length === 1) {
        translation.textContent = segment.translation;
      } else {
        const group = englishGroups?.get(index);
        const text = englishGroups ? group?.text : sentence;
        if (text) {
          if (!untranslated.has(text)) untranslated.set(text, []);
          untranslated.get(text).push(translation);
          if (group && group.last > index) {
            translation.dataset.range = `${timestamp(segment.start)}–${timestamp(segments[group.last].end)}`;
          }
        }
      }
      pair.append(original, translation);
      lines.append(pair);
    }
    lines.prepend(placeholder);
    button.append(time, lines);
    button.addEventListener('click', () => playSegment(index));
    return button;
  });
  segmentList.replaceChildren(...rows);
  updateTextVisibility();
  syncPlayback();
}

function updateTextVisibility() {
  hideText.setAttribute('aria-pressed', hiddenText);
  segmentList.classList.toggle('original-hidden', hiddenText);
  hideText.firstElementChild.textContent = hiddenText ? 'visibility' : 'visibility_off';
  hideText.lastElementChild.textContent = hiddenText ? 'Hiện chữ' : 'Ẩn chữ';
  for (const line of segmentList.querySelectorAll('.original')) line.hidden = hiddenText;
  for (const label of segmentList.querySelectorAll('.segment-placeholder')) label.hidden = !hiddenText;
}

function updateTranslationVisibility() {
  toggleTranslation.setAttribute('aria-pressed', translationVisible);
  toggleTranslation.lastElementChild.textContent = translationVisible ? 'Ẩn bản dịch' : 'Hiện bản dịch';
  segmentList.classList.toggle('translation-visible', translationVisible);
  translationFeedback.hidden = !translationVisible || !translationStatus.textContent;
}

function setTranslationStatus(message = '', retryable = false) {
  translationStatus.textContent = message;
  translationFeedback.hidden = !translationVisible || !message;
  retryTranslation.hidden = !retryable;
}

function translateSentences() {
  if (translationBusy || !untranslated.size) return;
  const request = selection;
  const targetName = languageNames[sourceLanguage === 'vi' ? 'en' : 'vi'];
  const handleFailure = () => {
    if (request !== selection) return;
    translationWorker?.terminate();
    translationWorker = undefined;
    translationBusy = false;
    setTranslationStatus('Chưa dịch được toàn bộ. Hãy kiểm tra kết nối mạng rồi thử lại.', true);
  };

  try {
    setTranslationStatus(sourceLanguage === 'en' ? 'Đang chuẩn bị mô hình dịch Anh–Việt. Lần đầu tải khoảng 317 MB…' : `Đang chuẩn bị mô hình dịch sang ${targetName}…`);
    translationWorker ??= new Worker('./translate.js?v=3', { type: 'module' });
    translationWorker.onerror = handleFailure;
    translationWorker.onmessage = ({ data }) => {
      if (request !== selection) return;
      if (data.type === 'loading') setTranslationStatus(`Đang tải mô hình dịch Anh–Việt · ${data.percent}%`);
      if (data.type === 'fallback') setTranslationStatus('Không tải được mô hình Anh–Việt. Đang chuẩn bị mô hình dự phòng…');
      if (data.type === 'translating') setTranslationStatus(data.fallback ? 'Đang dịch bằng mô hình dự phòng…' : 'Đang dịch lời thoại…');
      if (data.type === 'sentence') {
        for (const line of untranslated.get(data.sentence) ?? []) line.textContent = data.translation;
        untranslated.delete(data.sentence);
      }
      if (data.type === 'done') {
        translationBusy = false;
        setTranslationStatus(data.fallback ? 'Đã dùng mô hình dịch dự phòng vì mô hình Anh–Việt không tải được.' : '');
        if (translationVisible) announcement.textContent = `Đã dịch lời thoại sang ${targetName}.`;
      }
      if (data.type === 'error') handleFailure();
    };
    translationBusy = true;
    translationWorker.postMessage({ sentences: [...untranslated.keys()], language: sourceLanguage });
  } catch {
    handleFailure();
  }
}

function playSegment(index) {
  if (repeat.getAttribute('aria-pressed') === 'true') loopIndex = index;
  playAt(segments[index].start);
}

function playAt(time) {
  if (youtube) {
    if (youtube.player) {
      youtube.player.seekTo(time, true);
      youtube.player.playVideo();
    } else {
      announcement.textContent = 'Chưa kết nối được điều khiển YouTube để tua tới đoạn này.';
    }
    return;
  }
  video.currentTime = time;
  syncPlayback();
  video.play().catch(() => { announcement.textContent = 'Không phát được video này.'; });
}

function syncPlayback() {
  const player = youtube?.player;
  if (youtube && !player) return;
  let time = player ? player.getCurrentTime() : video.currentTime;
  if (loopIndex !== -1 && (player ? player.getPlayerState() === 1 : !video.paused)) {
    const { start, end } = segments[loopIndex];
    const duration = player ? player.getDuration() : video.duration;
    if (time >= Math.min(end, duration || end) || time < start - .05) {
      time = start;
      if (player) player.seekTo(start, true);
      else video.currentTime = start;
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
byId('link-form').addEventListener('submit', openVideoLink);
byId('pick-subtitles').addEventListener('click', () => subtitleFile.click());
generateTranscript.addEventListener('click', () => { if (youtube) requestYouTubeTranscript(youtube, { ai: true }); });
captionLanguage.addEventListener('change', () => { if (youtube && captionLanguage.value) requestYouTubeTranscript(youtube, { language: captionLanguage.value }); });
byId('transcript-form').addEventListener('submit', usePastedTranscript);
subtitleFile.addEventListener('change', loadSubtitleFile);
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
speechLanguage.addEventListener('change', () => {
  if (importedSubtitles) {
    showImportedSubtitles();
    return;
  }
  if (!currentFile) return;
  const request = stopPending();
  resetTranscript();
  transcribe(currentFile, request);
});
speed.addEventListener('change', () => {
  const rate = Number(speed.value);
  if (youtube?.player) youtube.player.setPlaybackRate(rate);
  else video.playbackRate = rate;
});
video.addEventListener('timeupdate', syncPlayback);
video.addEventListener('ended', () => { if (loopIndex >= 0) playSegment(loopIndex); });
video.addEventListener('error', () => {
  if (video.hidden) return;
  byId('filename').textContent = 'Không phát được video. Hãy thử MP4 hoặc WebM.';
  announcement.textContent = byId('filename').textContent;
  repeatVideo.disabled = true;
});
repeat.addEventListener('click', () => {
  const enable = repeat.getAttribute('aria-pressed') === 'false';
  repeat.setAttribute('aria-pressed', enable);
  if (!enable) { loopIndex = -1; return; }
  setVideoLoop(false);
  playSegment(active >= 0 ? active : 0);
});
repeatVideo.addEventListener('click', () => {
  const enable = repeatVideo.getAttribute('aria-pressed') === 'false';
  if (enable) {
    loopIndex = -1;
    repeat.setAttribute('aria-pressed', 'false');
  }
  setVideoLoop(enable);
});
hideText.addEventListener('click', () => { hiddenText = !hiddenText; updateTextVisibility(); });
toggleTranslation.addEventListener('click', () => {
  translationVisible = !translationVisible;
  updateTranslationVisibility();
  if (translationVisible && retryTranslation.hidden) translateSentences();
});
retryTranslation.addEventListener('click', translateSentences);
save.addEventListener('click', () => {
  const content = segments.map(({ start, text }) => `[${timestamp(start)}] ${text}`).join('\n');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const download = sourceLanguage === 'vi' ? 'loi-thoai-tieng-viet.txt' : 'loi-thoai-tieng-anh.txt';
  const link = Object.assign(document.createElement('a'), { href: url, download });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId('demo').addEventListener('click', async () => {
  const request = beginMedia();
  setMedia('./sample.mp4', 'Video mẫu · Listening practice');
  showState('Đang mở video mẫu', 'Bạn có thể nghe và bấm từng đoạn lời thoại.', { busy: true });
  try {
    const response = await fetch('./sample.json');
    if (!response.ok) throw new Error('Demo unavailable');
    const items = await response.json();
    if (request === selection) renderTranscript(items, 'en');
  } catch {
    if (request === selection) showState('Không tải được video mẫu', 'Bạn vẫn có thể chọn video từ thiết bị.');
  }
});
