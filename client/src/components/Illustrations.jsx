// Small drawings for the storefront's empty states (DESIGN.md, Storefront
// style, "Empty states"): 2px outlines in `slate` over one flat tint shape.
// Drawn here in SVG: no stock images, no photos of people, no emoji.
//
//   <EmptyState illustration="cart" message="..." />
//
// The drawings are decorative (aria-hidden): the sentence beside them says it all.

const STROKE = {
  fill: 'none',
  stroke: 'var(--slate)',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

// One flat tint shape behind each drawing.
const Backdrop = ({ tint }) => <ellipse cx="60" cy="56" rx="46" ry="36" fill={`var(--tint-${tint}-bg)`} />;

const DRAWINGS = {
  // An empty basket.
  cart: (
    <>
      <Backdrop tint="sky" />
      <path {...STROKE} d="M28 40h64l-8 34H36z" />
      <path {...STROKE} d="M44 40l10-18M76 40L66 22" />
      <path {...STROKE} d="M48 52v12M60 52v12M72 52v12" />
      <path {...STROKE} d="M20 82h80" />
    </>
  ),
  // A clipboard with empty lines.
  orders: (
    <>
      <Backdrop tint="mint" />
      <rect {...STROKE} x="38" y="22" width="44" height="58" rx="5" />
      <rect {...STROKE} x="50" y="16" width="20" height="10" rx="3" />
      <path {...STROKE} d="M48 42h24M48 54h24M48 66h14" />
    </>
  ),
  // A calendar with a repeat arrow.
  repeat: (
    <>
      <Backdrop tint="lavender" />
      <rect {...STROKE} x="30" y="26" width="52" height="48" rx="5" />
      <path {...STROKE} d="M30 38h52M42 20v12M70 20v12" />
      <path {...STROKE} d="M84 60a14 14 0 1 1-4-10" />
      <path {...STROKE} d="M82 42v9h-9" />
    </>
  ),
  // A magnifier over a pill box.
  search: (
    <>
      <Backdrop tint="peach" />
      <rect {...STROKE} x="26" y="40" width="40" height="30" rx="4" />
      <path {...STROKE} d="M26 50h40M40 58h12M46 52v12" />
      <circle {...STROKE} cx="76" cy="40" r="13" />
      <path {...STROKE} d="M85 49l11 11" />
    </>
  ),
  // An empty shelf.
  shelf: (
    <>
      <Backdrop tint="yellow" />
      <path {...STROKE} d="M24 46h72M24 74h72M30 46v28M90 46v28" />
      <rect {...STROKE} x="38" y="30" width="12" height="16" rx="2" />
      <path {...STROKE} d="M58 64h10a4 4 0 0 1 0 8H58a4 4 0 0 1 0-8z" />
    </>
  ),
};

export function Illustration({ name }) {
  const drawing = DRAWINGS[name];
  if (!drawing) return null;
  return (
    <svg className="illustration" width="120" height="96" viewBox="0 0 120 96" aria-hidden="true" focusable="false">
      {drawing}
    </svg>
  );
}
