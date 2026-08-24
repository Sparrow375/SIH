/**
 * PrivacyLens - Named Entity Recognition (NER) Web Worker (Layer 3)
 * Runs client-side BERT token classification via Transformers.js with WebGPU/WASM acceleration
 * to detect contextual PII (Person Names, Organizations, Locations, Private Addresses).
 */

// Worker state
let nerPipeline = null;
let isInitializing = false;
let initError = null;

/**
 * Initializes the Transformers.js NER pipeline
 */
async function initializeNERPipeline() {
  if (nerPipeline) return nerPipeline;
  if (isInitializing) {
    while (isInitializing) {
      await new Promise((r) => setTimeout(r, 50));
    }
    return nerPipeline;
  }

  isInitializing = true;
  try {
    // Dynamic import of Transformers.js from CDN or local bundle
    const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3');

    // Configure Transformers.js settings
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    self.postMessage({ type: 'STATUS', status: 'LOADING_MODEL', model: 'Xenova/bert-base-NER' });

    // Initialize token-classification pipeline with WebGPU if available, fallback to WASM
    nerPipeline = await pipeline('token-classification', 'Xenova/bert-base-NER', {
      device: 'webgpu', // Auto-falls back to wasm if WebGPU not supported
      quantized: true    // 8-bit quantized (~50MB)
    });

    self.postMessage({ type: 'STATUS', status: 'MODEL_READY' });
    isInitializing = false;
    return nerPipeline;
  } catch (err) {
    console.warn('[NER Worker] WebGPU initialization failed, falling back to WASM/Simulated NER:', err);
    try {
      const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3');
      nerPipeline = await pipeline('token-classification', 'Xenova/bert-base-NER', {
        device: 'wasm',
        quantized: true
      });
      self.postMessage({ type: 'STATUS', status: 'MODEL_READY_WASM' });
      isInitializing = false;
      return nerPipeline;
    } catch (fallbackErr) {
      console.warn('[NER Worker] Pipeline init error, using heuristic NER fallback:', fallbackErr);
      initError = fallbackErr.message;
      isInitializing = false;
      return null;
    }
  }
}

/**
 * Heuristic fallback parser for Common Names / Addresses when offline or model downloading
 */
function heuristicNER(text) {
  const entities = [];
  
  // Name patterns (Title + Capitalized words e.g. Dr. John Doe, Mr. Alice Smith)
  const nameRegex = /\b(?:Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b/g;
  let match;
  while ((match = nameRegex.exec(text)) !== null) {
    entities.push({
      entity_group: 'PER',
      word: match[0],
      score: 0.85,
      start: match.index,
      end: match.index + match[0].length
    });
  }

  // Address lines (e.g., 123 Main St, Apartment 4B, New York, NY 10001)
  const addressRegex = /\b\d{1,5}\s+([A-Za-z0-9\s.,#-]+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Sector|Block|Apartment|Apt|Suite|Floor)[\sA-Za-z0-9.,#-]*)\b/gi;
  while ((match = addressRegex.exec(text)) !== null) {
    entities.push({
      entity_group: 'LOC',
      word: match[0],
      score: 0.88,
      start: match.index,
      end: match.index + match[0].length
    });
  }

  return entities;
}

/**
 * Runs NER analysis on text snippets
 */
async function processNER(textChunks) {
  const t0 = performance.now();
  const pipe = await initializeNERPipeline();
  const allEntities = [];

  for (const chunk of textChunks) {
    if (!chunk.text || chunk.text.trim().length < 4) continue;

    try {
      let rawEntities = [];
      if (pipe) {
        rawEntities = await pipe(chunk.text, { ignore_labels: ['O'] });
      } else {
        rawEntities = heuristicNER(chunk.text);
      }

      // Group subword tokens and format entities
      for (const ent of rawEntities) {
        const entityType = ent.entity_group || ent.entity || 'MISC';
        // Only keep high confidence Person (PER) and Location/Address (LOC) entities
        if (['PER', 'LOC', 'B-PER', 'I-PER', 'B-LOC', 'I-LOC'].includes(entityType)) {
          allEntities.push({
            chunkId: chunk.id,
            text: ent.word || ent.text,
            type: entityType.includes('PER') ? 'PERSON_NAME' : 'LOCATION_ADDRESS',
            category: 'PERSONAL',
            severity: entityType.includes('PER') ? 'HIGH' : 'MEDIUM',
            score: Math.round((ent.score || 0.85) * 100) / 100,
            badgeText: entityType.includes('PER') ? 'NAME' : 'ADDRESS',
            badgeColor: entityType.includes('PER') ? '#EC4899' : '#8B5CF6',
            layer: 'LAYER_3_NER'
          });
        }
      }
    } catch (err) {
      console.warn('[NER Worker] Error processing chunk:', err);
    }
  }

  const durationMs = Math.round(performance.now() - t0);
  return { entities: allEntities, durationMs };
}

// Handle Worker Messages
self.onmessage = async (e) => {
  const { id, type, payload } = e.data;

  if (type === 'INIT') {
    await initializeNERPipeline();
    self.postMessage({ id, type: 'INIT_COMPLETE', success: !initError });
  } else if (type === 'ANALYZE_TEXT') {
    const result = await processNER(payload.textChunks || []);
    self.postMessage({ id, type: 'NER_RESULT', result });
  }
};
