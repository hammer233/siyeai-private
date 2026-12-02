import { pipeline, upstream } from './greeting-sources.mjs';

const regexModules = await Promise.all(['st-regex-parser.js', 'st-regex-engine.js'].map(upstream));
const regexFunctions = regexModules.join('\n').replace(/^export /gm, '')
    .replace('function getRegexedString(', 'function nativeRegexedString(');
const regexFixtureHost = `
const extension_settings = { disabledExtensions: [] };
const getRegexScripts = () => [fixture.regex];
`;

export const richPipeline = [
    pipeline.replace('const getRegexedString = ', 'let getRegexedString = '),
    regexFixtureHost,
    regexFunctions,
    'getRegexedString = nativeRegexedString;',
].join('\n\n');
