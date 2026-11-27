import { useEffect } from 'react';
import { color, LOGO_MARK } from '@ck/shared/app';
import { Wordmark } from './Logo';

const LAYERS = 14;
const DEPTH = 26;

/** Web: the NAppSplash CSS animation (real 3D with preserve-3d), played once. Styles live in public/index.html. */
export function Splash({ onDone }: { onDone: () => void }) {
  const reduced =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    const t = setTimeout(onDone, reduced ? 0 : 3000);
    return () => clearTimeout(t);
  }, [onDone, reduced]);
  if (reduced) return null;
  const layers = [];
  for (let i = LAYERS - 1; i >= 0; i--) {
    const z = -(i / (LAYERS - 1)) * DEPTH;
    const fill = i === 0 || i === LAYERS - 1 ? color.ink : i < 3 ? color.lavGhost : color.white;
    layers.push(
      <svg
        key={i}
        className="L"
        viewBox={LOGO_MARK.viewBox}
        aria-hidden="true"
        style={{ transform: `translateZ(${z.toFixed(1)}px)` }}
      >
        <path d={LOGO_MARK.d} fill={fill} />
      </svg>,
    );
  }
  return (
    <div className="ck-splash bg T" role="img" aria-label="Codifykit">
      <span className="flash T" />
      <div className="stage">
        <div className="obj T">{layers}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <div className="word T">
          <Wordmark width={196} />
        </div>
        <span className="tag T">Every call counts.</span>
      </div>
    </div>
  );
}
