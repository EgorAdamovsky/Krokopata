// Собственный MP4-муксер (ISO BMFF, faststart: moov перед mdat).
// Записывает H.264 (avc1/avcC) и AAC (mp4a/esds) из закодированных WebCodecs чанков.
// Зачем свой: MediaRecorder в Chrome ставит метки кадров по моментам прихода,
// и при подвисании игры звук с картинкой разъезжаются. Здесь метки берутся из
// наших собственных часов, поэтому синхрон держится даже на рывках.

function u8(v) {
  return new Uint8Array([v & 0xff]);
}
function u16(v) {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, v & 0xffff);
  return b;
}
function u32(v) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v >>> 0);
  return b;
}
function str(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) b[i] = s.charCodeAt(i) & 0xff;
  return b;
}
function concat(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
function box(type, ...parts) {
  const body = concat(parts.filter(Boolean));
  const head = new Uint8Array(8);
  const dv = new DataView(head.buffer);
  dv.setUint32(0, body.length + 8);
  for (let i = 0; i < 4; i += 1) head[4 + i] = type.charCodeAt(i);
  return concat([head, body]);
}
function fullbox(type, version, flags, ...parts) {
  return box(type, u32(((version & 0xff) << 24) | (flags & 0xffffff)), ...parts);
}
function descriptor(tag, ...parts) {
  const body = concat(parts);
  // «расширяемый» размер: для наших мелких дескрипторов хватает 1–2 байт
  let n = body.length;
  const size = [];
  size.unshift(n & 0x7f);
  n >>= 7;
  while (n > 0) {
    size.unshift((n & 0x7f) | 0x80);
    n >>= 7;
  }
  return concat([u8(tag), new Uint8Array(size), body]);
}
const MATRIX = concat([u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000)]);

/** Разложить дельты на серии одинаковых значений (stts): [{count, delta}, ...]. */
function runLength(deltas) {
  const out = [];
  for (const d of deltas) {
    const last = out[out.length - 1];
    if (last && last.delta === d) last.count += 1;
    else out.push({ count: 1, delta: d });
  }
  return out;
}

/** Дельты меток в тиках timescale; последний кадр получает запасную длину. */
function buildDeltas(timesUs, timescale, lastDelta) {
  const ticks = timesUs.map((t) => Math.max(0, Math.round((t * timescale) / 1e6)));
  for (let i = 1; i < ticks.length; i += 1) {
    if (ticks[i] <= ticks[i - 1]) ticks[i] = ticks[i - 1] + 1;
  }
  const deltas = [];
  for (let i = 0; i < ticks.length; i += 1) {
    const d = i < ticks.length - 1 ? ticks[i + 1] - ticks[i] : lastDelta;
    deltas.push(Math.max(1, d));
  }
  const total = ticks.length ? ticks[ticks.length - 1] + deltas[deltas.length - 1] : 0;
  return { ticks, deltas, total };
}

function sttsBox(deltas) {
  const runs = runLength(deltas);
  const parts = [u32(runs.length)];
  for (const r of runs) parts.push(u32(r.count), u32(r.delta));
  return fullbox('stts', 0, 0, ...parts);
}
function stszBox(sizes) {
  const parts = [u32(0), u32(sizes.length)];
  for (const s of sizes) parts.push(u32(s));
  return fullbox('stsz', 0, 0, ...parts);
}
/** Один сэмпл = один чанк: просто, надёжно и позволяет точно перемежить видео со звуком. */
function stscBox() {
  return fullbox('stsc', 0, 0, u32(1), u32(1), u32(1), u32(1));
}
function stcoBox(offsets) {
  const parts = [u32(offsets.length)];
  for (const o of offsets) parts.push(u32(o));
  return fullbox('stco', 0, 0, ...parts);
}
function dinfBox() {
  return box('dinf', fullbox('dref', 0, 0, u32(1), fullbox('url ', 0, 1)));
}
function avc1Box(width, height, avcC) {
  return box(
    'avc1',
    new Uint8Array(6),
    u16(1),
    u16(0),
    u16(0),
    new Uint8Array(12),
    u16(width),
    u16(height),
    u32(0x00480000),
    u32(0x00480000),
    u32(0),
    u16(1),
    new Uint8Array(32),
    u16(0x0018),
    u16(0xffff),
    box('avcC', avcC),
  );
}
function esdsBox(asc, channelCount) {
  const dsi = descriptor(0x05, asc);
  const dcd = descriptor(
    0x04,
    u8(0x40), // MPEG-4 Audio (AAC)
    u8(0x15), // streamType = audio (5 << 2) | upstream=0 | reserved=1
    new Uint8Array(3),
    u32(128000),
    u32(128000),
    dsi,
  );
  const slc = descriptor(0x06, u8(0x02));
  const es = descriptor(0x03, u16(2), u8(0), dcd, slc);
  void channelCount;
  return fullbox('esds', 0, 0, es);
}
function mp4aBox(channels, sampleRate, asc) {
  return box(
    'mp4a',
    new Uint8Array(6),
    u16(1),
    new Uint8Array(8),
    u16(channels),
    u16(16),
    u16(0),
    u16(0),
    u32((sampleRate & 0xffff) << 16),
    esdsBox(asc, channels),
  );
}

function trakBox({ trackId, kind, timescale, durationTicks, startTicks = 0, width = 0, height = 0, volume = 0, handlerName, stbl }) {
  // Стартовая задержка (метка первого сэмпла): пустая правка elst ставит дорожку
  // в нужное место таймлайна, иначе плеер начинает её с нуля и звук уезжает
  const delay = Math.max(0, Math.min(durationTicks, Math.round(startTicks)));
  const playTicks = durationTicks - delay;
  const delayMs = Math.round((delay / timescale) * 1000);
  const playMs = Math.round((playTicks / timescale) * 1000);
  const movieDur = delayMs + playMs;
  let edts = null;
  if (delayMs > 0) {
    edts = box(
      'edts',
      fullbox('elst', 0, 0, u32(2), u32(delayMs), u32(0xffffffff), u16(1), u16(0), u32(playMs), u32(0), u16(1), u16(0)),
    );
  }
  const tkhd = fullbox(
    'tkhd',
    0,
    3,
    u32(0),
    u32(0),
    u32(trackId),
    u32(0),
    u32(movieDur),
    u32(0),
    u32(0),
    u16(0),
    u16(0),
    u16(volume),
    u16(0),
    MATRIX,
    u32(width * 65536),
    u32(height * 65536),
  );
  const mdhd = fullbox('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(Math.max(0, playTicks)), u16(0x55c4), u16(0));
  const hdlr = fullbox('hdlr', 0, 0, u32(0), str(kind), new Uint8Array(12), str(handlerName), u8(0));
  const mhd = kind === 'vide' ? fullbox('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0)) : fullbox('smhd', 0, 0, u16(0), u16(0));
  const minf = box('minf', mhd, dinfBox(), stbl);
  return box('trak', tkhd, edts, box('mdia', mdhd, hdlr, minf));
}

/**
 * Собрать MP4 из закодированных кадров.
 * video: { width, height, avcC, samples: [{ data, timestampUs, key }] }
 * audio: { sampleRate, channels, asc, samples: [{ data, timestampUs, durationUs }] } или null
 * Возвращает Uint8Array (готовый файл) либо null, если кадров нет.
 */
export function muxMp4({ video, audio = null, fps = 20 }) {
  if (!video || !video.samples || !video.samples.length || !video.avcC) return null;
  const vTs = 90000;
  const vSamples = video.samples
    .slice()
    .sort((a, b) => a.timestampUs - b.timestampUs);
  const vTimes = vSamples.map((s) => s.timestampUs);
  const vT = buildDeltas(vTimes, vTs, Math.round(vTs / Math.max(1, fps)));

  const aSamples = audio && audio.samples && audio.samples.length && audio.asc ? audio.samples.slice().sort((a, b) => a.timestampUs - b.timestampUs) : null;
  const aTs = aSamples ? audio.sampleRate : 0;
  let aT = null;
  if (aSamples) {
    const aTimes = aSamples.map((s) => s.timestampUs);
    const lastDur = aSamples[aSamples.length - 1].durationUs || 1024e6 / aTs;
    aT = buildDeltas(aTimes, aTs, Math.max(1, Math.round((lastDur * aTs) / 1e6)));
  }

  // Перемешиваем сэмплы обеих дорожек по времени: плееру не придётся прыгать по файлу
  const order = [];
  for (let i = 0; i < vSamples.length; i += 1) order.push({ t: vSamples[i].timestampUs, kind: 0, i });
  if (aSamples) for (let i = 0; i < aSamples.length; i += 1) order.push({ t: aSamples[i].timestampUs, kind: 1, i });
  order.sort((a, b) => a.t - b.t || a.kind - b.kind);

  const vOff = new Array(vSamples.length).fill(0);
  const aOff = aSamples ? new Array(aSamples.length).fill(0) : null;
  let bodySize = 0;
  for (const s of vSamples) bodySize += s.data.length;
  if (aSamples) for (const s of aSamples) bodySize += s.data.length;

  const ftyp = box('ftyp', str('isom'), u32(0x200), str('isom'), str('iso2'), str('avc1'), str('mp41'));

  const vKeys = [];
  for (let i = 0; i < vSamples.length; i += 1) if (vSamples[i].key) vKeys.push(i + 1);
  if (!vKeys.length) vKeys.push(1);

  const buildMoov = (baseOffset) => {
    // Считаем абсолютные смещения сэмплов в mdat
    let pos = baseOffset;
    for (const o of order) {
      if (o.kind === 0) vOff[o.i] = pos;
      else aOff[o.i] = pos;
      pos += (o.kind === 0 ? vSamples[o.i] : aSamples[o.i]).data.length;
    }
    const vStbl = box(
      'stbl',
      fullbox('stsd', 0, 0, u32(1), avc1Box(video.width, video.height, video.avcC)),
      sttsBox(vT.deltas),
      fullbox('stss', 0, 0, u32(vKeys.length), ...vKeys.map(u32)),
      stscBox(),
      stszBox(vSamples.map((s) => s.data.length)),
      stcoBox(vOff),
    );
    const vTrak = trakBox({
      trackId: 1,
      kind: 'vide',
      timescale: vTs,
      durationTicks: vT.total,
      startTicks: vT.ticks[0] || 0,
      width: video.width,
      height: video.height,
      handlerName: 'VideoHandler',
      stbl: vStbl,
    });
    let aTrak = null;
    if (aSamples) {
      const aStbl = box(
        'stbl',
        fullbox('stsd', 0, 0, u32(1), mp4aBox(audio.channels || 1, audio.sampleRate, audio.asc)),
        sttsBox(aT.deltas),
        stscBox(),
        stszBox(aSamples.map((s) => s.data.length)),
        stcoBox(aOff),
      );
      aTrak = trakBox({
        trackId: 2,
        kind: 'soun',
        timescale: aTs,
        durationTicks: aT.total,
        startTicks: aT.ticks[0] || 0,
        volume: 0x0100,
        handlerName: 'SoundHandler',
        stbl: aStbl,
      });
    }
    const movieDur = Math.max(vT.total / vTs, aT ? aT.total / aTs : 0);
    const mvhd = fullbox(
      'mvhd',
      0,
      0,
      u32(0),
      u32(0),
      u32(1000),
      u32(Math.round(movieDur * 1000)),
      u32(0x00010000),
      u16(0x0100),
      u16(0),
      u32(0),
      u32(0),
      MATRIX,
      new Uint8Array(24),
      u32(aTrak ? 3 : 2),
    );
    return box('moov', mvhd, vTrak, aTrak);
  };

  // Первый проход — узнать длину moov (значения смещений на длину не влияют)
  const probeMoov = buildMoov(0);
  const baseOffset = ftyp.length + probeMoov.length + 8;
  const moov = buildMoov(baseOffset);

  const mdatHead = new Uint8Array(8);
  const dv = new DataView(mdatHead.buffer);
  dv.setUint32(0, bodySize + 8);
  for (let i = 0; i < 4; i += 1) mdatHead[4 + i] = 'mdat'.charCodeAt(i);

  const out = new Uint8Array(ftyp.length + moov.length + 8 + bodySize);
  let o = 0;
  out.set(ftyp, o);
  o += ftyp.length;
  out.set(moov, o);
  o += moov.length;
  out.set(mdatHead, o);
  o += 8;
  for (const s of order) {
    const d = s.kind === 0 ? vSamples[s.i].data : aSamples[s.i].data;
    out.set(d, o);
    o += d.length;
  }
  return out;
}
