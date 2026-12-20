import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteOpenReview, instructorRating, instructorReviews, listMyReviews, myAccess, registerInterest, requestReview, withdrawInterest } from '../../lib/instructors.js';
import { formatPrice } from '../../lib/instructor/fees.js';
import { canBuyHere, openSubscriptionPortal, paymentsLive, paysInBrowser, startCheckout, takeAway, takeSubscribeResult } from '../../lib/instructor/payments.js';
import { timeAgo } from '../../lib/socialFormat.js';
import { ratingLine, reviewStatus } from '../../lib/instructor/reviewThread.js';
import ReviewThread from './ReviewThread.jsx';
import Avatar from '../social/Avatar.jsx';
import { Stars } from '../RoundRecap.jsx';

// The instructor part of a profile: who they are, their tiers, and (for
// subscribers) swing reviews. `data` is { instructor, tiers }.
export default function InstructorCard({ data, userId, meId, mine, nav, name = 'Your instructor' }) {
  const { instructor, tiers } = data;
  const [access, setAccess] = useState(null);
  const [sheet, setSheet] = useState(null); // 'subscribe' | 'reviews'
  const [note, setNote] = useState('');
  const [rating, setRating] = useState(null);
  const [said, setSaid] = useState([]); // golfers' ratings with notes
  const live = tiers.filter((t) => t.active);
  // Paid Subscribe only once payments are on (or test mode on this phone)
  // and the instructor's Stripe account can take payments.
  // iPhone outside the US App Store can't link out to paying (canBuyHere).
  const canPay = paymentsLive() && instructor.payoutsReady && canBuyHere();

  const load = useCallback(() => {
    if (mine) return Promise.resolve(null);
    return myAccess(userId, meId)
      .then((a) => {
        setAccess(a);
        return a;
      })
      .catch(() => setAccess({ subscription: null, interested: false, reviewsLeft: 0 }));
  }, [userId, meId, mine]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    instructorRating(userId).then((r) => {
      setRating(r);
      if (r?.count) instructorReviews(userId, 50).then(setSaid);
    });
  }, [userId]);

  // Back from Stripe: Stripe tells our server a moment later, so check
  // again for up to half a minute. 'done' = back from Checkout on this page;
  // 'away' = the phone app sent them to pay in the browser and they're back.
  const watching = useRef(null);
  const watch = useCallback(
    (mode) => {
      clearInterval(watching.current);
      setNote(mode === 'done' ? 'Payment received. Turning on your subscription…' : 'Checking for your subscription…');
      let tries = 0;
      watching.current = setInterval(async () => {
        tries += 1;
        const a = await load();
        if (a?.subscription?.source === 'stripe') {
          setNote(a.subscription.cancelAtPeriodEnd ? 'Your subscription is set to end.' : 'You’re subscribed.');
          clearInterval(watching.current);
        } else if (tries >= 15) {
          setNote(
            mode === 'done'
              ? 'Your payment went through. Your subscription will show here shortly.'
              : 'No subscription has come through yet. If you just paid, reopen this page in a minute.',
          );
          clearInterval(watching.current);
        }
      }, 2000);
    },
    [load],
  );
  useEffect(() => () => clearInterval(watching.current), []);
  useEffect(() => {
    if (mine) return;
    const result = takeSubscribeResult(userId);
    if (result === 'cancel') setNote('No payment was taken.');
    if (result === 'done') watch('done');
  }, [userId, mine, watch]);
  // Phone app: paying (or managing) happens in the browser; look again on return.
  useEffect(() => {
    if (mine || !paysInBrowser()) return undefined;
    const onShow = () => {
      if (document.visibilityState === 'visible' && takeAway(userId)) watch('away');
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [userId, mine, watch]);

  async function manage() {
    setNote('');
    try {
      await openSubscriptionPortal(userId);
    } catch (e) {
      setNote(e.message);
    }
  }

  const sub = access?.subscription;
  const subTier = sub && tiers.find((t) => t.id === sub.tierId);
  const lowest = live.length ? Math.min(...live.map((t) => t.priceCents)) : null;

  return (
    <section className="card instructor-card">
      <div className="instructor-badge-row">
        <span className={`instructor-badge ${instructor.verified ? 'verified' : ''}`}>{instructor.verified ? 'Verified instructor' : 'Instructor'}</span>
        {ratingLine(rating) && <span className="instructor-rating">{ratingLine(rating)}</span>}
      </div>
      {instructor.headline && <h3 className="instructor-headline">{instructor.headline}</h3>}
      {instructor.credentials && <p className="muted small">{instructor.credentials}</p>}
      {instructor.specialties.length > 0 && (
        <div className="chips">
          {instructor.specialties.map((s) => (
            <span key={s} className="chip static">
              {s}
            </span>
          ))}
        </div>
      )}
      {instructor.lessonInfo && <p className="lesson-info">{instructor.lessonInfo}</p>}
      {said.length > 0 && <GolfersSay list={said} rating={rating} onAll={() => setSheet('said')} nav={nav} />}

      {mine ? (
        <div className="row2">
          <button className="btn btn-primary" onClick={() => nav('studio')}>
            Instructor studio
          </button>
          <button className="btn btn-ghost outline" onClick={() => nav('teach')}>
            Edit page
          </button>
        </div>
      ) : sub ? (
        <div className="stack">
          <p className="subscribed-line">
            Subscribed{subTier ? ` · ${subTier.name}` : ''}
            {sub.source === 'comp' ? ' (free access)' : ''}
          </p>
          {sub.source === 'stripe' && sub.currentPeriodEnd && (
            <p className="muted small">
              {sub.cancelAtPeriodEnd ? 'Ends' : 'Renews'} {new Date(sub.currentPeriodEnd).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </p>
          )}
          {(subTier?.reviewsPerMonth ?? 0) > 0 && (
            <button className="btn btn-primary" onClick={() => setSheet('reviews')}>
              Swing reviews · {access.reviewsLeft} left this month
            </button>
          )}
          {sub.source === 'stripe' && canBuyHere() && (
            <button className="btn btn-ghost outline" onClick={manage}>
              Manage subscription
            </button>
          )}
        </div>
      ) : (
        live.length > 0 && (
          <button className="btn btn-primary full" onClick={() => setSheet('subscribe')}>
            {access?.interested && !canPay ? 'You’ll be notified · See tiers' : `Subscribe · from ${formatPrice(lowest)}/mo`}
          </button>
        )
      )}
      {note && <p className="share-status">{note}</p>}

      {sheet === 'subscribe' && (
        <SubscribeSheet
          instructorId={userId}
          meId={meId}
          tiers={live}
          access={access}
          canPay={canPay}
          onClose={() => setSheet(null)}
          onChanged={load}
        />
      )}
      {sheet === 'said' && (
        <div className="sheet-backdrop" onClick={() => setSheet(null)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Swing review ratings" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2>{ratingLine(rating) || 'Reviews'}</h2>
              <button className="btn btn-ghost" onClick={() => setSheet(null)}>
                Close
              </button>
            </div>
            <ul className="said-list">
              {said.map((r) => (
                <SaidRow key={r.id} r={r} nav={nav} />
              ))}
            </ul>
          </div>
        </div>
      )}
      {sheet === 'reviews' && (
        <ReviewsSheet instructorId={userId} name={name} meId={meId} left={access.reviewsLeft} onClose={() => setSheet(null)} onChanged={load} />
      )}
    </section>
  );
}

function SubscribeSheet({ instructorId, meId, tiers, access, canPay, onClose, onChanged }) {
  const [tierId, setTierId] = useState(access?.interestTierId ?? tiers[0]?.id);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function go() {
    setBusy(true);
    setMsg('');
    try {
      if (canPay) {
        await startCheckout(tiers.find((t) => t.id === tierId)); // leaves for Stripe
        if (paysInBrowser()) onClose(); // phone app: the browser opened on top
        return;
      }
      await registerInterest(instructorId, tierId);
      setMsg('You’re on the list. We’ll let you know when subscriptions open.');
      onChanged();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelInterest() {
    try {
      await withdrawInterest(instructorId, meId);
      onChanged();
      onClose();
    } catch (e) {
      setMsg(e.message);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Subscribe" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Subscribe</h2>
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <ul className="tier-pick">
          {tiers.map((t) => (
            <li key={t.id}>
              <button className={tierId === t.id ? 'on' : ''} onClick={() => setTierId(t.id)} aria-pressed={tierId === t.id}>
                <span className="tier-top">
                  <strong>{t.name}</strong>
                  <strong>
                    {formatPrice(t.priceCents)}
                    <small>/mo</small>
                  </strong>
                </span>
                {t.perks && <span className="tier-perks">{t.perks}</span>}
                {t.reviewsPerMonth > 0 && (
                  <span className="tier-perks">
                    {t.reviewsPerMonth} swing review{t.reviewsPerMonth === 1 ? '' : 's'} a month
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
        {canPay ? (
          <p className="muted small center">Monthly, on Stripe&apos;s secure checkout. Cancel anytime from this page.</p>
        ) : (
          <p className="muted small center">Paid subscriptions open soon. Tap below and we&apos;ll notify you.</p>
        )}
        <button className="btn btn-primary btn-xl full" disabled={busy || !tierId} onClick={go}>
          {canPay ? (busy ? 'Opening checkout…' : 'Continue to payment') : access?.interested ? 'Update my choice' : 'Notify me'}
        </button>
        {access?.interested && !canPay && (
          <button className="link center-link" onClick={cancelInterest}>
            Don&apos;t notify me
          </button>
        )}
        {msg && <p className="share-status">{msg}</p>}
      </div>
    </div>
  );
}

// Subscriber: send a swing video, see answers.
function ReviewsSheet({ instructorId, name, meId, left, onClose, onChanged }) {
  const [list, setList] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const input = useRef(null);

  const load = useCallback(() => {
    listMyReviews(instructorId, meId)
      .then(setList)
      .catch((e) => {
        setError(e.message);
        setList([]);
      });
  }, [instructorId, meId]);
  useEffect(load, [load]);

  async function send() {
    setError('');
    try {
      await requestReview({ instructorId, meId, file, note, onProgress: setProgress });
      setFile(null);
      setNote('');
      load();
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setProgress('');
    }
  }

  async function remove(r) {
    if (!confirm('Take back this swing video? It hasn’t been answered yet.')) return;
    try {
      await deleteOpenReview(r);
      load();
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Swing reviews" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Swing reviews</h2>
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {left > 0 ? (
          <section className="review-new">
            <input ref={input} type="file" accept="video/*" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <button className="btn btn-ghost outline full" onClick={() => input.current?.click()}>
              {file ? file.name : 'Choose a swing video'}
            </button>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="What should they look at? (e.g. slicing my driver)" />
            <button className="btn btn-primary full" disabled={!file || !!progress} onClick={send}>
              {progress || `Send for review (${left} left this month)`}
            </button>
          </section>
        ) : (
          <p className="muted">You&apos;ve used this month&apos;s swing reviews. More next month.</p>
        )}
        {error && <p className="search-error">{error}</p>}
        <h3>Your reviews</h3>
        {list === null && <p className="muted">Loading…</p>}
        {list?.length === 0 && <p className="muted">None yet.</p>}
        <ul className="review-list">
          {(list ?? []).map((r) => (
            <li key={r.id} className="card">
              <div className="review-head" onClick={() => setOpenId((x) => (x === r.id ? null : r.id))}>
                <span>
                  <strong>Sent {timeAgo(r.createdAt)}</strong>
                  <em>{reviewStatus(r, 'student')}</em>
                </span>
              </div>
              {openId === r.id ? (
                <>
                  <ReviewThread review={r} meId={meId} otherName={name} onChanged={() => { load(); onChanged(); }} />
                  {r.status === 'open' && r.lastFrom == null && (
                    <button className="link small-link" onClick={() => remove(r)}>
                      Take back
                    </button>
                  )}
                </>
              ) : (
                r.note && <p className="muted small">“{r.note}”</p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// What golfers said about their swing reviews: the newest few, then "See all".
function GolfersSay({ list, rating, onAll, nav }) {
  const withNotes = list.filter((r) => r.note);
  const shown = (withNotes.length ? withNotes : list).slice(0, 2);
  return (
    <div className="golfers-say">
      <h4>
        What golfers say <span className="muted">· {ratingLine(rating)}</span>
      </h4>
      <ul className="said-list">
        {shown.map((r) => (
          <SaidRow key={r.id} r={r} nav={nav} />
        ))}
      </ul>
      {list.length > shown.length && (
        <button className="link small-link" onClick={onAll}>
          See all {list.length} reviews
        </button>
      )}
    </div>
  );
}

function SaidRow({ r, nav }) {
  const name = r.golfer.displayName || r.golfer.username || 'Golfer';
  return (
    <li className="said-row">
      <button className="said-who" onClick={() => nav?.('user', { userId: r.golfer.id })}>
        <Avatar profile={r.golfer} size={28} />
        <strong>{name}</strong>
      </button>
      <span className="said-meta">
        <Stars value={r.rating} size="small" /> {r.ratedAt ? timeAgo(r.ratedAt) : ''}
      </span>
      {r.note && <p>{r.note}</p>}
    </li>
  );
}
