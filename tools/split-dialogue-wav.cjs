'use strict';

const fs = require('node:fs');
const path = require('node:path');

const usage = 'Usage: node split-dialogue-wav.cjs input.wav output-directory line-name [...] [--min-gap-ms=900]';
const quietRms = 130;
const quietPeak = 450;
const windowMs = 10;
const leadingMs = 65;
const trailingMs = 85;

function readPcm(wav) {
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' ||
      wav.toString('ascii', 8, 12) !== 'WAVE' || wav.readUInt32LE(4) + 8 !== wav.length) {
    throw new Error('Expected a complete RIFF/WAVE file.');
  }
  let format;
  let samples;
  for (let offset = 12; offset + 8 <= wav.length;) {
    const name = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > wav.length) throw new Error('A WAV chunk is incomplete.');
    if (name === 'fmt ') format = wav.subarray(start, start + size);
    if (name === 'data') samples = wav.subarray(start, start + size);
    offset = start + size + (size % 2);
  }
  if (!format || format.length < 16 || format.readUInt16LE(0) !== 1 ||
      format.readUInt16LE(2) !== 1 || format.readUInt16LE(12) !== 2 ||
      format.readUInt16LE(14) !== 16 || !samples || !samples.length || samples.length % 2) {
    throw new Error('Expected mono, 16-bit PCM audio.');
  }
  const sampleRate = format.readUInt32LE(4);
  if (sampleRate < 8000 || sampleRate > 96000) throw new Error('Unsupported sample rate.');
  return { samples, sampleRate };
}

function measureGaps({ samples, sampleRate }) {
  const length = samples.length / 2;
  const window = Math.round(sampleRate * windowMs / 1000);
  let quietStart = null;
  const gaps = [];
  for (let start = 0; start < length; start += window) {
    const end = Math.min(start + window, length);
    let squares = 0;
    let peak = 0;
    for (let index = start; index < end; index++) {
      const sample = samples.readInt16LE(index * 2);
      peak = Math.max(peak, Math.abs(sample));
      squares += sample * sample;
    }
    const quiet = peak <= quietPeak && Math.sqrt(squares / (end - start)) <= quietRms;
    if (quiet) {
      quietStart ??= start;
    } else if (quietStart !== null) {
      gaps.push({ start: quietStart, end: start });
      quietStart = null;
    }
  }
  if (quietStart !== null) gaps.push({ start: quietStart, end: length });
  if (gaps[0]?.start === 0 && gaps[0].end === length) throw new Error('The file contains no audible speech.');
  return gaps;
}

function makeWav(samples, sampleRate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(samples.length + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

function splitWav(wav, expectedLines, minGapMs) {
  const pcm = readPcm(wav);
  const { samples, sampleRate } = pcm;
  const sampleCount = samples.length / 2;
  const gaps = measureGaps(pcm);
  const ms = count => count * 1000 / sampleRate;
  const sampleFrames = milliseconds => Math.round(milliseconds * sampleRate / 1000);
  const innerGaps = gaps.filter(gap => gap.start !== 0 && gap.end !== sampleCount);
  const cuts = innerGaps.filter(gap => ms(gap.end - gap.start) >= minGapMs);
  if (cuts.length !== expectedLines - 1) {
    const details = innerGaps.filter(gap => ms(gap.end - gap.start) >= 120).map(gap =>
      `${(gap.start / sampleRate).toFixed(2)}s: ${Math.round(ms(gap.end - gap.start))} ms`);
    throw new Error(`Found ${cuts.length} gaps ≥${minGapMs} ms; expected ${expectedLines - 1}.\n` +
      `Detected internal pauses ≥120 ms: ${details.join(', ') || 'none'}. No files were written.`);
  }

  const leadingQuiet = gaps[0]?.start === 0 ? gaps[0].end : 0;
  const lastGap = gaps.at(-1);
  const spokenEnd = lastGap?.end === sampleCount ? lastGap.start : sampleCount;
  const starts = [leadingQuiet, ...cuts.map(gap => gap.end)];
  const ends = [...cuts.map(gap => gap.start), spokenEnd];
  return starts.map((start, index) => {
    if (ms(ends[index] - start) < 500) throw new Error(`Segment ${index + 1} has less than 500 ms of speech.`);
    const paddedStart = Math.max(0, start - sampleFrames(leadingMs));
    const paddedEnd = Math.min(sampleCount, ends[index] + sampleFrames(trailingMs));
    return {
      wav: makeWav(samples.subarray(paddedStart * 2, paddedEnd * 2), sampleRate),
      start: paddedStart / sampleRate,
      end: paddedEnd / sampleRate
    };
  });
}

function main(args) {
  const options = args.filter(arg => arg.startsWith('--'));
  const [input, outputDirectory, ...names] = args.filter(arg => !arg.startsWith('--'));
  const minGapMs = options.length ? Number(options[0].slice('--min-gap-ms='.length)) : 900;
  if (options.length > 1 || (options.length === 1 && !options[0].startsWith('--min-gap-ms=')) ||
      !input || !outputDirectory || !names.length || !Number.isInteger(minGapMs) ||
      minGapMs < 300 || minGapMs > 3000 || names.some(name => !/^[A-Za-z0-9_-]+$/.test(name)) ||
      new Set(names.map(name => name.toLowerCase())).size !== names.length) {
    throw new Error(usage);
  }
  const clips = splitWav(fs.readFileSync(input), names.length, minGapMs);
  const outputs = names.map(name => path.join(outputDirectory, name + '.wav'));
  if (outputs.some(output => fs.existsSync(output))) throw new Error('An output file already exists. No files were overwritten.');
  fs.mkdirSync(outputDirectory, { recursive: true });
  outputs.forEach((output, index) => {
    const { wav, start, end } = clips[index];
    fs.writeFileSync(output, wav, { flag: 'wx' });
    console.log(`${output}: ${start.toFixed(2)}–${end.toFixed(2)} s`);
  });
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { makeWav, measureGaps, readPcm, splitWav };
