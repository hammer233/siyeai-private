/* Upstream modules are loaded by the local harness server before this file. */
const output = document.querySelector('#summary');
const outcome = {};

function check(name, pass) {
    outcome[name] = Boolean(pass);
}

function renderMessage(source) {
    const message = document.querySelector('#message_template > .mes').cloneNode(true);
    const body = message.querySelector('.mes_text');
    message.setAttribute('mesid', '0');
    message.setAttribute('is_user', 'false');
    message.setAttribute('is_system', 'false');
    message.classList.add('last_mes');
    message.querySelector('.name_text').textContent = source.name;
    message.querySelector('.avatar img').remove();
    body.innerHTML = getMessageTextHTML(source, { messageId: 0 });
    document.querySelector('#chat').replaceChildren(message);
    return { message, body };
}

function isVisible(element) {
    if (!element) return false;
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && style.visibility === 'visible';
}

function setVariant(mode) {
    document.body.classList.toggle('mt-enabled', mode === 'b');
    document.body.dataset.mode = mode;
}

async function run() {
    const response = await fetch('/fixtures.json');
    if (!response.ok) throw new Error('Could not load greeting fixtures');
    const cards = await response.json();
    const card = cards[0];
    const dataBefore = JSON.stringify(card);
    const mobile = matchMedia('(max-width: 680px), (orientation: landscape) and (max-height: 520px) and (max-width: 1024px)').matches;
    const messageMethods = new MobileMessageMethods();
    const details = new CharacterDetailsModal();
    const modal = document.querySelector('#detail-preview');
    modal.classList.add('nt-character-details-modal');
    modal.innerHTML = details.renderCharacterDetails(normalizeCharacterCard(card));
    const previewRows = Array.from(modal.querySelectorAll(':scope > details'));
    const main = previewRows.find(row => row.querySelector('summary')?.textContent === 'First message');
    const alt = previewRows.find(row => row.querySelector('summary')?.textContent.startsWith('Alternate Greetings'));
    const mainPreview = main?.querySelector('.nt-resource-info-text');
    const altPreview = alt?.querySelector('.nt-resource-info-text');
    check('dataUnchanged', JSON.stringify(card) === dataBefore);
    check('detailPrimaryIsLiteral', mainPreview?.textContent.includes('<details') && !mainPreview.querySelector('details') && !mainPreview.querySelector('strong'));
    check('detailAlternateIsLiteral', altPreview?.textContent.includes('<details') && !altPreview.querySelector('details') && !altPreview.querySelector('strong'));
    check('detailMacroIsLiteral', mainPreview?.textContent.includes('{{user}}'));
    main?.setAttribute('open', '');
    alt?.setAttribute('open', '');
    alt?.querySelector('details')?.setAttribute('open', '');
    // Mount the same source for both variants. The actual Nasty mobile method
    // runs against the native template in B, using the real browser DOM.
    characters = [{ first_mes: card.data.first_mes, data: card.data }];
    name2 = card.data.name;
    addShowdownPatch(showdown);
    addDOMPurifyHooks();
    reloadMarkdownProcessor();
    const opening = getFirstMessage();
    chat = [opening];
    const variant = new URL(location.href).searchParams.get('mode') || 'b';
    setVariant('a');
    const a = renderMessage(opening);
    const aHtml = a.body.innerHTML;
    const aText = a.body.innerText;
    const aDetails = a.body.querySelector('details');
    aDetails?.querySelector('summary').click();
    check('nativePrimaryInteractive', aDetails?.open && a.body.innerText.includes('已就绪') && isVisible(aDetails.querySelector('p')));
    check('nativeMacroAndStages', aText.includes('旅人') && aText.includes('显示阶段已替换') && a.body.querySelector('strong')?.textContent === '这里是灯塔。');
    check('nativeClassScoped', aDetails?.classList.contains('custom-greeting-panel'));
    setVariant('b');
    chat = [getFirstMessage()];
    const b = renderMessage(chat[0]);
    const nativeHeader = b.message.querySelector('.ch_name');
    if (mobile) messageMethods.ensureMobileChatMessageBlocks(b.message);
    check('primarySameHtml', b.body.innerHTML === aHtml);
    check('bodyNodePreserved', b.message.querySelector('.mes_text') === b.body);
    check('primaryVisible', isVisible(b.body));
    const bDetails = b.body.querySelector('details');
    bDetails?.querySelector('summary').click();
    check('nastyPrimaryInteractive', bDetails?.open && isVisible(bDetails.querySelector('p')) && b.body.innerText.includes('已就绪'));
    check('nativeHeaderChangesOnlyOnMobile', mobile
        ? b.message.querySelector('.nt-mobile-message-header > .ch_name') === nativeHeader
        : b.message.querySelector('.mes_block > .ch_name') === nativeHeader);
    if (mobile) messageMethods.restoreMobileChatMessageBlocks(b.message);
    check('restoreOriginalHeader', b.message.querySelector('.mes_block > .ch_name') === nativeHeader && !b.message.querySelector('.nt-mobile-message-header'));
    const alternate = getFirstMessage();
    // The harness sets the selected swipe explicitly. It does not wire native swipe buttons.
    chat = [{ ...alternate, mes: alternate.swipes[1], swipe_id: 1 }];
    const bAlt = renderMessage(chat[0]);
    if (mobile) messageMethods.ensureMobileChatMessageBlocks(bAlt.message);
    const bAltMarkup = bAlt.body.innerHTML;
    const alternateDetails = bAlt.body.querySelector('details');
    alternateDetails?.querySelector('summary').click();
    check('alternateRenderedAndInteractive', alternateDetails?.open && isVisible(alternateDetails.querySelector('p')) && bAlt.body.innerText.includes('灯火依旧'));
    const fenced = { ...alternate, mes: alternate.swipes[2], swipe_id: 2 };
    chat = [fenced];
    const fencedMessage = renderMessage(fenced);
    check('fencedMarkupStaysCode', Boolean(fencedMessage.body.querySelector('pre code')?.textContent.includes('<details>')) && !fencedMessage.body.querySelector('details'));
    setVariant('a');
    chat = [{ ...alternate, mes: alternate.swipes[1], swipe_id: 1 }];
    check('alternateSameHtml', renderMessage(chat[0]).body.innerHTML === bAltMarkup);
    const fallback = cards[1];
    characters = [{ first_mes: fallback.data.first_mes, data: fallback.data }];
    const fallbackMessage = getFirstMessage();
    chat = [fallbackMessage];
    check('emptyPrimaryFallsBack', fallbackMessage.swipe_id === 0 && renderMessage(fallbackMessage).body.querySelector('summary')?.textContent === '备用开场白');
    characters = [{ first_mes: card.data.first_mes, data: card.data }];
    setVariant(variant);
    chat = [getFirstMessage()];
    const shown = renderMessage(chat[0]);
    if (mobile && variant === 'b') messageMethods.ensureMobileChatMessageBlocks(shown.message);
    shown.body.querySelector('details > summary')?.click();
    document.querySelector('#variant').textContent = variant === 'a' ? 'A · 原生聊天' : 'B · NastyTavern 聊天布局';
    document.querySelector('#size').textContent = innerWidth + ' × ' + innerHeight;
    const result = { width: innerWidth, height: innerHeight, variant, mobile, checks: outcome };
    output.textContent = JSON.stringify(result);
    output.dataset.ready = 'true';
    document.querySelector('#check-count').textContent = Object.values(outcome).filter(Boolean).length + '/' + Object.keys(outcome).length + ' 项断言通过';
}

run().catch(error => {
    output.textContent = JSON.stringify({ error: error.stack ?? String(error) });
    output.dataset.ready = 'error';
    console.error(error);
});
