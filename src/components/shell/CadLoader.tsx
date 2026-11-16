import s from './cadLoader.module.css';

/**
 * Loading indicator drawn like a part being modelled, on a loop: a sketch rectangle is traced
 * (blue while under-defined, as Onshape shows it), a hole is added, a dimension appears, the
 * lines turn black once "fully defined", and the profile is extruded. With reduced motion the
 * finished drawing is shown, still.
 */
export function CadLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className={s.wrap} role="status" aria-live="polite">
      <svg className={s.svg} viewBox="0 0 132 92" width="172" height="120" aria-hidden="true">
        {/* extrusion: the visible part of the back face, and the edges joining it to the sketch
            (the rest of the back face is hidden behind the profile, so it is not drawn) */}
        <g className={s.extrude}>
          <path d="M36 26 V10 H108 V54 H92" pathLength={1} />
          <path d="M20 26 L36 10 M92 26 L108 10 M92 70 L108 54" pathLength={1} />
        </g>
        {/* the sketch profile and its hole */}
        <rect className={s.sketch} x="20" y="26" width="72" height="44" pathLength={1} />
        <circle className={s.hole} cx="40" cy="48" r="8" pathLength={1} />
        {/* a dimension under the profile */}
        <g className={s.dimension}>
          <path d="M20 74 V84 M92 74 V84" />
          <path d="M22 81 H47 M65 81 H90" />
          <path d="M20 81 l6 -2.2 v4.4 Z M92 81 l-6 -2.2 v4.4 Z" className={s.arrow} />
          <text x="56" y="84" textAnchor="middle">
            72
          </text>
        </g>
      </svg>
      <span className={s.label}>{label}</span>
    </div>
  );
}

/** Small inline version for busy buttons: a sketch rectangle being traced. */
export function SketchSpinner() {
  return (
    <svg className={s.mini} viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
      <rect className={s.miniGuide} x="1.5" y="2.5" width="11" height="9" />
      <rect className={s.miniTrace} x="1.5" y="2.5" width="11" height="9" pathLength={1} />
    </svg>
  );
}
