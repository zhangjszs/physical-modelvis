/** Static, trusted asset IDs are resolved by the host. No expressions or rendering run here. */
type ChannelKind = 'scalar' | 'vec2' | 'vec3';
export interface ChannelBinding {
    readonly id: string;
    readonly kind: ChannelKind;
    readonly unit: string;
}
interface SceneEntity {
    readonly id: string;
    readonly parent?: string;
    readonly asset?: string;
    readonly position?: ChannelBinding & { readonly kind: 'vec2' | 'vec3' };
}
interface SceneAnnotation {
    readonly id: string;
    readonly anchor: string;
    readonly channel: ChannelBinding;
    readonly optional?: boolean;
}
export interface StaticSceneBinding {
    readonly version: 1;
    readonly id: string;
    readonly frame: string;
    readonly entities: readonly SceneEntity[];
    readonly annotations: readonly SceneAnnotation[];
    readonly camera?: { readonly preset: string };
}
interface Diagnostic {
    readonly code: 'version' | 'shape' | 'duplicate' | 'entity' | 'cycle' | 'missing-channel' | 'kind' | 'unit';
    readonly target: string;
    readonly detail: string;
}
type Validation =
    | { readonly ok: false; readonly errors: readonly Diagnostic[] }
    | {
          readonly ok: true;
          readonly scene: StaticSceneBinding;
          readonly visibleAnnotations: readonly SceneAnnotation[];
          readonly degraded: readonly Diagnostic[];
      };

function record(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function keys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
    return Object.keys(value).every(key => allowed.includes(key));
}
function text(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0 && value === value.trim();
}
function channel(value: unknown): value is ChannelBinding {
    return (
        record(value) &&
        keys(value, ['id', 'kind', 'unit']) &&
        text(value.id) &&
        text(value.unit) &&
        (value.kind === 'scalar' || value.kind === 'vec2' || value.kind === 'vec3')
    );
}
function entity(value: unknown): value is SceneEntity {
    return (
        record(value) &&
        keys(value, ['id', 'parent', 'asset', 'position']) &&
        text(value.id) &&
        (value.parent === undefined || text(value.parent)) &&
        (value.asset === undefined || text(value.asset)) &&
        (value.position === undefined || (channel(value.position) && value.position.kind !== 'scalar'))
    );
}
function annotation(value: unknown): value is SceneAnnotation {
    return (
        record(value) &&
        keys(value, ['id', 'anchor', 'channel', 'optional']) &&
        text(value.id) &&
        text(value.anchor) &&
        channel(value.channel) &&
        (value.optional === undefined || typeof value.optional === 'boolean')
    );
}
function sceneShape(value: unknown): value is StaticSceneBinding {
    return (
        record(value) &&
        keys(value, ['version', 'id', 'frame', 'entities', 'annotations', 'camera']) &&
        value.version === 1 &&
        text(value.id) &&
        text(value.frame) &&
        Array.isArray(value.entities) &&
        value.entities.length > 0 &&
        Array.from(value.entities).every(entity) &&
        Array.isArray(value.annotations) &&
        Array.from(value.annotations).every(annotation) &&
        (value.camera === undefined ||
            (record(value.camera) && keys(value.camera, ['preset']) && text(value.camera.preset)))
    );
}

export function validateStaticSceneBinding(input: unknown, availableChannels: readonly ChannelBinding[]): Validation {
    const reject = (code: Diagnostic['code'], detail: string): Validation => ({
        ok: false,
        errors: [{ code, target: 'scene', detail }]
    });
    if (!record(input)) return reject('shape', 'Expected a scene object.');
    if (input.version !== 1) return reject('version', 'Only version 1 is supported.');
    if (!sceneShape(input)) return reject('shape', 'Invalid version 1 scene description.');
    const errors: Diagnostic[] = [];
    const degraded: Diagnostic[] = [];
    function index<T extends { id: string }>(items: readonly T[], category: string) {
        const result = new Map<string, T>();
        for (const item of items) {
            if (result.has(item.id)) errors.push({ code: 'duplicate', target: category, detail: item.id });
            else result.set(item.id, item);
        }
        return result;
    }
    const entities = index(input.entities, 'entity');
    index(input.annotations, 'annotation');
    const channels = index(availableChannels, 'channel');
    function matches(declared: ChannelBinding, target: string, optional = false): boolean {
        const found = channels.get(declared.id);
        if (!found) {
            (optional ? degraded : errors).push({ code: 'missing-channel', target, detail: declared.id });
            return false;
        }
        if (found.kind !== declared.kind)
            errors.push({ code: 'kind', target, detail: `${declared.id}: ${found.kind} != ${declared.kind}` });
        if (found.unit !== declared.unit)
            errors.push({ code: 'unit', target, detail: `${declared.id}: ${found.unit} != ${declared.unit}` });
        return found.kind === declared.kind && found.unit === declared.unit;
    }
    for (const item of input.entities) {
        if (item.parent && !entities.has(item.parent))
            errors.push({ code: 'entity', target: item.id, detail: item.parent });
        if (item.position) matches(item.position, item.id);
    }
    // Follow each parent chain once; iterative so deep trees cannot overflow the call stack.
    const checked = new Set<string>();
    for (const item of entities.values()) {
        let cursor: SceneEntity | undefined = item;
        const chain = new Set<string>();
        while (cursor && !checked.has(cursor.id)) {
            if (chain.has(cursor.id)) {
                errors.push({ code: 'cycle', target: cursor.id, detail: Array.from(chain).join(' → ') });
                break;
            }
            chain.add(cursor.id);
            cursor = cursor.parent ? entities.get(cursor.parent) : undefined;
        }
        for (const id of chain) checked.add(id);
    }
    const visibleAnnotations = input.annotations.filter(item => {
        if (!entities.has(item.anchor)) errors.push({ code: 'entity', target: item.id, detail: item.anchor });
        return matches(item.channel, item.id, item.optional);
    });
    return errors.length > 0 ? { ok: false, errors } : { ok: true, scene: input, visibleAnnotations, degraded };
}
