import { useEffect, useRef, useState } from 'react';
import { createPost, videoPickLimit } from '../../lib/social.js';
import { getInstructor } from '../../lib/instructors.js';
import { Seg } from '../controls.jsx';
import { courseTag, MAX_MEDIA } from '../../lib/socialFormat.js';
import { progressLabel, videoPreview } from '../../lib/upload.js';
import { listCourses } from '../../lib/storage.js';
import CourseSearch from '../CourseSearch.jsx';
import { FeedIcon } from './FeedIcons.jsx';
import { MentionInput } from './Mentions.jsx';
import TagPeople from './TagPeople.jsx';

// Share photos/videos with a caption and an optional course tag.
export default function NewPost({ meId, onPosted, onCancel }) {
  const [files, setFiles] = useState([]); // { file, url, kind, tags: [{ person, x, y }] }
  const [tagging, setTagging] = useState(false);
  const [caption, setCaption] = useState('');
  const [course, setCourse] = useState(null);
  const [saved, setSaved] = useState([]);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [teaches, setTeaches] = useState(false);
  const [audience, setAudience] = useState('public');
  const input = useRef(null);

  useEffect(() => {
    getInstructor(meId)
      .then((d) => setTeaches(!!d?.instructor.active))
      .catch(() => {});
  }, [meId]);

  useEffect(() => {
    listCourses()
      .then(setSaved)
      .catch(() => {});
  }, []);

  // Free the preview URLs when leaving.
  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  function addFiles(list) {
    setError('');
    const picked = [...list].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
    const limit = videoPickLimit();
    const big = picked.find((f) => f.type.startsWith('video/') && f.size > limit);
    if (big) setError(`“${big.name}” is over ${Math.round(limit / 1024 / 1024)} MB. Trim it to a shorter clip.`);
    const ok = picked.filter((f) => f !== big);
    setFiles((prev) =>
      [...prev, ...ok.map((file) => ({ file, url: URL.createObjectURL(file), kind: file.type.startsWith('video/') ? 'video' : 'image' }))].slice(
        0,
        MAX_MEDIA,
      ),
    );
  }

  function removeFile(i) {
    setFiles((prev) => {
      URL.revokeObjectURL(prev[i].url);
      return prev.filter((_, j) => j !== i);
    });
  }

  async function share() {
    if (!files.length && !caption.trim()) return setError('Add a photo, a video or some words.');
    setError('');
    setProgress({ fraction: 0, stage: files.length ? 'uploading' : 'saving', files: [] });
    try {
      const { tagsSaved } = await createPost({
        userId: meId,
        caption,
        course: courseTag(course),
        files: files.map((f) => f.file),
        tags: files.map((f) => (f.tags ?? []).map((t) => ({ userId: t.person.id, x: t.x, y: t.y }))),
        audience: teaches ? audience : 'public',
        onProgress: setProgress,
      });
      if (!tagsSaved) alert('Your post is up, but the people tagged in the photos couldn’t be saved.');
      onPosted();
    } catch (e) {
      setError(e.message);
      setProgress(null);
    }
  }

  const busy = progress != null;
  const photos = files.filter((f) => f.kind === 'image').map((f) => ({ key: f.url, url: f.url, tags: f.tags }));
  const tagged = photos.flatMap((p) => p.tags ?? []).length;
  return (
    <div className="screen">
      <div className="topbar">
        <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <h1>New post</h1>
        <button className="btn btn-ghost" onClick={share} disabled={busy}>
          Share
        </button>
      </div>

      <section className="card">
        <input
          ref={input}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {files.length === 0 ? (
          <button className="pick-media" onClick={() => input.current.click()} disabled={busy}>
            <span className="pick-icon">＋</span>
            <strong>Add photos or videos</strong>
            <span className="muted">Up to {MAX_MEDIA}. Long videos are shrunk to send faster.</span>
          </button>
        ) : (
          <div className="new-media">
            {files.map((f, i) => (
              <div key={f.url} className="new-thumb">
                {f.kind === 'video' ? <video src={videoPreview(f.url)} muted playsInline preload="metadata" /> : <img src={f.url} alt="" />}
                {f.kind === 'video' && <span className="grid-badge">▶</span>}
                {busy && progress.files[i] != null && (
                  <span className={`thumb-progress${progress.files[i] >= 1 ? ' done' : ''}`} style={{ '--done': `${Math.round(progress.files[i] * 100)}%` }}>
                    {progress.files[i] >= 1 ? '✓' : `${Math.floor(progress.files[i] * 100)}%`}
                  </span>
                )}
                <button className="thumb-remove" onClick={() => removeFile(i)} disabled={busy} aria-label="Remove">
                  ✕
                </button>
              </div>
            ))}
            {files.length < MAX_MEDIA && (
              <button className="new-thumb add-more" onClick={() => input.current.click()} disabled={busy} aria-label="Add more">
                ＋
              </button>
            )}
          </div>
        )}
        {photos.length > 0 && (
          <button className="tag-people" onClick={() => setTagging(true)} disabled={busy}>
            <FeedIcon name="people" size={21} />
            <span>Tag people</span>
            <em>{tagged ? `${tagged} tagged` : ''} ›</em>
          </button>
        )}
        {tagging && photos.length > 0 && (
          <TagPeople
            photos={photos}
            meId={meId}
            onChange={(key, tags) => setFiles((prev) => prev.map((f) => (f.url === key ? { ...f, tags } : f)))}
            onClose={() => setTagging(false)}
          />
        )}
        <div className="field">
          <label htmlFor="post-caption">Caption</label>
          <MentionInput
            multiline
            id="post-caption"
            meId={meId}
            className="caption-input"
            value={caption}
            onChange={setCaption}
            placeholder="How was the round? @ to tag someone"
            maxLength={2200}
            rows={3}
            disabled={busy}
          />
        </div>
      </section>

      <section className="card">
        <h3>Tag a course</h3>
        {course ? (
          <div className="tagged">
            <div>
              <strong>{course.name}</strong>
              <span className="muted">{course.place}</span>
            </div>
            <button className="btn btn-ghost btn-small" onClick={() => setCourse(null)} disabled={busy}>
              Remove
            </button>
          </div>
        ) : (
          <>
            <CourseSearch onPick={({ course: c }) => setCourse(c)} />
            {saved.length > 0 && (
              <div className="chips">
                {saved.slice(0, 6).map((c) => (
                  <button key={c.id} className="chip" onClick={() => setCourse(c)}>
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            <p className="hint">Tagged posts show up on the course&apos;s page, so golfers can see current conditions.</p>
          </>
        )}
      </section>

      {teaches && (
        <section className="card">
          <h3>Who can see it</h3>
          <Seg
            value={audience}
            options={[
              ['public', 'Everyone'],
              ['subscribers', 'Subscribers only'],
            ]}
            onChange={setAudience}
          />
          {audience === 'subscribers' && (
            <p className="hint">Only your subscribers can see the photos and videos. Everyone else sees a locked tile and your tiers.</p>
          )}
        </section>
      )}

      {error && <div className="card error-box">{error}</div>}
      {busy && files.length > 0 && (
        <div className="post-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(progress.fraction * 100)}>
          <span style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
        </div>
      )}
      <button className="btn btn-primary btn-xl" onClick={share} disabled={busy}>
        {busy ? progressLabel(progress) : 'Share'}
      </button>
    </div>
  );
}
