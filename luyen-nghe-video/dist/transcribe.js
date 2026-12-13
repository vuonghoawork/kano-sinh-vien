import { env, pipeline, Tensor } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';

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

async function detectLanguage(samples) {
  const { model, processor } = recognizer;
  const { decoder_start_token_id, lang_to_id } = model.generation_config;
  const sampleRate = processor.feature_extractor.config.sampling_rate;
  const firstSound = samples.findIndex((sample) => Math.abs(sample) >= .001);
  const start = Math.max(0, firstSound - sampleRate);
  const { input_features } = await processor(samples.subarray(start, start + 30 * sampleRate));
  // Whisper predicts the language token immediately after the start token.
  const { logits } = await model({
    input_features,
    decoder_input_ids: new Tensor('int64', [BigInt(decoder_start_token_id)], [1, 1]),
  });
  const [token] = Object.entries(lang_to_id).reduce((best, candidate) => (
    logits.data[candidate[1]] > logits.data[best[1]] ? candidate : best
  ));
  return token.slice(2, -2);
}

self.onmessage = async ({ data: { samples, language: requestedLanguage } }) => {
  try {
    phase = 'model';
    recognizer ??= await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', {
      device: 'wasm', dtype: 'q8', progress_callback: reportDownload,
    });
    phase = 'recognition';
    if (!requestedLanguage) postMessage({ type: 'detecting' });
    const language = requestedLanguage || await detectLanguage(samples);
    if (language !== 'vi' && language !== 'en') {
      postMessage({ type: 'unsupported' });
      return;
    }
    postMessage({ type: 'recognizing', language });
    const result = await recognizer(samples, { language, task: 'transcribe', return_timestamps: true, chunk_length_s: 25, stride_length_s: 4 });
    postMessage({ type: 'done', language, result });
  } catch (error) {
    console.error(error);
    postMessage({ type: 'error', phase });
  }
};
