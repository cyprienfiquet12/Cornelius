/**
 * Version allégée de ce fork : les fonctions listées ici sont masquées, pas supprimées.
 *
 * Le code d’origine reste en place, pour pouvoir reprendre les mises à jour du dépôt officiel
 * sans conflits. Une fonction masquée disparaît de l’administration et ses outils ne sont plus
 * proposés au modèle de conversation : un petit modèle local choisit mieux parmi peu d’outils.
 *
 * Pour réafficher une fonction, la retirer de cette liste.
 */
export const hiddenFeatures = [
  /** Prochains passages de bus et de RER (module livré `transit`). */
  'transit',
  /** Module livré `ragator`. */
  'ragator',
  /** Génération d’images, sur l’ordinateur ou avec OpenAI. */
  'image-generation',
  /** Envoi d’images et de messages par e-mail. */
  'mail',
  /** Vision locale : décrire ce que montre la caméra. */
  'vision',
  /** Agents Hermes. */
  'agents',
  /** Souvenirs de chaque personne, extraits par le modèle après chaque conversation. */
  'memory',
  /** Photos Google sur l’écran de veille. */
  'google-photos',
] as const;

export type HiddenFeature = (typeof hiddenFeatures)[number];

const hidden = new Set<string>(hiddenFeatures);

/** Vrai si la fonction (ou le module livré de cet identifiant) est masquée dans ce fork. */
export function isHidden(feature: HiddenFeature | (string & {})): boolean {
  return hidden.has(feature);
}

/**
 * Informations permanentes du foyer (poubelles, météo…) affichées sans arrêt, comme le panneau
 * Maison, même quand personne n’est devant le miroir. Celles d’une personne restent réservées
 * à sa présence. À false : comportement d’origine, rien sans quelqu’un devant le miroir
 * (les tests d’origine le remettent ainsi).
 */
export const forkOptions = { ambientAlwaysShown: true };
