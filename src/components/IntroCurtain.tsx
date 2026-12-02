/**
 * One-second opening curtain: the DL monogram rises, an orange rule draws,
 * then the charcoal panel lifts to reveal the site.
 * Pure CSS (see globals.css). Plays once per browser session: the inline
 * script in layout.tsx sets data-intro="seen" on <html> for later loads.
 */
export default function IntroCurtain() {
  return (
    <div className="intro-curtain no-print" aria-hidden="true">
      <div className="intro-mark">
        <span className="intro-letters font-serif">
          <span>
            <span className="text-burnt-orange">D</span>L
          </span>
        </span>
        <span className="intro-rule" />
      </div>
    </div>
  );
}
