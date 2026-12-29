// Stands in for the Claude Code CLI: same stream-json output, no account and no cost.
import fs from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

if (process.argv[2] === 'auth') {
  console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', email: 'secret@example.com', orgName: 'Studio de démonstration', subscriptionType: 'max', loginExpiresAt: '2030-01-23T01:07:01.434Z' }));
  process.exit();
}

const say = (event) => console.log(JSON.stringify(event));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resumed = process.argv[process.argv.indexOf('--resume') + 1];
const session_id = process.argv.includes('--resume') ? resumed : `fake-${process.pid}`;
const speed = Number(process.env.FAKE_DELAY ?? 6000);

function picture() {
  const [w, h] = [320, 180];
  const hue = Math.random() * 6;
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const hill = y > 110 + 25 * Math.sin(x / 40 + hue) ? 0.35 : 1;
    const sun = Math.hypot(x - 230, y - 60) < 26 ? 1.8 : 1;
    for (let c = 0; c < 3; c++) rows[y * (w * 3 + 1) + 1 + x * 3 + c] = Math.min(255, (90 + 70 * Math.sin(hue + c * 2 + y / 60)) * hill * sun);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const effort = process.argv[process.argv.indexOf('--effort') + 1];
const [, name, project, role] = /^Tu es (.+?), dans l'équipe du projet (.+?)\. Ton rôle : (.+?)\. Termine/.exec(process.argv.find((arg) => arg.startsWith('Tu es '))) ?? [];

let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
if (prompt === '/usage') {
  console.log('You are currently using your subscription to power your Claude Code usage\n\nCurrent session: 27% used · 38m of 5h · resets Dec 29, 5:40pm (Europe/Brussels)\nCurrent week (all models): 93% used · day 5 of 7 · resets Jan 1, 2027, 2am (Europe/Brussels)');
  process.exit();
}
say({ type: 'system', subtype: 'init', session_id });

// Like the real one, usage covers the whole session, earlier turns included.
const counter = `.${session_id}`;
const turns = (fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0) + 1;
fs.writeFileSync(counter, String(turns));
const usage = { total_cost_usd: 0.02 * turns, modelUsage: { fake: { inputTokens: 100 * turns, cacheCreationInputTokens: 900 * turns, cacheReadInputTokens: 5000 * turns, outputTokens: 300 * turns } } };
const tool = (name, input) => say({ type: 'assistant', session_id, message: { content: [{ type: 'tool_use', name, input }] } });
tool('Read', { file_path: 'src/level.js' });
await wait(speed);
if (prompt.includes('LONG')) await wait(60_000);
tool('Edit', { file_path: 'src/level.js' });
await wait(speed);
if (prompt.includes('IMAGE')) fs.writeFileSync(`capture-${process.pid}.png`, picture());
if (prompt.includes('ERREUR')) say({ type: 'result', subtype: 'error', is_error: true, session_id, result: 'La compilation a échoué.', ...usage });
else say({
  type: 'result', subtype: 'success', is_error: false, session_id, ...usage,
  result: `Je suis ${name}, je m'occupe de « ${role} » sur ${project}. Réponse de démonstration n° ${turns}${process.argv.includes('--effort') ? `, effort ${effort},` : ''} à votre consigne : « ${prompt} ».`,
  permission_denials: prompt.includes('BLOQUE') ? [{ tool_name: 'Bash', tool_input: { command: 'npm publish' } }] : [],
});
