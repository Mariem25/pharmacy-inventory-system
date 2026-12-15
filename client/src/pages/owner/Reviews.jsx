// /owner/reviews — average rating over time, the star distribution, and the
// list of reviews with filters. The owner can reply in public or hide an
// abusive review (hidden reviews stay in the database and in the numbers).
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { showToast } from '../../store/toastSlice';
import { Badge, Button, PageHeader } from '../../components/ui';
import { EmptyState, ErrorState, SkeletonBlocks } from '../../components/States';
import { TextAreaField } from '../../components/Field';
import { Stars } from '../../components/Reviews';
import { t } from '../../i18n';
import { usePeriod, PeriodFilter, KpiCard, LineChartCard, BarChartCard } from '../../owner/kit';
import { channelLabel, keyLabel } from '../../owner/labels';

export default function Reviews() {
  const period = usePeriod();
  const [params, setParams] = useSearchParams();
  const rating = params.get('rating') || '';
  const channel = params.get('channel') || '';
  const setFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const { data, loading, error, reload } = useApi(
    () => (period.ready ? api.get('/owner/reviews', { ...period.query, rating, channel }) : Promise.resolve(null)),
    [period.key, rating, channel]
  );

  const header = (
    <PageHeader title={t('Reviews')}>
      <PeriodFilter value={period} range={data?.period} />
    </PageHeader>
  );
  if (error) return <>{header}<ErrorState error={error} onRetry={reload} /></>;
  if (loading && !data) return <>{header}<SkeletonBlocks count={3} /></>;
  if (!data) return header;
  const s = data.summary;
  const change = (a, b) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);

  return (
    <>
      {header}
      <div className="stack">
        <section className="kpi-grid">
          <KpiCard
            label={keyLabel('average_rating')}
            value={s.average_rating}
            format="rating"
            change={s.average_rating === null ? null : change(s.average_rating, s.previous_average_rating)}
          />
          <KpiCard label={keyLabel('review_count')} value={s.review_count} change={change(s.review_count, s.previous_review_count)} />
          <KpiCard label={t('Hidden')} value={s.hidden_count} context={t('Hidden from customers, still counted')} />
        </section>

        <div className="owner-grid">
          <LineChartCard title={t('Average rating per month')} data={data.monthly} x="month" y="average_rating" format="number" domain={[0, 5]} />
          <BarChartCard
            title={keyLabel('rating_distribution')}
            data={data.distribution}
            x="rating"
            y="count"
            format="number"
            xFormat={(stars) => t('{stars} stars', { stars })}
          />
        </div>

        <div className="toolbar">
          <h2 className="chart-title" style={{ margin: 0 }}>{t('Reviews in this period')}</h2>
          <div className="row-wrap">
            <select className="input input-small" aria-label={keyLabel('stars')} value={rating} onChange={(e) => setFilter('rating', e.target.value)}>
              <option value="">{t('All ratings')}</option>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{t('{stars} stars', { stars: n })}</option>)}
            </select>
            <select className="input input-small" aria-label={keyLabel('channel')} value={channel} onChange={(e) => setFilter('channel', e.target.value)}>
              <option value="">{t('All channels')}</option>
              <option value="pickup">{channelLabel('pickup')}</option>
              <option value="delivery">{channelLabel('delivery')}</option>
            </select>
          </div>
        </div>
        {data.reviews.length === 0 ? (
          <EmptyState message={t('No reviews match these filters.')} />
        ) : (
          data.reviews.map((review) => <ReviewCard key={review.id} review={review} onChange={reload} />)
        )}
      </div>
    </>
  );
}

function ReviewCard({ review, onChange }) {
  const dispatch = useDispatch();
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(review.reply || '');
  const [busy, setBusy] = useState(false);

  async function run(action, message) {
    setBusy(true);
    try {
      await action();
      dispatch(showToast(message));
      setReplying(false);
      onChange();
    } catch (err) {
      dispatch(showToast(err.message, 'error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={`card ${review.is_hidden ? 'review-hidden' : ''}`}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row-wrap">
          <Stars rating={review.rating} />
          <strong>{review.customer_name}</strong>
          <span className="caption">{review.created_at}</span>
          <span className="caption">{t('Order #{id}', { id: review.order_id })} · {channelLabel(review.channel)}</span>
          {review.is_hidden && <Badge color="gray">{t('Hidden')}</Badge>}
        </div>
        <div className="row">
          <Button small onClick={() => setReplying(!replying)}>{review.reply ? t('Edit reply') : t('Reply')}</Button>
          <Button
            small
            loading={busy && !replying}
            onClick={() =>
              run(
                () => api.put(`/owner/reviews/${review.id}/hidden`, { hidden: !review.is_hidden }),
                review.is_hidden ? t('The review is visible again.') : t('The review is hidden.')
              )
            }
          >
            {review.is_hidden ? t('Show') : t('Hide')}
          </Button>
        </div>
      </div>
      {review.comment ? <p style={{ marginTop: 8 }}>{review.comment}</p> : <p className="caption" style={{ marginTop: 8 }}>{t('No comment.')}</p>}
      {review.reply && !replying && <div className="review-reply">{t('Your reply: {reply}', { reply: review.reply })}</div>}
      {replying && (
        <form
          className="stack"
          style={{ marginTop: 8 }}
          onSubmit={(event) => {
            event.preventDefault();
            run(() => api.put(`/owner/reviews/${review.id}/reply`, { reply }), t('Reply saved.'));
          }}
        >
          <TextAreaField
            label={t('Public reply')}
            help={t('Customers see it under the review. Leave empty to remove it.')}
            value={reply}
            maxLength={1000}
            onChange={(event) => setReply(event.target.value)}
          />
          <div className="row">
            <Button onClick={() => setReplying(false)}>{t('Cancel')}</Button>
            <Button type="submit" variant="primary" loading={busy}>{t('Save reply')}</Button>
          </div>
        </form>
      )}
    </article>
  );
}
