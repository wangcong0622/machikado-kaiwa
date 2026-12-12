'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { makeWav, measureGaps, readPcm } = require('./split-dialogue-wav.cjs');

const project = path.resolve(__dirname, '..');
const usage = 'Usage: node align-gemini-batch.cjs batch.wav output-directory stem [...] [--asr=transcript.json] [--dry-run]';

function scriptCatalog() {
  const context = vm.createContext({ window: {} });
  for (const file of ['scenes.js', 'new-scenes.js', 'branches.js', 'extra-branches.js', 'personal-scenes.js', 'existing-extensions.js']) {
    vm.runInContext(fs.readFileSync(path.join(project, file), 'utf8'), context);
  }
  const { scenes, extraScenes, personalScenes, branches, extraBranches, personalBranches } = context.window;
  const catalog = new Map();
  for (const scene of [...scenes, ...extraScenes, ...personalScenes]) {
    scene.lines.forEach(([, japanese], index) => catalog.set(`${scene.id}-${index}`, japanese));
  }
  for (const branch of Object.values({ ...branches, ...extraBranches, ...personalBranches })) {
    for (const option of branch.options) {
      catalog.set(path.basename(option.choiceAudio, '.wav'), option.ja);
      catalog.set(path.basename(option.replyAudio, '.wav'), option.reply);
    }
  }
  return catalog;
}

function normalize(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
    .replace(/[^\p{Letter}\p{Number}]/gu, '');
}

function estimateMora(text) {
  let length = 0;
  for (const char of text.normalize('NFKC')) {
    if (/\p{Script=Han}/u.test(char)) length += 2.25;
    else if (/[ぁぃぅぇぉゃゅょァィゥェォャュョ]/.test(char)) length += 0.2;
    else if (/[。？！?!]/.test(char)) length += 2.1;
    else if (/[、，,]/.test(char)) length += 0.8;
    else if (/[\p{Letter}\p{Number}]/u.test(char)) length += 1;
  }
  return length || 1;
}

function transcribe(pcm, folder) {
  const engineRoot = process.env.MACHIKADO_WHISPER_DIR;
  if (!engineRoot) throw new Error('Set MACHIKADO_WHISPER_DIR to a Whisper directory with Release/whisper-cli.exe and base.bin, or supply --asr=transcript.json.');
  const { samples, sampleRate } = pcm;
  if (sampleRate !== 24000) throw new Error('Whisper staging currently expects 24 kHz Gemini audio.');
  const source = path.join(folder, 'input.wav');
  const target = path.join(folder, 'asr');
  const frames = Math.floor(samples.length / 3);
  const resampled = Buffer.alloc(frames * 2);
  for (let frame = 0; frame < frames; frame++) {
    const offset = Math.floor(frame * 1.5) * 2;
    const left = samples.readInt16LE(offset);
    const right = samples.readInt16LE(Math.min(samples.length - 2, offset + 2));
    resampled.writeInt16LE(frame % 2 ? Math.trunc((left + right) / 2) : left, frame * 2);
  }
  fs.writeFileSync(source, makeWav(resampled, 16000));
  const executable = path.join(engineRoot, 'Release', 'whisper-cli.exe');
  const model = path.join(engineRoot, process.env.MACHIKADO_WHISPER_MODEL || 'base.bin');
  const result = spawnSync(executable, [
    '-m', model, '-f', source, '-l', 'ja', '-t', '2', '-bs', '1', '-bo', '1', '-nf', '-ml', '22', '-ojf', '-of', target
  ], { stdio: 'inherit', windowsHide: true });
  if (result.error || result.status !== 0) throw new Error(`Whisper failed: ${result.error?.message ?? result.status}`);
  return JSON.parse(fs.readFileSync(target + '.json', 'utf8'));
}

function timedCharacters(result) {
  const characters = [];
  for (const segment of result.transcription) {
    const parts = segment.tokens?.length ? segment.tokens : [segment];
    for (const { text, offsets } of parts) {
      if (!offsets || /^\[_/.test(text)) continue;
      const letters = [...normalize(text)];
      const start = Math.max(0, offsets.from / 1000);
      const end = Math.max(start, offsets.to / 1000);
      letters.forEach((char, index) => characters.push({
        char, time: start + (end - start) * (index + 0.5) / letters.length
      }));
    }
  }
  return characters;
}

function lineAnchors(lines, characters) {
  const expected = lines.flatMap(line => [...line.normalized]);
  const observed = characters.map(({ char }) => char);
  if (!observed.length) throw new Error('Whisper returned no decoded speech.');
  const costs = Array.from({ length: expected.length + 1 }, () => new Uint16Array(observed.length + 1));
  costs[0].forEach((_, index) => { costs[0][index] = index; });
  for (let row = 1; row < costs.length; row++) {
    costs[row][0] = row;
    for (let col = 1; col <= observed.length; col++) {
      const substitution = expected[row - 1] === observed[col - 1] ? 0 : 1;
      costs[row][col] = Math.min(costs[row - 1][col] + 1, costs[row][col - 1] + 1, costs[row - 1][col - 1] + substitution);
    }
  }
  const similarity = 1 - costs[expected.length][observed.length] / Math.max(expected.length, observed.length);
  if (similarity < 0.68) throw new Error(`Whole-script recognition similarity is ${similarity.toFixed(2)}. Inspect the transcript before cutting.`);
  const matched = Array(expected.length).fill(null);
  for (let row = expected.length, col = observed.length; row > 0 && col > 0;) {
    const equal = expected[row - 1] === observed[col - 1];
    if (costs[row][col] === costs[row - 1][col - 1] + (equal ? 0 : 1)) {
      if (equal) matched[row - 1] = characters[col - 1].time;
      row--;
      col--;
    } else if (costs[row][col] === costs[row - 1][col] + 1) {
      row--;
    } else {
      col--;
    }
  }
  let cursor = 0;
  return lines.map(({ normalized, name }) => {
    const matches = matched.slice(cursor, cursor + normalized.length).filter(time => time !== null);
    cursor += normalized.length;
    const quality = matches.length / normalized.length;
    if (quality < 0.55) throw new Error(`${name} matched only ${Math.round(quality * 100)}% of its transcript. Inspect manually.`);
    return { first: matches[0], last: matches.at(-1), quality };
  });
}

function measureBoundaryCandidates(pcm, anchors) {
  const { samples, sampleRate } = pcm;
  const lastFrame = samples.length / 2;
  const gaps = measureGaps(pcm);
  const firstGap = gaps.find(gap => gap.start === 0);
  const lastGap = gaps.find(gap => gap.end === lastFrame);
  const beginning = (firstGap?.end ?? 0) / sampleRate;
  const ending = (lastGap?.start ?? lastFrame) / sampleRate;
  const inside = gaps
    .filter(gap => gap.start > 0 && gap.end < lastFrame && (gap.end - gap.start) / sampleRate >= 0.19)
    .map(({ start, end }) => ({ start: start / sampleRate, end: end / sampleRate }));
  const candidates = anchors.slice(1).map((right, index) => {
    const left = anchors[index];
    const target = (left.last + right.first) / 2;
    return inside
      .filter(gap => gap.end >= target - 2.1 && gap.start <= target + 2.1)
      .map(gap => {
        const error = Math.max(0, gap.start - target, target - gap.end);
        const width = gap.end - gap.start;
        const penalty = error * 1.40 - Math.min(1.2, width) * 1.05;
        return { ...gap, penalty };
      });
  });
  return { beginning, ending, candidates };
}

function selectCuts(lines, pc, anchors) {
  const { beginning, ending, candidates } = measureBoundaryCandidates(pc, anchors);
  const baseline = lines.reduce((seconds, line) => seconds + line.reference, 0);
  const guesses = lines.map(line => line.reference * (ending - beginning) / baseline);
  const durationPenalty = (duration, line) => {
    const guess = guesses[line];
    const ratio = duration / guess;
    return ratio >= 0.46 && ratio <= 1.78 ? Math.abs(Math.log(ratio)) * 1.7 : Infinity;
  };
  let paths = [{ last: beginning, cuts: [], penalty: 0 }];
  for (const [i, options] of candidates.entries()) {
    const nextPaths = [];
    for (const gap of options) {
      const ranked = paths.map(route => ({
        last: gap.end,
        cuts: [...route.cuts, gap],
        penalty: route.penalty + gap.penalty + durationPenalty(gap.start - route.last, i)
      })).filter(route => Number.isFinite(route.penalty)).sort((a, b) => a.penalty - b.penalty);
      nextPaths.push(...ranked.slice(0, 3));
    }
    if (!nextPaths.length) throw new Error(`No safe waveform gap between ${lines[i].name} and ${lines[i + 1].name}.`);
    paths = nextPaths;
  }
  const ranked = paths.map(route => ({
    ...route, penalty: route.penalty + durationPenalty(ending - route.last, lines.length - 1)
  })).filter(route => Number.isFinite(route.penalty)).sort((a, b) => a.penalty - b.penalty);
  const best = ranked[0];
  if (!best) throw new Error('The final take length is inconsistent with the script.');
  const rival = ranked.find(route => route.cuts.some((gap, index) => Math.abs(gap.start - best.cuts[index].start) > 0.42));
  if (rival && rival.penalty - best.penalty < 0.25) {
    throw new Error(`Ambiguous take boundaries: ${best.cuts.map(x => x.start.toFixed(2)).join(', ')} or ${rival.cuts.map(x => x.start.toFixed(2)).join(', ')} seconds.`);
  }
  return lines.map((line, index) => ({
    ...line,
    start: index ? best.cuts[index - 1].end : beginning,
    end: index < best.cuts.length ? best.cuts[index].start : ending
  }));
}

function main(args) {
  const options = args.filter(arg => arg.startsWith('--'));
  const [input, output, ...names] = args.filter(arg => !arg.startsWith('--'));
  const asrInput = options.find(arg => arg.startsWith('--asr='))?.slice('--asr='.length);
  const dryRun = options.includes('--dry-run');
  if (!input || !output || !names.length || new Set(names).size !== names.length ||
      options.some(arg => arg !== '--dry-run' && !arg.startsWith('--asr='))) throw new Error(usage);
  const catalog = scriptCatalog();
  const lines = names.map(name => {
    const japanese = catalog.get(name);
    if (!japanese) throw new Error(`Unknown line: ${name}`);
    return { name, normalized: normalize(japanese), reference: estimateMora(japanese) };
  });
  const source = readPcm(fs.readFileSync(input));
  const temp = asrInput ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'machikado-align-'));
  try {
    const asr = asrInput ? JSON.parse(fs.readFileSync(asrInput, 'utf8')) : transcribe(source, temp);
    const anchors = lineAnchors(lines, timedCharacters(asr));
    const cuts = selectCuts(lines, source, anchors);
    const { samples, sampleRate } = source;
    const files = cuts.map(cut => path.join(output, cut.name + '.wav'));
    if (!dryRun && files.some(file => fs.existsSync(file))) throw new Error('An output already exists; no files were overwritten.');
    if (!dryRun) fs.mkdirSync(output, { recursive: true });
    cuts.forEach(({ name, start, end }, index) => {
      const begin = Math.max(0, Math.round((start - 0.075) * sampleRate));
      const finish = Math.min(samples.length / 2, Math.round((end + 0.085) * sampleRate));
      if (!dryRun) fs.writeFileSync(files[index], makeWav(samples.subarray(begin * 2, finish * 2), sampleRate), { flag: 'wx' });
      console.log(`${name}: ${start.toFixed(2)}–${end.toFixed(2)}s, ASR coverage ${Math.round(anchors[index].quality * 100)}%`);
    });
  } catch (error) {
    if (temp) console.error(`Whisper artifacts for manual review: ${temp}`);
    throw error;
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
