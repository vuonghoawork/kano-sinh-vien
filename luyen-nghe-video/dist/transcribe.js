import { env, pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

let recognizer;
let phase;
const downloads = new Map();

function reportDownload(event) {
  if (event.total > 0) {
    downloads.set(event.file, [event.loaded ?? 0, event.total]);
    const [loaded, total] = [...downloads.values()].reduce(([a, b], [current, size]) => [a + current, b + size], [0, 0]);
    postMessage({ type: 'download', percent: Math.floor(100 * loaded / total) });
  }
}

self.onmessage = async ({ data: samples }) => {
  try {
    phase = 'model';
    recognizer ??= await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en', {
      device: 'wasm', dtype: 'q8', progress_callback: reportDownload,
    });
    phase = 'recognition';
    postMessage({ type: 'recognizing' });
    const result = await recognizer(samples, { return_timestamps: true, chunk_length_s: 25, stride_length_s: 4 });
    postMessage({ type: 'done', result });
  } catch (error) {
    console.error(error);
    postMessage({ type: 'error', phase });
  }
};
