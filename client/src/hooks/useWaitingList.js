// The customer's waiting list ("Notify me when available").
//
//   const waitingList = useWaitingList();
//   waitingList.isWaiting(product.id)  -> true if already asked for this product
//   waitingList.join(product)          -> asks the server, then refreshes
//
// Staff have no waiting list, so for them nothing is loaded.
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { api } from '../api/client';
import { showToast } from '../store/toastSlice';
import { useApi } from './useApi';
import { t } from '../i18n';

export function useWaitingList() {
  const dispatch = useDispatch();
  const isCustomer = useSelector((state) => state.auth.user.role === 'customer');
  const { data, reload } = useApi(
    () => (isCustomer ? api.get('/waiting-list/mine') : Promise.resolve({ entries: [] })),
    [isCustomer]
  );
  const [joiningId, setJoiningId] = useState(null); // product being added right now

  const entries = data?.entries || [];
  // "Waiting" means still waiting for stock; an entry that is back in stock no longer blocks the button.
  const isWaiting = (productId) => entries.some((entry) => entry.product_id === productId && entry.status === 'waiting');

  async function join(product) {
    setJoiningId(product.id);
    try {
      await api.post('/waiting-list', { product_id: product.id });
      dispatch(showToast(t('We will call you when {product} is back in stock.', { product: `${product.name} ${product.dosage}` })));
    } catch (err) {
      dispatch(showToast(err.message, 'error'));
    } finally {
      setJoiningId(null);
      reload();
    }
  }

  return { entries, isWaiting, join, joiningId };
}
