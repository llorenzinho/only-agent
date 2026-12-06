/** The launcher face. `tired`: drooping eyes, yawning mouth, floating Zzz (static with reduced motion). */
export function Robot({ tired }: { tired: boolean }) {
  return (
    <svg className={tired ? 'oa-robot oa-robot--tired' : 'oa-robot'} viewBox="0 0 64 64" aria-hidden="true">
      <line x1="32" y1="6" x2="32" y2="14" className="oa-robot__line" />
      <circle cx="32" cy="5" r="3" className="oa-robot__bulb" />
      <rect x="10" y="14" width="44" height="36" rx="10" className="oa-robot__head" />
      <rect x="5" y="26" width="5" height="12" rx="2" className="oa-robot__ear" />
      <rect x="54" y="26" width="5" height="12" rx="2" className="oa-robot__ear" />
      <g className="oa-robot__eyes">
        <ellipse cx="24" cy="30" rx="4" ry="5" />
        <ellipse cx="40" cy="30" rx="4" ry="5" />
      </g>
      {tired ? (
        <>
          <rect x="18" y="24" width="12" height="5" className="oa-robot__lid" />
          <rect x="34" y="24" width="12" height="5" className="oa-robot__lid" />
          <ellipse cx="32" cy="42" rx="4" ry="3" className="oa-robot__yawn" />
          <g className="oa-robot__zzz">
            <text x="50" y="12">z</text>
            <text x="56" y="6">Z</text>
          </g>
        </>
      ) : (
        <path d="M25 41 q7 5 14 0" className="oa-robot__smile" />
      )}
    </svg>
  );
}
