/** Les marchandises (extension marchands et bâtisseurs) en petits pictogrammes, pour les panneaux. */
import type { Good } from "../engine";

/** Petit pictogramme d'une marchandise : grappe, gerbe ou étoffe. */
export function GoodIcon({ good, size = 13 }: { good: Good; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      {good === "vin" && (
        <g fill="#7A3B8F">
          <circle cx="6" cy="7" r="3" /><circle cx="12" cy="7" r="3" /><circle cx="9" cy="11.5" r="3" /><circle cx="9" cy="16" r="2.6" />
          <path d="M9 4c1-2 3-3 5-3-1 2-3 3-5 3z" fill="#3F9A48" />
        </g>
      )}
      {good === "ble" && (
        <g fill="#C98E1E">
          <path d="M10 19V5" stroke="#8A5528" strokeWidth="1.4" />
          <ellipse cx="7.5" cy="6" rx="2" ry="3.2" transform="rotate(-25 7.5 6)" /><ellipse cx="12.5" cy="6" rx="2" ry="3.2" transform="rotate(25 12.5 6)" />
          <ellipse cx="7.5" cy="11" rx="2" ry="3.2" transform="rotate(-25 7.5 11)" /><ellipse cx="12.5" cy="11" rx="2" ry="3.2" transform="rotate(25 12.5 11)" />
          <ellipse cx="10" cy="2.8" rx="1.8" ry="2.6" />
        </g>
      )}
      {good === "tissu" && (
        <g>
          <path d="M4 11c3 4 7 1 13 6l-1-6c-4-2-7 0-10-3z" fill="#E8404A" />
          <rect x="2" y="3" width="11" height="9" fill="#2E6FB8" /><ellipse cx="13" cy="7.5" rx="2.5" ry="4.5" fill="#23558E" />
        </g>
      )}
    </svg>
  );
}
