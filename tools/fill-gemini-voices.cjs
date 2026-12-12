'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { setTimeout: wait } = require('node:timers/promises');
const { randomUUID } = require('node:crypto');
const { readPcm } = require('./split-dialogue-wav.cjs');

const project = path.resolve(__dirname, '..');
const audioDir = path.join(project, 'audio-gemini');
const model = 'gemini-3.8-flash-tts';
const actors = {
  cafe: {
    真帆: ['Hali', 'Quietly relieved, intimate everyday Japanese conversation.'],
    航平: ['Elio', 'Relaxed and matter-of-fact, talking across a café table.'],
  },
  juku: {
    佐伯: ['Elio', 'Concerned but composed, speaking politely on the phone.'],
    美咲: ['Hali', 'Patient and precise, speaking conversationally to a parent.'],
  },
  pickup: {
    美咲: ['Hali', 'Familiar and brisk with her spouse, a little hurried.'],
    健太: ['Elio', 'Casual and practical, speaking into his phone while walking.'],
  },
  exam: {
    美咲: ['Hali', 'Patient and matter-of-fact, gently reassuring a parent.'],
    周: ['Tova', 'Thoughtful and slightly hesitant, speaking simply and softly.'],
  },
  nursery: {
    美咲: ['Hali', 'Gentle and close, with a small pause when saying goodbye.'],
    田中: ['Fola', 'Steady and warm in everyday conversation, gently reassuring.'],
  },
};

function scriptJobs() {
  const context = vm.createContext({ window: {} });
  for (const file of ['scenes.js', 'new-scenes.js', 'branches.js', 'extra-branches.js', 'personal-scenes.js', 'existing-extensions.js']) {
    vm.runInContext(fs.readFileSync(path.join(project, file), 'utf8'), context, { filename: file });
  }
  const { scenes, extraScenes, personalScenes, branches, extraBranches, personalBranches } = context.window;
  const choices = { ...branches, ...extraBranches, ...personalBranches };
  return [...scenes, ...extraScenes, ...personalScenes].flatMap(({ id, lines }) => {
    const branch = choices[id];
    const job = (file, role, japanese) => ({ id, file, role, japanese, actor: actors[id]?.[role] });
    return [
      ...lines.map(([role, japanese], index) => job(id + '-' + index + '.wav', role, japanese)),
      ...branch.options.flatMap(option => [
        job(path.basename(option.choiceAudio), branch.choiceSpeaker, option.ja),
        job(path.basename(option.replyAudio), branch.replySpeaker, option.reply),
      ]),
    ];
  });
}

function available(job) {
  return fs.existsSync(path.join(audioDir, job.file));
}

function printStudioPlan(pending) {
  const groups = new Map();
  for (const job of pending) {
    const batch = job.id + ' / ' + job.role;
    if (!groups.has(batch)) groups.set(batch, []);
    groups.get(batch).push(job);
  }
  for (const [batch, jobs] of groups) {
    const [voice, style] = jobs[0].actor ?? ['待确认声线', ''];
    console.log(batch + ' · ' + voice);
    if (style) console.log(style);
    console.log(jobs.map(job => job.japanese).join(' <long pause><long pause>\n'));
    console.log('文件顺序  ' + jobs.map(job => job.file).join(' '));
    console.log();
  }
  console.log(pending.length + ' clips pending in ' + groups.size + ' Studio batches');
}

function refreshCatalog(jobs) {
  const files = jobs.filter(available).map(job => 'audio/' + job.file).sort();
  const catalog = path.join(audioDir, 'catalog.js');
  const temporary = catalog + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(temporary, 'window.geminiAudioFiles = ' + JSON.stringify(files, null, 2) + ';\n');
  fs.renameSync(temporary, catalog);
  return files.length;
}

function validateVoice(wav) {
  const { samples, sampleRate } = readPcm(wav);
  const length = samples.length / (2 * sampleRate);
  let peak = 0;
  for (let offset = 0; offset < samples.length; offset += 2) {
    peak = Math.max(peak, Math.abs(samples.readInt16LE(offset)));
  }
  if (length < .75 || length > 25 || peak < 800) {
    throw new Error('Google returned an unexpectedly short, long or silent clip.');
  }
}

async function synthesize(job, key) {
  const [voice, style] = job.actor;
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(55000),
    body: JSON.stringify({
      model,
      input: [{ type: 'user_input', content: [{
        type: 'text',
        text: job.japanese,
        annotations: [{ type: 'speech_metadata', style }],
      }] }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice }] },
    }),
  });
  if (!response.ok) {
    const error = new Error('Google API HTTP ' + response.status);
    error.retryable = [429, 500, 502, 503, 504].includes(response.status);
    const retryHeader = response.headers.get('retry-after');
    if (retryHeader && Number.isFinite(Number(retryHeader))) error.retryAfter = 1000 * Number(retryHeader);
    throw error;
  }
  const payload = await response.json();
  const audio = payload.steps?.flatMap(step => step.content ?? [])
    .findLast(part => part.type === 'audio' && typeof part.data === 'string');
  if (payload.status && payload.status !== 'completed' || !audio) {
    throw new Error('Google did not return a completed WAV response.');
  }
  const wav = Buffer.from(audio.data, 'base64');
  validateVoice(wav);
  return wav;
}

async function render(job, key) {
  let wav;
  for (let attempt = 0; ; attempt++) {
    try {
      wav = await synthesize(job, key);
      break;
    } catch (error) {
      if (!error.retryable || attempt >= 2 || error.retryAfter > 60000) throw error;
      await wait(Math.max(error.retryAfter ?? 0, attempt === 0 ? 15000 : 30000));
    }
  }
  const target = path.join(audioDir, job.file);
  const temporary = target + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(temporary, wav, { flag: 'wx' });
  try {
    fs.linkSync(temporary, target);
  } finally {
    fs.unlinkSync(temporary);
  }
}

async function main() {
  const option = process.argv[2];
  if (process.argv.length > 3 || option && !['--plan', '--studio-plan', '--sync'].includes(option)) {
    throw new Error('Usage: node tools/fill-gemini-voices.cjs [--plan|--studio-plan|--sync]');
  }
  const jobs = scriptJobs();
  const pending = jobs.filter(job => !available(job));
  if (option === '--studio-plan') return printStudioPlan(pending);
  if (option === '--plan') {
    for (const job of pending) console.log(job.file + '  ' + job.role + '  ' + (job.actor?.[0] ?? '待确认声线'));
    console.log(pending.length + ' clips pending');
    return;
  }
  if (option === '--sync' || !pending.length) {
    console.log(refreshCatalog(jobs) + ' Gemini clips indexed');
    return;
  }
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not configured.');
  const uncast = pending.find(job => !job.actor);
  if (uncast) throw new Error('Confirm the Gemini voice for ' + uncast.id + ' / ' + uncast.role + ' first.');
  try {
    for (const job of pending) {
      await render(job, key);
      console.log('Saved ' + job.file + ' (' + job.actor[0] + ')');
      await wait(1000);
    }
  } finally {
    console.log(refreshCatalog(jobs) + ' Gemini clips indexed');
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
