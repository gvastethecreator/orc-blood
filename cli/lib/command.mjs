// What stands behind orc.mjs, the one command of ORC BLOOD. Every answer is short text, or JSON with --json; the exit code is 0 for pass, 1 for fail
// and 2 when nothing was judged.
import { takeKeys } from './purse.mjs';
import { plainly, print } from './say.mjs';

// Before anything else: no program that orc starts gets to see a key for a voice.
takeKeys();

const COMMANDS = {
  doctor: ['is this computer ready?', async () => { const m = await import('./doctor.mjs'); return { run: m.doctor, help: m.help }; }],
  new: ['begin a game from a starter, or from nothing', async () => { const m = await import('./new.mjs'); return { run: m.create, help: m.help }; }],
  check: ['is anything wrong?', async () => { const m = await import('./check.mjs'); return { run: m.check, help: m.help }; }],
  see: ['what does it look like?', async () => { const m = await import('./see.mjs'); return { run: m.see, help: m.help }; }],
  sense: ['what does the player have before them, in words?', async () => { const m = await import('./sense.mjs'); return { run: m.sense, help: m.help }; }],
  play: ['does it play as it should?', async () => { const m = await import('./play.mjs'); return { run: m.play, help: m.help }; }],
  speed: ['how fast is it on this computer?', async () => { const m = await import('./speed.mjs'); return { run: m.speed, help: m.help }; }],
  sound: ['what are its sounds like?', async () => { const m = await import('./sound.mjs'); return { run: m.sound, help: m.help }; }],
  talk: ['who speaks for the people in it?', async () => { const m = await import('./talk.mjs'); return { run: m.talk, help: m.help }; }],
  open: ['play it in your own browser', async () => { const m = await import('./open.mjs'); return { run: m.open, help: m.help }; }],
  make: ['make a model out of a shape in models/', async () => { const m = await import('./make.mjs'); return { run: m.make, help: m.help }; }],
  move: ['put movements from models/ onto a .glb, with a skeleton or without', async () => { const m = await import('./onto.mjs'); return { run: m.moveOnto, help: m.help }; }],
  crack: ['prepare the pieces of a thing that can break', async () => { const m = await import('./crack.mjs'); return { run: m.crack, help: m.help }; }],
  model: ['is this .glb fit for a game?', async () => { const m = await import('./model.mjs'); return { run: m.model, help: m.help }; }],
  upgrade: ['bring a newer engine into a game', async () => { const m = await import('./upgrade.mjs'); return { run: m.upgrade, help: m.help }; }],
  publish: ['make the folder that goes online', async () => { const m = await import('./publish.mjs'); return { run: m.publish, help: m.help }; }],
  blood: ['read about the language: guide, show, map', async () => { const m = await import('./blood.mjs'); return { run: m.blood, help: m.help }; }],
};
const words = process.argv.slice(2), json = words.includes('--json'), isHelp = (w) => w === '--help' || w === '-h' || w === 'help';
// --json may stand anywhere, also before the command.
const [name, ...args] = words.filter((w) => w !== '--json');
const end = (command, answer) => { process.exitCode = print(command, answer, json); };
const nothing = (what, fix, where) => ({ verdict: 'void', problems: [{ where, what, fix }] });
const list = Object.entries(COMMANDS).map(([n, [what]]) => ({ command: n, what }));

if (!name || isHelp(name)) {
  // the name of a command by itself is the command; anything else may be the name of a look: god rays, puddles, make it more realistic
  const looks = args.length > 1 || (args.length && !Object.hasOwn(COMMANDS, args[0])) ? await import('./looks.mjs') : null, found = looks?.looksFor(args.join(' ')) ?? [];
  if (found.length) console.log(json ? JSON.stringify({ command: 'help', looks: found }, null, 1) : looks.looksInWords(found));
  else if (args.length && !Object.hasOwn(COMMANDS, args[0])) end('help', nothing(`there is no command "${args.join(' ')}"`, `It is one of: ${Object.keys(COMMANDS).join(', ')}. For a look say its name, such as: orc help puddles. All names stand in engine/docs/looks.md, "What it is called here".`, 'orc help'));
  else {
    const text = args.length ? (await COMMANDS[args[0]][1]()).help : `orc COMMAND [--json]\n${list.map((c) => `  ${c.command.padEnd(8)} ${c.what}`).join('\n')}\norc help COMMAND says more, orc help LOOK what a look is called here (orc help puddles), orc --version which engine this is. Exit code: 0 pass, 1 fail, 2 nothing was judged.`;
    console.log(json ? JSON.stringify({ command: 'help', commands: list, text }, null, 1) : text);
  }
} else if (name === '--version') {
  const { engine, inWords } = await import('./version.mjs'), about = engine();
  if (json) end('version', { verdict: 'pass', ...about }); else console.log(inWords(about));
} else if (!Object.hasOwn(COMMANDS, name)) end(name, nothing(`there is no command "${name}"`, `It is one of: ${Object.keys(COMMANDS).join(', ')}.`, 'orc'));
else {
  const command = await COMMANDS[name][1]();
  if (args.some((w) => w === '--help' || w === '-h') || (name === 'blood' && !args.length)) console.log(json ? JSON.stringify({ command: 'help', text: command.help }, null, 1) : command.help);
  else {
    try {
      const answer = await command.run(args, { json });
      if (answer.plain === undefined) end(name, answer); else process.exitCode = answer.plain;
    } catch (e) {
      if (e.name === 'Stopped') end(name, nothing(e.message, e.fix, e.where ?? `orc ${name}`));
      else {
        // Not the game's fault and not the caller's.
        end(name, { ...nothing(`orc itself broke: ${e.message}`, 'Please report it with these lines.', `orc ${name}`), stack: e.stack.split('\n').slice(1, 6).map((l) => l.trim().replace(/\(?(file:\/\/)?\/.*\/cli\//, '(cli/')) });
        if (!json) console.error(plainly(String(e.stack)));
      }
    }
  }
}
