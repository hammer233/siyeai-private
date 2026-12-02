export function createPreviewMarkup(context, source) {
    if (typeof context?.messageFormatting !== 'function') {
        throw new Error('SillyTavern messageFormatting is unavailable');
    }
    const characterName = context.characters?.[context.characterId]?.name || context.name2 || '';
    const names = { char: characterName, user: context.name1 || '' };
    // Only resolve these two display macros. A preview must not commit STscript or variable changes.
    const draft = source.replace(/\{\{(char|user)\}\}/gi, (match, macro) => names[macro.toLowerCase()] || match);
    // ID -1 avoids the native message-zero path that can write into chat history.
    const html = context.messageFormatting(draft, characterName, false, false, -1);
    if (typeof html !== 'string') throw new TypeError('Native formatter returned an invalid preview');
    return html;
}

export const previewStyles = `
    :host { display: block; }
    .mes_text { min-inline-size: 0; line-height: 1.6; overflow-wrap: anywhere; }
    .mes_text > :first-child { margin-block-start: 0; }
    .mes_text > :last-child { margin-block-end: 0; }
    .mes_text :where(table, pre) {
        display: block;
        max-inline-size: 100%;
        overflow-x: auto;
        margin-block: .75em;
    }
    .mes_text :where(table) { border-collapse: collapse; }
    .mes_text :where(th, td) {
        border: 1px solid var(--SmartThemeBorderColor, currentColor);
        padding: .3em .55em;
        text-align: start;
    }
    .mes_text :where(pre) { padding: .65em; background: var(--black20a, #8882); }
    .mes_text :where(img, svg, video) { max-inline-size: 100%; height: auto; }
    .mes_text :where(blockquote) {
        margin-inline: 0;
        padding-inline-start: .75em;
        border-inline-start: .18em solid var(--SmartThemeEmColor, currentColor);
    }
    .mes_text :where(summary) { cursor: pointer; }
    .mes_text a { color: var(--SmartThemeQuoteColor, inherit); }
`;
