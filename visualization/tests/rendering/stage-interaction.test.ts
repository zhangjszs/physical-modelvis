/**
 * 舞台直接操作控制器 (WP05)
 *
 * 验证三件事：
 *   1. 命中器材时**拦住 OrbitControls**（否则拖器材会同时转动相机）；
 *   2. 拖拽只产出参数值（onEdit），并且值由指针在拖拽平面上的投影换算而来；
 *   3. 点选手柄产出参数补丁（onPick），枚举动作同样走参数而不是直接改 mesh。
 */
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import {
    StageInteractionController,
    type StageDragHandle,
    type StagePickHandle
} from '../../src/components/simulation3d/stageInteraction';

function makeCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0 }) as DOMRect;
    return canvas;
}

function makeCamera(): THREE.PerspectiveCamera {
    const camera = new THREE.PerspectiveCamera(45, 800 / 600, 0.1, 100);
    camera.position.set(0, 0, 6);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return camera;
}

function pointer(type: string, clientX: number, clientY: number, target: EventTarget): PointerEvent {
    const event = new PointerEvent(type, {
        clientX,
        clientY,
        button: 0,
        pointerId: 1,
        bubbles: true,
        cancelable: true
    });
    target.dispatchEvent(event);
    return event;
}

describe('StageInteractionController', () => {
    it('拖拽器材期间禁用相机控制，产出参数值而不是位移', () => {
        const canvas = makeCanvas();
        const camera = makeCamera();
        const controls = { enabled: true, update: vi.fn() };
        const object = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshBasicMaterial());
        object.updateMatrixWorld(true);

        const edits: Array<{ value: number; phase: string }> = [];
        const controller = new StageInteractionController(
            { canvas, camera, controls, params: () => ({ x: 0 }) },
            {
                onEdit: (_handle, value, phase) => edits.push({ value, phase }),
                onPick: () => {},
                onHover: () => {}
            }
        );
        const handle: StageDragHandle = {
            id: 'probe',
            object,
            param: 'x',
            plane: 'xy',
            toValue: point => point.x * 10,
            label: value => `x = ${value}`
        };
        controller.setHandles([handle], []);

        pointer('pointerdown', 400, 300, canvas);
        expect(controls.enabled).toBe(false);
        pointer('pointermove', 500, 300, window);
        pointer('pointerup', 500, 300, window);
        expect(controls.enabled).toBe(true);

        const moves = edits.filter(e => e.phase === 'move');
        expect(moves.length).toBeGreaterThan(0);
        // 向右拖 → 世界 x 增大 → 参数增大（符号方向不能反）
        expect(moves.at(-1)!.value).toBeGreaterThan(0);
        controller.dispose();
    });

    it('未命中器材时不动相机控制（空白处拖拽仍然是转视角）', () => {
        const canvas = makeCanvas();
        const camera = makeCamera();
        const controls = { enabled: true, update: vi.fn() };
        const object = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
        object.position.set(50, 50, 0); // 画面外
        object.updateMatrixWorld(true);

        const onEdit = vi.fn();
        const controller = new StageInteractionController(
            { canvas, camera, controls, params: () => ({}) },
            { onEdit, onPick: () => {}, onHover: () => {} }
        );
        controller.setHandles([{ id: 'far', object, param: 'x', plane: 'xy', toValue: p => p.x }], []);
        pointer('pointerdown', 400, 300, canvas);
        expect(controls.enabled).toBe(true);
        expect(onEdit).not.toHaveBeenCalled();
        controller.dispose();
    });

    it('点选手柄返回参数补丁（离散动作同样走参数）', () => {
        const canvas = makeCanvas();
        const camera = makeCamera();
        const controls = { enabled: true, update: vi.fn() };
        const object = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshBasicMaterial());
        object.updateMatrixWorld(true);

        const onPick = vi.fn();
        const controller = new StageInteractionController(
            { canvas, camera, controls, params: () => ({ Bz: 0.5 }) },
            { onEdit: () => {}, onPick, onHover: () => {} }
        );
        const pick: StagePickHandle = {
            id: 'flip',
            object,
            onPick: params => ({ Bz: -(params['Bz'] ?? 0) })
        };
        controller.setHandles([], [pick]);

        pointer('pointerdown', 400, 300, canvas);
        expect(onPick).toHaveBeenCalledTimes(1);
        expect(onPick.mock.calls[0]![1]).toEqual({ Bz: -0.5 });
        controller.dispose();
    });

    it('dispose 摘掉手柄标记并恢复相机控制', () => {
        const canvas = makeCanvas();
        const camera = makeCamera();
        const controls = { enabled: false, update: vi.fn() };
        const object = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
        const controller = new StageInteractionController(
            { canvas, camera, controls, params: () => ({}) },
            { onEdit: () => {}, onPick: () => {}, onHover: () => {} }
        );
        controller.setHandles([{ id: 'a', object, param: 'x', plane: 'xy', toValue: p => p.x }], []);
        expect(object.userData['__physvisHandle']).toBeTruthy();
        controller.dispose();
        expect(object.userData['__physvisHandle']).toBeUndefined();
        expect(controls.enabled).toBe(true);
    });
});
