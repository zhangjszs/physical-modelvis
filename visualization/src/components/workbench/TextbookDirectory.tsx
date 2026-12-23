import { useState, useMemo } from 'react';
import { useSimulationStore } from '../../store/simulationStore';
import { SCENE_CATEGORIES } from '../../scenes/categories';
import { CLASSROOM_SCRIPTS } from '../../scenes/classroomScripts';

const FEATURED_SCRIPT_IDS = Object.keys(CLASSROOM_SCRIPTS);

const SHORTCUTS_KEY = 'physvis.directory.shortcuts.v1';
const RECENT_LIMIT = 5;

type DirectoryShortcuts = { favorites: string[]; recent: string[] };

function readShortcuts(): DirectoryShortcuts {
    const ids = (value: unknown) =>
        Array.isArray(value)
            ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length <= 100))].slice(0, 256)
            : [];
    try {
        const saved = JSON.parse(
            window.localStorage.getItem(SHORTCUTS_KEY) ?? '{}'
        ) as Partial<DirectoryShortcuts> | null;
        return { favorites: ids(saved?.favorites), recent: ids(saved?.recent).slice(0, RECENT_LIMIT) };
    } catch {
        return { favorites: [], recent: [] };
    }
}

/** 教材实验目录侧栏：支持全局模糊搜索 + 章节分类树 */
export function TextbookDirectory({ onSelect }: { onSelect?: () => void } = {}) {
    const currentScene = useSimulationStore(s => s.currentScene);
    const setScene = useSimulationStore(s => s.setScene);
    const scenes = useSimulationStore(s => s.scenes);
    const sceneMap = useMemo(() => new Map(scenes.map(s => [s.id, s.name])), [scenes]);
    const [query, setQuery] = useState('');
    const [shortcuts, setShortcuts] = useState(readShortcuts);

    const saveShortcuts = (next: DirectoryShortcuts) => {
        setShortcuts(next);
        try {
            // A mobile selection closes and unmounts the drawer in the same batch.
            window.localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(next));
        } catch {
            // Private or storage-restricted contexts can still browse during this visit.
        }
    };

    const chooseScene = (id: string) => {
        setScene(id);
        saveShortcuts({
            ...shortcuts,
            recent: [id, ...shortcuts.recent.filter(entry => entry !== id)].slice(0, RECENT_LIMIT)
        });
        onSelect?.();
    };
    const favorite = shortcuts.favorites.includes(currentScene);
    const toggleFavorite = () => {
        if (!sceneMap.has(currentScene)) return;
        saveShortcuts({
            ...shortcuts,
            favorites: favorite
                ? shortcuts.favorites.filter(id => id !== currentScene)
                : [currentScene, ...shortcuts.favorites]
        });
    };

    const shortcutGroup = (label: string, entries: string[]) => {
        const visibleIds = entries.filter(id => sceneMap.has(id));
        if (visibleIds.length === 0) return null;
        return (
            <details className="directory-shortcut-group" open>
                <summary>
                    {label}（{visibleIds.length}）
                </summary>
                <div className="directory-scenes">
                    {visibleIds.map(id => (
                        <button
                            key={id}
                            type="button"
                            aria-current={id === currentScene ? 'true' : undefined}
                            className={`directory-scene ${id === currentScene ? 'active' : ''}`}
                            onClick={() => chooseScene(id)}
                        >
                            {sceneMap.get(id)}
                        </button>
                    ))}
                </div>
            </details>
        );
    };

    const searchResults = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        return scenes.filter(s => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
    }, [query, scenes]);

    return (
        <nav className="textbook-directory" aria-label="教材实验目录">
            <div className="directory-header">
                <div className="directory-eyebrow">教材目录</div>
                <div className="directory-title-row">
                    <h2>选择实验</h2>
                    <button
                        type="button"
                        className="btn btn-sm directory-favorite"
                        aria-label="收藏当前实验"
                        aria-pressed={favorite}
                        disabled={!sceneMap.has(currentScene)}
                        onClick={toggleFavorite}
                    >
                        {favorite ? '★ 已收藏' : '☆ 收藏'}
                    </button>
                </div>
            </div>

            {/* 快速搜索栏 */}
            <div className="directory-search-box">
                <span className="search-icon">🔍</span>
                <input
                    type="text"
                    className="directory-search-input"
                    aria-label="搜索实验"
                    placeholder={scenes.length ? `搜索 ${scenes.length} 个实验…` : '搜索实验…'}
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                />
                {query && (
                    <button
                        type="button"
                        className="search-clear-btn"
                        onClick={() => setQuery('')}
                        aria-label="清空搜索"
                    >
                        ✕
                    </button>
                )}
            </div>

            <div className="directory-list">
                {query.trim() ? (
                    <div className="search-results-group">
                        <div className="search-results-meta" role="status">
                            找到 <strong>{searchResults.length}</strong> 个相关实验
                        </div>
                        {searchResults.length === 0 ? (
                            <div className="search-empty">未匹配到相关实验</div>
                        ) : (
                            <div className="directory-scenes">
                                {searchResults.map(s => {
                                    const isActive = s.id === currentScene;
                                    const hasScript = Boolean(CLASSROOM_SCRIPTS[s.id]);
                                    return (
                                        <button
                                            key={s.id}
                                            className={`directory-scene ${isActive ? 'active' : ''}`}
                                            type="button"
                                            aria-current={isActive ? 'true' : undefined}
                                            onClick={() => chooseScene(s.id)}
                                        >
                                            <span>{s.name}</span>
                                            {hasScript && <span className="badge-script">精讲</span>}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    <>
                        {shortcutGroup('收藏实验', shortcuts.favorites)}
                        {shortcutGroup('最近实验', shortcuts.recent)}
                        {/* 🌟 核心精讲课置顶推荐 */}
                        <details className="featured-details" open={FEATURED_SCRIPT_IDS.includes(currentScene)}>
                            <summary className="featured-summary">
                                🌟 高中核心精讲 ({FEATURED_SCRIPT_IDS.length} 节)
                            </summary>
                            <div className="directory-scenes">
                                {FEATURED_SCRIPT_IDS.map(id => {
                                    const isActive = id === currentScene;
                                    return (
                                        <button
                                            key={id}
                                            className={`directory-scene ${isActive ? 'active' : ''}`}
                                            type="button"
                                            aria-current={isActive ? 'true' : undefined}
                                            onClick={() => chooseScene(id)}
                                        >
                                            <span>{sceneMap.get(id) ?? id}</span>
                                            <span className="badge-script">精讲</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </details>

                        {/* 教材全册分类目录 */}
                        {SCENE_CATEGORIES.map(category => (
                            <details key={category.label} open={category.ids.includes(currentScene)}>
                                <summary>{category.label}</summary>
                                <div className="directory-scenes">
                                    {category.ids.map(id => {
                                        const isActive = id === currentScene;
                                        const hasScript = Boolean(CLASSROOM_SCRIPTS[id]);
                                        return (
                                            <button
                                                key={id}
                                                className={`directory-scene ${isActive ? 'active' : ''}`}
                                                type="button"
                                                aria-current={isActive ? 'true' : undefined}
                                                onClick={() => chooseScene(id)}
                                            >
                                                <span>{sceneMap.get(id) ?? id}</span>
                                                {hasScript && <span className="badge-script">精讲</span>}
                                            </button>
                                        );
                                    })}
                                </div>
                            </details>
                        ))}
                    </>
                )}
            </div>
        </nav>
    );
}
