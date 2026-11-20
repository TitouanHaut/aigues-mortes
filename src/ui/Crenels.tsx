/** Frise de créneaux : le seul ornement (DESIGN.md). */
export function Crenels({ width = 120 }: { width?: number }) {
  const n = Math.floor((width - 6) / 12);
  let d = "M0 10V4";
  for (let i = 0; i < n; i++) d += "h6V0h6V4";
  d += `h${width - 12 * n}V10z`;
  return (
    <svg className="crenels" width={width} height="10" viewBox={`0 0 ${width} 10`} aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  );
}
