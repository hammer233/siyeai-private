import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onDisable, onEnable } from '../extensions/private-rich-content/index.js';

test('preview controls follow live greeting fields, exclude templates and clean up on disable', () => {
    const old = { document: globalThis.document, MutationObserver: globalThis.MutationObserver, Node: globalThis.Node };
    const buttons = [];
    let observer;
    function field(inTemplate = false) {
        return {
            nodeType: 1,
            isConnected: true,
            closest: () => inTemplate ? {} : null,
            matches: () => true,
            after(control) { this.nextElementSibling = control; },
        };
    }
    const primary = field();
    const template = field(true);
    const alternate = field();
    const fields = [primary, template];
    globalThis.document = {
        body: {},
        querySelectorAll: () => fields.filter(item => item.isConnected),
        createElement(tag) {
            assert.equal(tag, 'button');
            const button = {
                removed: false,
                setAttribute() {},
                addEventListener() {},
                remove() { this.removed = true; },
            };
            buttons.push(button);
            return button;
        },
    };
    globalThis.MutationObserver = class {
        constructor(callback) { this.callback = callback; observer = this; }
        observe() {}
        disconnect() { this.disconnected = true; }
    };
    globalThis.Node = { ELEMENT_NODE: 1 };
    try {
        onEnable();
        onEnable();
        assert.equal(buttons.length, 1);
        assert.equal(primary.nextElementSibling.textContent, '富文本预览');
        fields.push(alternate);
        observer.callback([{ addedNodes: [alternate], removedNodes: [] }]);
        assert.equal(buttons.length, 2);
        alternate.isConnected = false;
        observer.callback([{ addedNodes: [], removedNodes: [alternate] }]);
        assert.equal(buttons[1].removed, true);
        onDisable();
        assert.equal(buttons[0].removed, true);
        assert.equal(observer.disconnected, true);
    } finally {
        onDisable();
        Object.assign(globalThis, old);
    }
});
