// The post action icons (like, comment, send, save), drawn for golf: a heart
// and a speech bubble with golf-ball dimples, a paper plane leaving a tee,
// and a flag on a pin to save. `on` fills them the app's pine green (liked / saved).
import { useId } from 'react';

const HEART = 'M16 27.5S3.4 20.2 3 11.8C2.8 7.6 5.6 4.5 9.4 4.5c2.9 0 5 1.7 6.6 4 1.6-2.3 3.7-4 6.6-4 3.8 0 6.6 3.1 6.4 7.3C28.6 20.2 16 27.5 16 27.5z';
const BUBBLE = 'M12.14 24.92A11.5 11.5 0 1 0 7.04 20.25L4.6 28.4z';

// Little arcs like a golf ball's dimples, in offset rows, cut to the shape.
function Dimples({ id, shape, box }) {
  const [x0, y0, x1, y1] = box;
  const arcs = [];
  for (let row = 0, y = y0; y <= y1; row++, y += 4.1)
    for (let x = x0 + (row % 2 ? 2.3 : 0); x <= x1; x += 4.6) arcs.push(`M${(x - 1.25).toFixed(1)} ${(y + 0.6).toFixed(1)}q1.25-1.6 2.5 0`);
  return (
    <>
      <clipPath id={id}>
        <path d={shape} />
      </clipPath>
      <path className="dimples" d={arcs.join('')} clipPath={`url(#${id})`} />
    </>
  );
}

function Frame({ on, children, className }) {
  return (
    <svg className={`post-icon ${className} ${on ? 'on' : ''}`} viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      {children}
    </svg>
  );
}

export function LikeIcon({ on = false }) {
  const id = useId();
  return (
    <Frame on={on} className="pi-like">
      <path className="body" d={HEART} />
      <Dimples id={`d${id}`} shape={HEART} box={[7, 9, 26, 24]} />
      <path className="edge" d={HEART} />
    </Frame>
  );
}

export function CommentIcon({ on = false }) {
  const id = useId();
  return (
    <Frame on={on} className="pi-comment">
      <path className="body" d={BUBBLE} />
      <Dimples id={`d${id}`} shape={BUBBLE} box={[8.5, 7, 27, 24]} />
      <path className="edge" d={BUBBLE} />
    </Frame>
  );
}

export function SendIcon({ on = false }) {
  return (
    <Frame on={on} className="pi-send">
      <path className="lines" d="M1.5 14h5M3 18h4.5M1.5 22h5" />
      <path className="body edge" d="M10 19.5h6.5l-2.3 2.6V29h-1.9v-6.9z" />
      <path className="body edge" d="M30 2.5 8.5 11l8.6 4zM30 2.5 17.1 15l4.4 8.6z" />
    </Frame>
  );
}

export function SaveIcon({ on = false }) {
  return (
    <Frame on={on} className="pi-save">
      <path className="body edge" d="M10 5h15l-4 4.6 4 4.6H10z" />
      <path className="edge" d="M10 4v23.5" />
      <path className="edge base" d="M6.5 28.2h7" />
    </Frame>
  );
}
