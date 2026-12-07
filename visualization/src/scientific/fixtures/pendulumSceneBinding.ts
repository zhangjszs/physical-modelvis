import type { ChannelBinding, StaticSceneBinding } from '../sceneBindingSchema';

// Companion static example; the live pendulum still uses its existing imperative Rig.
export const pendulumExampleChannels = [
    { id: 'bob.position', kind: 'vec2', unit: 'm' },
    { id: 'bob.angle', kind: 'scalar', unit: 'rad' }
] as const satisfies readonly ChannelBinding[];

export const pendulumSceneBinding = {
    version: 1,
    id: 'pendulum-explore',
    frame: 'pendulum-local-y-down',
    entities: [
        { id: 'stand', asset: 'apparatus.pendulum' },
        { id: 'bob', parent: 'stand', position: pendulumExampleChannels[0] }
    ],
    annotations: [{ id: 'angle', anchor: 'bob', channel: pendulumExampleChannels[1], optional: true }],
    camera: { preset: 'apparatus-front-oblique' }
} as const satisfies StaticSceneBinding;
