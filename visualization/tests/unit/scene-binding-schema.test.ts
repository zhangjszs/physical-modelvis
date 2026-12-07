import { describe, expect, it } from 'vitest';
import { pendulumExampleChannels, pendulumSceneBinding } from '../../src/scientific/fixtures/pendulumSceneBinding';
import { validateStaticSceneBinding } from '../../src/scientific/sceneBindingSchema';

const example = pendulumSceneBinding;
const channels = pendulumExampleChannels;

describe('static scene binding v1', () => {
    it('validates the pendulum with its parent, primary position and visible annotation', () => {
        expect(validateStaticSceneBinding(example, channels)).toMatchObject({
            ok: true,
            visibleAnnotations: [{ id: 'angle' }],
            degraded: []
        });
    });

    it('rejects unknown versions, malformed positions and executable or unrecognised properties', () => {
        expect(validateStaticSceneBinding({ ...example, version: 2 }, channels)).toMatchObject({
            errors: [{ code: 'version' }]
        });
        expect(validateStaticSceneBinding({ ...example, script: 'bad' }, channels)).toMatchObject({
            errors: [{ code: 'shape' }]
        });
        expect(
            validateStaticSceneBinding({ ...example, entities: [{ id: 'bob', position: channels[1] }] }, channels)
        ).toMatchObject({ errors: [{ code: 'shape' }] });
    });

    it('rejects duplicate entities and cycles, including self-reference', () => {
        expect(
            validateStaticSceneBinding({ ...example, entities: [{ id: 'a' }, { id: 'a' }], annotations: [] }, channels)
        ).toMatchObject({
            errors: [{ code: 'duplicate' }]
        });
        for (const entities of [
            [{ id: 'a', parent: 'a' }],
            [
                { id: 'a', parent: 'b' },
                { id: 'b', parent: 'a' }
            ]
        ]) {
            expect(validateStaticSceneBinding({ ...example, entities, annotations: [] }, channels)).toMatchObject({
                errors: [{ code: 'cycle' }]
            });
        }
    });

    it('rejects unknown parents and annotation anchors', () => {
        expect(
            validateStaticSceneBinding({ ...example, entities: [{ id: 'bob', parent: 'absent' }] }, channels)
        ).toMatchObject({ errors: [{ code: 'entity', detail: 'absent' }] });
        expect(
            validateStaticSceneBinding(
                { ...example, annotations: [{ ...example.annotations[0], anchor: 'other' }] },
                channels
            )
        ).toMatchObject({ errors: [{ code: 'entity', detail: 'other' }] });
    });

    it('rejects a present channel with the wrong type or unit, even if it is optional', () => {
        expect(
            validateStaticSceneBinding(example, [channels[0], { ...channels[1], kind: 'vec2', unit: 'deg' }])
        ).toMatchObject({ errors: [{ code: 'kind' }, { code: 'unit' }] });
    });

    it('rejects a missing primary position, but hides and reports a missing optional annotation', () => {
        expect(validateStaticSceneBinding(example, [channels[1]])).toMatchObject({
            ok: false,
            errors: [{ code: 'missing-channel', detail: 'bob.position' }]
        });
        expect(validateStaticSceneBinding(example, [channels[0]])).toMatchObject({
            ok: true,
            visibleAnnotations: [],
            degraded: [{ code: 'missing-channel', detail: 'bob.angle' }]
        });
    });
});
