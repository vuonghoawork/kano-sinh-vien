import { env, pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

let translator;
let loadedLanguage;
let engine;
const models = { en: 'Xenova/opus-mt-en-vi', vi: 'Xenova/opus-mt-vi-en' };
const options = { device: 'wasm', dtype: 'q8' };

function envit5Progress() {
  const downloads = new Map();
  return ({ file, loaded, total }) => {
    if (!file?.endsWith('.onnx') || !total || !Number.isFinite(loaded)) return;
    downloads.set(file, loaded);
    const bytes = [...downloads.values()].reduce((sum, size) => sum + size, 0);
    postMessage({ type: 'loading', percent: Math.min(100, Math.floor(100 * bytes / 316619372)) });
  };
}

async function prepareTranslator(language) {
  if (translator && loadedLanguage === language) return;
  await translator?.dispose();
  translator = undefined;
  engine = 'opus';
  if (language === 'en') {
    try {
      translator = await pipeline('translation', 'huuquyet/envit5-translation', { ...options, progress_callback: envit5Progress() });
      engine = 'envit5';
    } catch (error) {
      console.warn('EnViT5 is unavailable:', error.message);
      postMessage({ type: 'fallback' });
    }
  }
  translator ??= await pipeline('translation', models[language], options);
  loadedLanguage = language;
}

self.onmessage = async ({ data: { sentences, language } }) => {
  try {
    await prepareTranslator(language);
    const fallback = language === 'en' && engine === 'opus';
    postMessage({ type: 'translating', fallback });
    for (const sentence of sentences) {
      const input = engine === 'envit5' ? `en: ${sentence}` : sentence;
      const [result] = await translator(input, { max_new_tokens: 256, truncation: true });
      const text = result?.translation_text?.trim();
      const translation = engine === 'envit5' ? text?.replace(/^vi\s*:\s*/i, '') : text;
      if (!translation) throw new Error('The translation is empty.');
      postMessage({ type: 'sentence', sentence, translation });
    }
    postMessage({ type: 'done', fallback });
  } catch (error) {
    console.error(error);
    postMessage({ type: 'error' });
  }
};
