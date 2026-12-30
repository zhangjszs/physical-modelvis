import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { recordedSourceBoundary } from './build/recorded-source-boundary';

export default defineConfig({
    base: process.env.VITE_BASE_PATH ?? '/',
    plugins: [react(), recordedSourceBoundary(resolve(__dirname, 'src/scientific/fixtures/syntheticPendulum.ts'))],
    resolve: {
        alias: {
            '@': resolve(__dirname, 'src')
        }
    },
    server: {
        port: 3000
    },
    build: {
        // 最重的 3 个 chunk (physics / charts / three) 均为懒加载, 不出现在首屏;
        // 此阈值只过滤"懒 chunk 体积"噪音, 首屏体积由 chunks 依赖图保证
        chunkSizeWarningLimit: 600,
        rollupOptions: {
            output: {
                manualChunks(id: string) {
                    // React 核心生态 — 变化频率低，长期缓存
                    if (
                        id.includes('node_modules/react-dom') ||
                        id.includes('node_modules/react/') ||
                        id.includes('node_modules/scheduler')
                    ) {
                        return 'vendor-react';
                    }
                    // 图表生态: WP06 起 GraphPanel 与分析工作台两个懒 chunk 共用 recharts，
                    // 默认分包会落到以入口模块命名的 LineChart-<hash> 抖动 chunk；
                    // 显式独立成 vendor-recharts，仍只被懒组件引用，不进入首屏。
                    if (
                        id.includes('node_modules/recharts') ||
                        id.includes('node_modules/d3-') ||
                        id.includes('node_modules/victory-vendor') ||
                        id.includes('node_modules/react-smooth')
                    ) {
                        return 'vendor-recharts';
                    }
                    // Three.js 3D 实验引擎 — 仅被 lazy 的 EquipmentStage 引用，独立 chunk 避免拖累首屏
                    if (id.includes('node_modules/three')) {
                        return 'vendor-three';
                    }
                    // physical-modelvis 前端状态管理 — 被首屏引用, 与物理引擎解耦
                    if (id.includes('node_modules/zustand')) {
                        return 'vendor-state';
                    }
                    // physics-core 物理引擎 — 只被懒加载的场景/渲染链引用, 独立 chunk 不拖累首屏
                    if (id.includes('physics-core')) {
                        // WP07 增量 3: 自由实验台的引擎层 (experiment/) 首个前端消费者是懒加载的
                        // FreeLab；单独成 chunk 有两个好处 —— 123 个既有场景的 vendor-physics
                        // 体积不因新功能被推高，且实验层独立缓存（改实验台不让主引擎包失效）。
                        if (id.includes('/experiment/')) return 'vendor-experiment';
                        return 'vendor-physics';
                    }
                    // WP04 统一板书布局/视觉语言 — 所有 2D 场景共享，独立 chunk 控制 SimulationCanvas 体积
                    if (
                        id.includes('/src/rendering/boardLayout') ||
                        id.includes('/src/rendering/boardKit') ||
                        id.includes('/src/rendering/circularMotionScenes')
                    ) {
                        return 'vendor-board';
                    }
                    // WP04 力学场景（含抛体/自由落体/碰撞/弹簧）独立于 SimulationCanvas 主 chunk
                    if (id.includes('/src/rendering/chapter1Scenes')) {
                        return 'scene-mechanics';
                    }
                }
            }
        }
    }
});
