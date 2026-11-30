/**
 * Icônes peintes des marchandises (extension marchands et bâtisseurs), préparées par
 * scripts/marchandises-png.py dans design/marchandises/jeu/ : jeton en forme de maison, fond transparent.
 */
import type { Good } from "../engine";
import vin from "../../design/marchandises/jeu/vin.webp";
import ble from "../../design/marchandises/jeu/ble.webp";
import tissu from "../../design/marchandises/jeu/tissu.webp";

export const GOOD_ART: Record<Good, string> = { vin, ble, tissu };
