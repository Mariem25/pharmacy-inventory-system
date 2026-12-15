// Reviews on the customer side:
//   <Stars rating={4} />          stars shown as text, with a label for screen readers
//   <OrderReview order={order} /> in My orders: the form, or the review already left
//   <PublicReviews />             on Pharmacy info: the latest visible reviews
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { Alert, Button } from './ui';
import { TextAreaField } from './Field';
import { t } from '../i18n';

export function Stars({ rating }) {
  return (
    <span className="stars" role="img" aria-label={t('{rating} out of 5 stars', { rating })}>
      {'★'.repeat(rating)}
      <span style={{ opacity: 0.35 }}>{'★'.repeat(5 - rating)}</span>
    </span>
  );
}

// A completed or delivered order can be reviewed once.
export function OrderReview({ order, onSaved }) {
  const dispatch = useDispatch();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (order.review_rating) {
    return (
      <div className="stack" style={{ gap: 4 }}>
        <div className="row-wrap">
          <span className="caption">{t('Your review')}</span>
          <Stars rating={order.review_rating} />
        </div>
        {order.review_comment && <p>{order.review_comment}</p>}
        {order.review_reply && <div className="review-reply">{t('The pharmacy replied: {reply}', { reply: order.review_reply })}</div>}
      </div>
    );
  }
  if (!['completed', 'delivered'].includes(order.status)) return null;
  if (!open) {
    return (
      <div>
        <Button onClick={() => setOpen(true)}>{t('Rate this order')}</Button>
      </div>
    );
  }

  async function submit(event) {
    event.preventDefault();
    if (!rating) {
      setError(t('Choose from 1 to 5 stars.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.post(`/orders/${order.id}/review`, { rating, comment });
      dispatch(showToast(t('Thank you for your review.')));
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {error && <Alert type="error">{error}</Alert>}
      <fieldset className="field">
        <legend className="field-label">{t('Your rating')}</legend>
        <div className="star-input">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={n <= rating}
              aria-label={t('{rating} out of 5 stars', { rating: n })}
              onClick={() => setRating(n)}
            >
              ★
            </button>
          ))}
        </div>
      </fieldset>
      <TextAreaField
        label={t('Comment (optional)')}
        rows={3}
        maxLength={1000}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />
      <div className="row">
        <Button onClick={() => setOpen(false)}>{t('Cancel')}</Button>
        <Button type="submit" variant="primary" loading={busy}>{t('Send review')}</Button>
      </div>
    </form>
  );
}

export function PublicReviews() {
  const { data } = useApi(() => api.get('/pharmacy/reviews'), []);
  if (!data || data.review_count === 0) return null;
  return (
    <section className="card card-lg stack">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <h2 className="section-title" style={{ margin: 0 }}>{t('What customers say')}</h2>
        <span>
          <Stars rating={Math.round(data.average_rating)} />{' '}
          {t('{rating} / 5 from {count} reviews', { rating: data.average_rating.toFixed(1), count: data.review_count })}
        </span>
      </div>
      {data.reviews.map((review) => (
        <article key={review.id} className="stack" style={{ gap: 4 }}>
          <div className="row-wrap">
            <Stars rating={review.rating} />
            <strong>{review.author}</strong>
            <span className="caption">{review.created_at}</span>
          </div>
          <p>{review.comment}</p>
          {review.reply && <div className="review-reply">{t('The pharmacy replied: {reply}', { reply: review.reply })}</div>}
        </article>
      ))}
    </section>
  );
}
