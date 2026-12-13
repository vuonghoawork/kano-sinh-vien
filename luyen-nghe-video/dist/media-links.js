const youtubeHosts = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
  'youtube-nocookie.com', 'www.youtube-nocookie.com', 'youtu.be', 'www.youtu.be',
]);

export function parseVideoLink(input) {
  const value = input.trim();
  const url = new URL(/^[\w+.-]+:\/\//.test(value) ? value : `https://${value}`);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Hãy nhập link video HTTP hoặc HTTPS hợp lệ.');
  }
  if (!youtubeHosts.has(url.hostname)) return { url };

  const [, route, id] = url.pathname.split('/');
  const youtubeId = url.hostname.endsWith('youtu.be') ? route
    : route === 'watch' ? url.searchParams.get('v')
    : ['shorts', 'embed', 'live'].includes(route) ? id : null;
  if (!/^[\w-]{11}$/.test(youtubeId ?? '')) throw new Error('Hãy dán link tới một video YouTube cụ thể.');
  return { youtubeId };
}

export async function readRemoteVideo(url, maxBytes, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Link video không còn truy cập được.');
  const type = response.headers.get('content-type')?.split(';', 1)[0];
  if (type?.startsWith('text/') || type === 'application/json') {
    await response.body?.cancel();
    throw new Error('Link này trỏ tới một trang web. Hãy dùng link trực tiếp tới tệp MP4 hoặc WebM.');
  }
  const sizeMessage = 'Video vượt quá 300 MB. Hãy chọn video nhỏ hơn.';
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new Error(sizeMessage);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Link không trả về dữ liệu video.');
  const parts = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new Error(sizeMessage);
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(parts, { type });
}

const cueTime = /^(\d{2,}:)?([0-5]\d):([0-5]\d)[.,](\d{3})$/;

function cueSeconds(value) {
  const match = cueTime.exec(value);
  if (!match) return NaN;
  const [, hours, minutes, seconds, millis] = match;
  return Number(hours?.slice(0, -1) ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(millis) / 1000;
}

export function parseSubtitles(content) {
  const segments = [];
  const decoder = document.createElement('textarea');
  const blocks = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n[\t ]*\n+/);
  for (const block of blocks) {
    const lines = block.split('\n');
    if (/^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue;
    const timing = lines.findIndex((line) => line.includes('-->'));
    if (timing < 0 || timing > 1) continue;
    const match = /^\s*(\S+)\s*-->\s*(\S+)/.exec(lines[timing]);
    if (!match) continue;
    const [, from, to] = match;
    const start = cueSeconds(from);
    const end = cueSeconds(to);
    if (!Number.isFinite(start) || !(end > start)) continue;
    const text = lines.slice(timing + 1).join(' ').replace(/<[^>]*>/g, '').replace(/</g, '&lt;');
    decoder.innerHTML = text;
    const caption = decoder.value.replace(/\s+/g, ' ').trim();
    if (caption) segments.push({ start, end, text: caption });
  }
  return segments.sort((first, second) => first.start - second.start);
}

export function subtitleLanguage(segments) {
  const text = segments.map(({ text }) => text).join(' ').normalize('NFC');
  if (/[ăđơưạ-ỹ]/iu.test(text)) return 'vi';
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const vietnamese = words.filter((word) => /^(tôi|bạn|trong|không|học|chúng|chào|toi|ban|khong|hoc|chung|chao|va|nhung)$/.test(word)).length;
  const english = words.filter((word) => /^(the|is|are|you|and|your|we|that|to|with|my|of)$/.test(word)).length;
  return vietnamese > english && vietnamese > 1 ? 'vi' : 'en';
}

export function parsePastedTranscript(content, duration = 0) {
  const captions = parseSubtitles(content);
  if (captions.length) return captions;

  const cues = new Map();
  let start;
  for (const rawLine of content.trim().split(/\r?\n/)) {
    const line = rawLine.trim();
    const timestamp = /^(?:\[(\d+:\d{2}(?::\d{2})?)\]|(\d+:\d{2}(?::\d{2})?))(?=\s|$)\s*/.exec(line);
    if (timestamp) {
      const parts = (timestamp[1] || timestamp[2]).split(':').map(Number);
      if (parts.slice(1).some((part) => part >= 60)) { start = undefined; continue; }
      start = parts.reduce((total, part) => total * 60 + part, 0);
      if (!Number.isSafeInteger(start)) { start = undefined; continue; }
      if (!cues.has(start)) cues.set(start, []);
    }
    const text = (timestamp ? line.slice(timestamp[0].length) : line).trim();
    if (start !== undefined && text) cues.get(start).push(text);
  }
  const sorted = [...cues].filter(([, lines]) => lines.length).sort(([a], [b]) => a - b);
  return sorted.map(([startTime, lines], index) => ({
    start: startTime,
    end: sorted[index + 1]?.[0] ?? (duration > startTime ? Math.min(duration, startTime + 5) : startTime + 5),
    text: lines.join(' '),
  }));
}

let playerApi;

export function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  playerApi ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timeout);
      script.remove();
      delete window.onYouTubeIframeAPIReady;
      playerApi = undefined;
      reject(new Error('YouTube IFrame API is unavailable.'));
    };
    const timeout = setTimeout(fail, 12000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      delete window.onYouTubeIframeAPIReady;
      resolve(window.YT);
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = fail;
    document.head.append(script);
  });
  return playerApi;
}
