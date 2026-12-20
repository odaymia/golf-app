import { useRef, useState } from 'react';
import { blockUser, deletePost, likePost, reportPost, savePost, unlikePost, unsavePost } from '../../lib/social.js';

// What every post can do (PostCard on a post's page, FullPost in the
// full-screen feed): like, save (with the "Saved · Add to folder" toast),
// share / folder sheets, the ⋯ menu's delete, report and block.
export function usePostActions(post, meId, { onChanged, onDeleted } = {}) {
  const [liked, setLiked] = useState(post.likedByMe);
  const [likes, setLikes] = useState(post.likeCount);
  const [saved, setSaved] = useState(!!post.savedByMe);
  const [toast, setToast] = useState(false);
  const [sheet, setSheet] = useState(null); // 'share' | 'folders' | 'menu'
  const [error, setError] = useState('');
  const toastTimer = useRef(null);
  const mine = post.userId === meId;

  async function toggleLike(force) {
    const next = force ?? !liked;
    if (next === liked) return;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    try {
      if (next) await likePost(post.id);
      else await unlikePost(meId, post.id);
      onChanged?.();
    } catch (e) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
      setError(e.message);
    }
  }

  async function toggleSave() {
    const next = !saved;
    setSaved(next);
    clearTimeout(toastTimer.current);
    setToast(next);
    if (next) toastTimer.current = setTimeout(() => setToast(false), 4000);
    try {
      if (next) await savePost(post.id);
      else await unsavePost(meId, post.id);
      onChanged?.();
    } catch (e) {
      setSaved(!next);
      setToast(false);
      setError(e.message);
    }
  }

  async function remove() {
    setSheet(null);
    if (!confirm('Delete this post? This can’t be undone.')) return;
    try {
      await deletePost(post);
      onDeleted?.(post.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function block() {
    setSheet(null);
    const who = post.author.username ? `@${post.author.username}` : 'this golfer';
    if (!confirm(`Block ${who}? You won’t see each other’s posts or comments, and any follows are removed. You can unblock in Settings.`)) return;
    try {
      await blockUser(post.userId);
      onDeleted?.(post.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function report() {
    setSheet(null);
    const reason = prompt('What’s wrong with this post? (optional)');
    if (reason === null) return;
    try {
      await reportPost(post.id, reason);
      alert('Thanks. We’ll take a look.');
    } catch (e) {
      setError(e.message);
    }
  }

  // Likes are shown unless the author hides them (they still see their own).
  const showLikes = !post.hideLikes || mine;

  return {
    mine,
    liked,
    likes,
    showLikes,
    saved,
    toast,
    setToast,
    sheet,
    setSheet,
    error,
    setError,
    toggleLike,
    toggleSave,
    remove,
    block,
    report,
  };
}
