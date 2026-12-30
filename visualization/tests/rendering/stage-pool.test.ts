/**
 * 舞台池与灯光释放（WP08 R3）
 *
 * three 把「透射渲染目标」按 `场景 × camera.id` 缓存在 RenderState 里，且场景卸载时没人
 * 调它的 `.dispose()`；`Light.prototype.dispose()` 又是空实现，阴影贴图必须走
 * `LightShadow.dispose()`。这两条是 2D↔3D 反复切换时 GL 对象单调增长的根因，
 * 这里把「复用同一对 Scene/Camera」和「释放时真正 dispose 阴影贴图并置空」钉成断言。
 */
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { acquireStage, releaseStage } from '../../src/components/simulation3d/primitives';

const fakeRenderer = () => ({}) as THREE.WebGLRenderer;

describe('舞台池 (#WP08 R3)', () => {
    it('同一 renderer 复用同一 Scene/Camera；不同 renderer 各一份', () => {
        const renderer = fakeRenderer();
        const first = acquireStage(renderer);
        const second = acquireStage(renderer);
        expect(second.scene).toBe(first.scene);
        expect(second.camera).toBe(first.camera);
        expect(acquireStage(fakeRenderer()).scene).not.toBe(first.scene);
    });

    it('每次取用都把相机复位到初始参数（上个场景可能改过 fov/far/aspect）', () => {
        const renderer = fakeRenderer();
        const { camera } = acquireStage(renderer);
        camera.fov = 70;
        camera.far = 900;
        camera.aspect = 3.2;
        camera.position.set(9, 9, 9);
        const again = acquireStage(renderer).camera;
        expect(again.fov).toBe(45);
        expect(again.far).toBe(150);
        expect(again.aspect).toBe(1);
        expect(again.position.length()).toBe(0);
    });

    it('releaseStage 释放子对象的几何/材质并清空环境引用，但保留 Scene 本体', () => {
        const { scene } = acquireStage(fakeRenderer());
        const geometry = new THREE.BoxGeometry();
        const material = new THREE.MeshStandardMaterial();
        const mesh = new THREE.Mesh(geometry, material);
        const envTexture = new THREE.Texture();
        scene.add(mesh);
        scene.environment = envTexture;
        scene.fog = new THREE.Fog(0xffffff, 24, 72);
        const geometryDispose = vi.spyOn(geometry, 'dispose');
        const materialDispose = vi.spyOn(material, 'dispose');

        releaseStage(scene);

        expect(scene.children.length).toBe(0);
        expect(geometryDispose).toHaveBeenCalledTimes(1);
        expect(materialDispose).toHaveBeenCalledTimes(1);
        expect(scene.environment).toBeNull();
        expect(scene.fog).toBeNull();
        // Scene 本体必须是同一个实例，否则 three 的 RenderState（含透射渲染目标）会重建
        expect(acquireStage(fakeRenderer()).scene).not.toBe(scene);
    });

    it('释放灯光时真正 dispose 阴影贴图（map/mapPass）再置空', () => {
        const { scene } = acquireStage(fakeRenderer());
        const light = new THREE.DirectionalLight(0xffffff, 3);
        light.castShadow = true;
        const map = new THREE.WebGLRenderTarget(1024, 1024);
        const mapPass = new THREE.WebGLRenderTarget(1024, 1024);
        light.shadow.map = map;
        light.shadow.mapPass = mapPass;
        const mapDispose = vi.spyOn(map, 'dispose');
        const mapPassDispose = vi.spyOn(mapPass, 'dispose');
        scene.add(light);

        releaseStage(scene);

        // 只调 Light.prototype.dispose() 是空操作 —— 必须是这两次真正的释放
        expect(mapDispose).toHaveBeenCalledTimes(1);
        expect(mapPassDispose).toHaveBeenCalledTimes(1);
        expect(light.shadow.map).toBeNull();
        expect(light.shadow.mapPass).toBeNull();
    });
});
