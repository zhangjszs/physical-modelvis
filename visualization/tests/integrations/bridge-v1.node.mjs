import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectPhysVisLabOS, HOST_ORIGIN, isLabOSEmbed } from '../../src/integrations/lab-os.mjs';

function fixture(url = 'https://physvis.example/?embed=os') {
    const sent = [];
    const listeners = new Set();
    const themes = [];
    const visibility = [];
    const parent = { postMessage: (...args) => sent.push(args) };
    const env = {
        location: new URL(url),
        parent,
        top: parent,
        addEventListener: (type, listener) => {
            assert.equal(type, 'message');
            listeners.add(listener);
        },
        removeEventListener: (type, listener) => {
            assert.equal(type, 'message');
            listeners.delete(listener);
        }
    };
    const connect = () =>
        connectPhysVisLabOS({ onTheme: theme => themes.push(theme), onVisibility: state => visibility.push(state) }, env);
    const receive = (data, origin = HOST_ORIGIN, source = parent) => {
        for (const listener of listeners) listener({ data, origin, source });
    };
    return { env, parent, sent, listeners, themes, visibility, connect, receive };
}

test('explicit opt-in sends APP_READY only to the exact OS origin and accepts v1 hints', () => {
    const f = fixture();
    const bridge = f.connect();
    assert.equal(bridge.connected, true);
    assert.deepEqual(f.sent, []);
    assert.equal(bridge.ready(), true);
    assert.deepEqual(f.sent, [[{ type: 'APP_READY', version: 1 }, HOST_ORIGIN]]);
    f.receive({ type: 'OS_THEME_SYNC', version: 1, theme: 'light' });
    f.receive({ type: 'OS_WINDOW_VISIBILITY', version: 1, visible: false, focused: false });
    assert.deepEqual(f.themes, ['light']);
    assert.deepEqual(f.visibility, [{ visible: false, focused: false }]);
});

test('all other origins and non-parent sources are ignored', () => {
    const f = fixture();
    f.connect();
    const theme = { type: 'OS_THEME_SYNC', version: 1, theme: 'light' };
    for (const origin of [f.env.location.origin, 'https://evil.example', 'https://zhangjszs.github.io.evil.example', 'http://zhangjszs.github.io', 'null', '*']) {
        f.receive(theme, origin);
    }
    f.receive(theme, HOST_ORIGIN, {});
    f.receive(theme, HOST_ORIGIN, null);
    assert.deepEqual(f.themes, []);
    assert.deepEqual(f.visibility, []);
});

test('malformed messages, unknown commands and invalid visibility are ignored', () => {
    const f = fixture();
    f.connect();
    for (const data of [null, 'OS_THEME_SYNC', [], Object.assign([], { type: 'OS_THEME_SYNC', version: 1, theme: 'light' }), {}, { type: 'OS_THEME_SYNC', version: '1', theme: 'dark' }, { type: 'OS_THEME_SYNC', version: 2, theme: 'dark' }, { type: 'OS_THEME_SYNC', version: 1, theme: 'system' }, { type: 'OS_WINDOW_VISIBILITY', version: 1, visible: false, focused: true }, { type: 'OS_WINDOW_VISIBILITY', version: 1, visible: 'true', focused: false }, { type: 'OS_WINDOW_VISIBILITY', version: 1, visible: true }, { type: 'APP_READY', version: 1 }, { type: 'EXECUTE', version: 1 }]) {
        f.receive(data);
    }
    assert.deepEqual(f.themes, []);
    assert.deepEqual(f.visibility, []);
});

test('standalone, non-opt-in, same-origin, HTTP and nested frames remain inactive', () => {
    const standalone = fixture();
    standalone.env.parent = standalone.env;
    standalone.env.top = standalone.env;
    const nested = fixture();
    nested.env.top = {};
    for (const f of [standalone, nested, fixture('https://physvis.example/'), fixture('https://physvis.example/?embed=other'), fixture(`${HOST_ORIGIN}/physical-modelvis/?embed=os`), fixture('http://physvis.example/?embed=os')]) {
        assert.equal(isLabOSEmbed(f.env), false);
        const bridge = f.connect();
        assert.equal(bridge.connected, false);
        assert.equal(bridge.ready(), false);
        assert.equal(f.listeners.size, 0);
        assert.deepEqual(f.sent, []);
    }
});

test('dispose removes listener and prevents later ready or callbacks', () => {
    const f = fixture();
    const bridge = f.connect();
    const stale = [...f.listeners][0];
    bridge.dispose();
    bridge.dispose();
    assert.equal(f.listeners.size, 0);
    assert.equal(bridge.ready(), false);
    stale({ origin: HOST_ORIGIN, source: f.parent, data: { type: 'OS_THEME_SYNC', version: 1, theme: 'light' } });
    assert.deepEqual(f.themes, []);
    assert.deepEqual(f.sent, []);
});
