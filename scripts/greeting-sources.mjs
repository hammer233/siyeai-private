import { readFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
export const read = (name) => readFile(new URL(name, root), 'utf8');
export const upstream = (name) => read('upstream/' + name);
const classic = (source) => source.replace(/^import [^\n]*\n/gm, '')
    .replace(/^export \{[^\n]*\};?$/gm, '').replace(/^export (?=\w)/gm, '');
const hostState = `
let chat = [];
let characters = [];
let this_chid = 0;
let name2 = '';
let converter;
let mesForShowdownParse;
const COMMENT_NAME_DEFAULT = 'Comment';
const systemUserName = 'SillyTavern System';
const power_user = { show_user_prompt_bias: true, allow_name2_display: true, reasoning: {} };
const regex_placement = { AI_OUTPUT: 2 };
const getMessageTimeStamp = () => '2026-12-02';
const substituteParams = text => text.replaceAll('{{user}}', '旅人').replaceAll('{{char}}', name2);
const getRegexedString = (text, _placement, options) => options?.isMarkdown
    ? text.replaceAll('[RENDER-MARKER]', '显示阶段已替换') : text;
const isExternalMediaAllowed = () => false;
const t = value => typeof value === 'string' ? value : value.join('');
`;
const sources = await Promise.all([
    'st-showdown-patch.js', 'st-showdown-underscore.js', 'st-showdown-exclusion.js',
    'st-message-formatter.js', 'st-script.js', 'st-chats.js',
    'nasty-utils.js', 'nasty-details.js', 'nasty-runtime.js',
].map(upstream));
const parsedSources = sources.map(classic);
parsedSources[3] = parsedSources[3].replaceAll(/\bMessageFormatter\b/g, 'MessageFormattingDispatcher') +
    '\nconst MessageFormatter = instance;';
parsedSources[6] += '\nconst esc = escapeHtml;';
parsedSources[8] = 'class MobileMessageMethods {\n' + parsedSources[8] + '\n}';
export const pipeline = [hostState, ...parsedSources].join('\n\n');
