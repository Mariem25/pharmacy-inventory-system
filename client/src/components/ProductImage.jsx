// The picture of a medicine box, or a neutral placeholder when the
// product has no picture yet (or the file cannot be loaded).
//
//   <ProductImage product={product} size="card" />   catalog card
//   <ProductImage product={product} size="large" />  product page
//   <ProductImage product={product} size="thumb" />  small, in tables
import { useState } from 'react';
import { Pill } from 'lucide-react';
import { t } from '../i18n';

export function ProductImage({ product, size = 'card' }) {
  const [failed, setFailed] = useState(false);
  const name = `${product.name} ${product.dosage}`;

  if (!product.image_url || failed) {
    return (
      <div className={`product-image product-image-${size} product-image-empty`} role="img" aria-label={t('No picture for {name}', { name })}>
        <Pill size={size === 'thumb' ? 16 : 28} aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className={`product-image product-image-${size}`}>
      <img src={product.image_url} alt={name} loading="lazy" onError={() => setFailed(true)} />
    </div>
  );
}
