import { useState, useEffect, useMemo } from "react";

// Cache normalized peaks, never PCM,
// and reuse a decode when the same result appears in chat and history.

export const WAVE_RES = 1024;     // cached high-res peaks per track

let _waveCtx = null; // lazy singleton; decodeAudioData works while suspended (no gesture needed)
const waveCtx = () => {
  if (_waveCtx === null) {
    const Ctx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    _waveCtx = Ctx ? new Ctx() : false;
  }
  return _waveCtx || null;
};

const peakCache = new Map();    // url -> Float32Array(WAVE_RES), normalized 0..1
const peakInflight = new Map(); // url -> Promise (dedupes concurrent decodes of one url)

export const decodePeaks = (url) => {
  if (peakCache.has(url)) return Promise.resolve(peakCache.get(url));
  if (peakInflight.has(url)) return peakInflight.get(url);
  const ctx = waveCtx();
  if (!ctx) return Promise.reject(new Error("no AudioContext"));
  const job = fetch(url)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
    .then((buf) => ctx.decodeAudioData(buf))
    .then((audioBuffer) => {
      const raw = audioBuffer.getChannelData(0);
      const block = Math.max(1, Math.floor(raw.length / WAVE_RES));
      const peaks = new Float32Array(WAVE_RES);
      let max = 0;
      for (let i = 0; i < WAVE_RES; i += 1) {
        const start = block * i;
        let sum = 0;
        for (let j = 0; j < block; j += 1) sum += Math.abs(raw[start + j] || 0);
        const v = sum / block;
        peaks[i] = v;
        if (v > max) max = v;
      }
      if (max > 0) for (let i = 0; i < WAVE_RES; i += 1) peaks[i] /= max; // normalize: loudest = 1
      peakCache.set(url, peaks);
      peakInflight.delete(url);
      return peaks;
    })
    .catch((e) => { peakInflight.delete(url); throw e; });
  peakInflight.set(url, job);
  return job;
};

// re-bucket cached high-res peaks down to `n` display bars (max within each
// bucket reads punchier than an average at low bar counts — the NLE look).
export const bucketPeaks = (peaks, n) => {
  const out = new Array(n);
  const step = peaks.length / n;
  for (let i = 0; i < n; i += 1) {
    const s = Math.floor(i * step);
    const e = Math.max(s + 1, Math.floor((i + 1) * step));
    let m = 0;
    for (let k = s; k < e && k < peaks.length; k += 1) if (peaks[k] > m) m = peaks[k];
    out[i] = m;
  }
  return out;
};

// React hook: decode (once) + re-bucket to `n` bars. Returns { bars, failed }.
// Cache-hit / no-url derive during render; the effect only setStates inside the
// async decode callbacks.
export const useWaveform = (url, n) => {
  const [, setTick] = useState(0);
  const [failedUrl, setFailedUrl] = useState(null);
  useEffect(() => {
    if (!url || peakCache.has(url)) return undefined;
    let alive = true;
    decodePeaks(url)
      .then(() => { if (alive) setTick((v) => v + 1); })
      .catch(() => { if (alive) setFailedUrl(url); });
    return () => { alive = false; };
  }, [url]);
  const peaks = url && peakCache.has(url) ? peakCache.get(url) : null;
  const bars = useMemo(() => (peaks ? bucketPeaks(peaks, n) : null), [peaks, n]);
  return { bars, failed: !!url && failedUrl === url };
};
