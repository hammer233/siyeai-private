import { createPreviewMarkup, previewStyles } from './preview.js';

const fieldSelector = '#firstmessage_textarea, textarea[name="alternate_greetings"]';
const hiddenTemplate = '#alternate_greeting_form_template, template';
const controls = new Map();
let observer;
let dialog;

function richDialog() {
    const panel = document.createElement('dialog');
    panel.className = 'st-private-rich-dialog';
    panel.setAttribute('aria-labelledby', 'st-private-rich-title');

    const bar = document.createElement('header');
    const title = document.createElement('h2');
    title.id = 'st-private-rich-title';
    title.textContent = '开场白预览';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '关闭';
    close.className = 'menu_button';
    close.autofocus = true;
    close.addEventListener('click', () => panel.close());
    bar.append(title, close);

    const scroll = document.createElement('div');
    scroll.className = 'st-private-rich-scroll';
    const shadow = scroll.attachShadow({ mode: 'open' });
    const styles = document.createElement('style');
    styles.textContent = previewStyles;
    const message = document.createElement('div');
    message.className = 'mes_text';
    shadow.append(styles, message);

    panel.addEventListener('close', () => {
        if (!panel.open) message.replaceChildren();
    });
    panel.append(bar, scroll);
    document.body.append(panel);
    return { panel, title, message };
}

function showPreview(field) {
    const source = field.value;
    dialog ??= richDialog();
    const { panel, title, message } = dialog;
    title.textContent = field.id === 'firstmessage_textarea' ? '主开场白预览' : '备用开场白预览';
    if (!source.trim()) {
        message.textContent = '此开场白为空。';
    } else {
        try {
            const context = window.SillyTavern?.getContext?.();
            message.innerHTML = createPreviewMarkup(context, source);
        } catch (error) {
            console.warn('[Private Rich Content] Native greeting preview failed.', error);
            message.textContent = '原生渲染暂不可用。';
        }
    }
    if (!panel.open) panel.showModal();
}

function mountField(field) {
    if (field.closest(hiddenTemplate)) return;
    let control = controls.get(field);
    if (!control) {
        control = document.createElement('button');
        control.type = 'button';
        control.className = 'menu_button st-private-rich-preview';
        control.textContent = '富文本预览';
        control.setAttribute('aria-haspopup', 'dialog');
        control.addEventListener('click', () => showPreview(field));
        controls.set(field, control);
    }
    if (field.nextElementSibling !== control) field.after(control);
}

function refreshFields() {
    document.querySelectorAll(fieldSelector).forEach(mountField);
    for (const [field, control] of controls) {
        if (field.isConnected) continue;
        control.remove();
        controls.delete(field);
    }
}

function affectsFields(record) {
    return [...record.addedNodes, ...record.removedNodes].some(node =>
        node.nodeType === Node.ELEMENT_NODE &&
        (node.matches(fieldSelector) || node.querySelector(fieldSelector)));
}

export function onEnable() {
    if (observer) return;
    refreshFields();
    observer = new MutationObserver(records => {
        if (records.some(affectsFields)) refreshFields();
    });
    observer.observe(document.body, { childList: true, subtree: true });
}

export function onDisable() {
    observer?.disconnect();
    observer = undefined;
    for (const control of controls.values()) control.remove();
    controls.clear();
    dialog?.panel.remove();
    dialog = undefined;
}
