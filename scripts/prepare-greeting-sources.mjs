import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [sillyArg, nastyArg, dependenciesArg] = process.argv.slice(2);
if (!sillyArg || !nastyArg) {
    throw new Error('Usage: node scripts/prepare-greeting-sources.mjs <SillyTavern checkout> <NastyTavern checkout> [node_modules directory]');
}
const st = resolve(sillyArg);
const nasty = resolve(nastyArg);
const dependencies = dependenciesArg ? resolve(dependenciesArg) : join(st, 'node_modules');
const pins = new Map([
    [st, '82b64a45c34facbc98ff4b9f33c067d3ccab6a17'],
    [nasty, 'ff6e36bdf3090dafa5b5ccc7e8d7c769af19f15c'],
]);
for (const [directory, expected] of pins) {
    const observed = execFileSync('git', ['-C', directory, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    if (observed !== expected) throw new Error('Unexpected commit at ' + directory + ': ' + observed);
}
for (const [name, expected] of [['dompurify', '3.4.2'], ['showdown', '2.1.0']]) {
    const metadata = JSON.parse(await readFile(join(dependencies, name, 'package.json'), 'utf8'));
    if (metadata.version !== expected) throw new Error('Unexpected dependency version: ' + name + '@' + metadata.version);
}

const output = new URL('../upstream/', import.meta.url);
await mkdir(output, { recursive: true });
const excerpts = (source, ranges) => {
    if (!ranges) return source;
    const lines = source.split(/\r?\n/);
    return ranges.map(([first, last]) => lines.slice(first - 1, last).join('\n')).join('\n\n');
};
const files = [
    [st, 'public/script.js', 'st-script.js', [[521, 539], [1800, 1971], [2523, 2537], [7710, 7742]]],
    [st, 'public/scripts/chats.js', 'st-chats.js', [[536, 541], [551, 628], [1903, 2054]]],
    [st, 'public/index.html', 'st-index.html', [[7391, 7471]]],
    [st, 'public/style.css', 'st-style.css'],
    [st, 'public/scripts/showdown-exclusion.js', 'st-showdown-exclusion.js'],
    [st, 'public/scripts/showdown-underscore.js', 'st-showdown-underscore.js'],
    [st, 'public/scripts/util/showdown-patch.js', 'st-showdown-patch.js'],
    [st, "public/scripts/extensions/regex/engine.js", "st-regex-engine.js", [[40, 90], [298, 324], [334, 381], [391, 448], [457, 465]]],
    [st, "public/scripts/utils.js", "st-regex-parser.js", [[1387, 1402]]],
    [st, 'public/scripts/message-formatter.js', 'st-message-formatter.js'],
    [nasty, 'src/character-details.js', 'nasty-details.js'],
    [nasty, 'src/runtime.js', 'nasty-runtime.js', [[625, 679]]],
    [nasty, 'src/utils.js', 'nasty-utils.js'],
    [nasty, 'style.css', 'nasty-style.css'],
    [st, 'node_modules/dompurify/dist/purify.min.js', 'dompurify.js'],
    [st, 'node_modules/showdown/dist/showdown.min.js', 'showdown.js'],
];
await Promise.all(files.map(async ([directory, sourcePath, outputName, ranges]) => {
    const source = sourcePath.startsWith('node_modules/')
        ? await readFile(join(dependencies, sourcePath.slice('node_modules/'.length)), 'utf8')
        : execFileSync('git', ['-C', directory, 'show', 'HEAD:' + sourcePath], { encoding: 'utf8', maxBuffer: 5_000_000 });
    await writeFile(new URL(outputName, output), excerpts(source, ranges));
}));
