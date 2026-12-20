import { useState } from 'react';
import FullFeed from './FullFeed.jsx';
import { FeedIcon } from './FeedIcons.jsx';
import { useStatusBar } from './useStatusBar.js';

// A profile's (or course's, or saved) posts full screen, opened at the post
// tapped in the grid: swipe up and down for the rest; Back returns to the
// grid where it was.
export default function PostList({ posts: initial, startId, title, meId, nav, back }) {
  const [posts, setPosts] = useState(initial);
  const [at, setAt] = useState(startId);
  useStatusBar(true);

  // Leaving for comments or a profile and coming back reopens the same post.
  const go = (name, p) => nav(name, p, { startId: at });

  const top = (
    <header className="ff-top ff-top-list">
      <div className="ff-bar">
        <button className="ff-top-btn hd-back" onClick={back} aria-label="Back">
          <FeedIcon name="back" size={28} stroke={2.2} />
        </button>
        <h1 className="ff-title">{title || 'Posts'}</h1>
        <span className="ff-top-btn" aria-hidden="true" />
      </div>
    </header>
  );

  return (
    <div className="screen feed-screen ff-screen">
      {posts.length === 0 ? (
        <div className="ff ff-empty-wrap">
          {top}
          <div className="ff-empty">
            <p>No posts.</p>
          </div>
        </div>
      ) : (
        <FullFeed
          posts={posts}
          startId={at}
          meId={meId}
          nav={go}
          top={top}
          onActive={(_, p) => p && setAt(p.id)}
          onDeleted={(id) => setPosts((list) => list.filter((x) => x.id !== id))}
        />
      )}
    </div>
  );
}
