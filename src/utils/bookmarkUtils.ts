import type { BlogArticle } from '../types';
import api from '../services/api';

const STORAGE_KEY = 'rail_tracker_saved_stories';

export const getSavedArticleSlugs = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const isArticleSaved = (slug: string): boolean => {
  const list = getSavedArticleSlugs();
  return list.includes(slug);
};

export const syncBookmarksFromCloud = async (): Promise<string[]> => {
  const token = localStorage.getItem('accessToken');
  if (!token) return getSavedArticleSlugs();
  try {
    const res: any = await api.get('/api/v1/user/bookmarks');
    const items: Array<{ slug: string; articleJson?: string }> = Array.isArray(res?.data) ? res.data : [];
    const slugs = items.map((i) => i.slug).filter(Boolean);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slugs));
    for (const item of items) {
      if (item.slug && item.articleJson) {
        localStorage.setItem(`rail_story_${item.slug}`, item.articleJson);
      }
    }
    return slugs;
  } catch {
    return getSavedArticleSlugs();
  }
};

export const toggleSaveArticle = (article: BlogArticle): boolean => {
  try {
    const list = getSavedArticleSlugs();
    const exists = list.includes(article.slug);
    const updated = exists ? list.filter((s) => s !== article.slug) : [article.slug, ...list];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

    // Cache full article locally for offline reading
    const articleStorageKey = `rail_story_${article.slug}`;
    const serialized = JSON.stringify(article);
    if (exists) {
      localStorage.removeItem(articleStorageKey);
    } else {
      localStorage.setItem(articleStorageKey, serialized);
    }

    // Mirror to PostgreSQL for signed-in users (guests remain purely local)
    if (localStorage.getItem('accessToken')) {
      if (exists) {
        api.delete(`/api/v1/user/bookmarks/${encodeURIComponent(article.slug)}`).catch(() => {});
      } else {
        api
          .put(`/api/v1/user/bookmarks/${encodeURIComponent(article.slug)}`, { articleJson: serialized })
          .catch(() => {});
      }
    }

    return !exists;
  } catch (err) {
    console.warn('Failed to update saved stories:', err);
    return false;
  }
};

export const getOfflineCachedArticle = (slug: string): BlogArticle | null => {
  try {
    const raw = localStorage.getItem(`rail_story_${slug}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
