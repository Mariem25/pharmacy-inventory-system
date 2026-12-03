// The pharmacy's mark (DESIGN.md, Storefront style, "Identity"): a teal
// square with a white cross and a small five-petal jasmine flower at its
// centre. Drawn here, so it is ours: not the logo of a real pharmacy.
//
//   <PharmacyLogo />                 mark + name
//   <PharmacyLogo size={40} />       bigger mark
//   <PharmacyLogo showName={false} /> mark only (decorative)

export const PHARMACY_NAME = 'Pharmacie du Jasmin';

// inverse: white square and teal cross, for a teal background (the home page's first screen).
export function LogoMark({ size = 28, inverse = false }) {
  // Five petals around the centre, 72 degrees apart.
  const petals = [0, 72, 144, 216, 288];
  const square = inverse ? '#ffffff' : 'var(--primary)';
  const cross = inverse ? 'var(--primary)' : '#ffffff';
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill={square} />
      <path d="M12.5 6.5h7v6h6v7h-6v6h-7v-6h-6v-7h6z" fill={cross} />
      <g transform="translate(16 16)" fill={square}>
        {petals.map((angle) => (
          <ellipse key={angle} cx="0" cy="-2.6" rx="1.45" ry="2.3" transform={`rotate(${angle})`} />
        ))}
      </g>
      <circle cx="16" cy="16" r="1.1" fill={cross} />
    </svg>
  );
}

export function PharmacyLogo({ size = 28, showName = true, name = PHARMACY_NAME }) {
  return (
    <span className="pharmacy-logo">
      <LogoMark size={size} />
      {showName && <span className="pharmacy-logo-name">{name}</span>}
    </span>
  );
}
