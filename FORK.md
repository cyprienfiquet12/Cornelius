# Ce fork de Cornelius

Version allégée de [Cornelius](https://github.com/lfpoulain/Cornelius), le miroir des Frères Poulain, sous la même licence ([PolyForm Noncommercial 1.0.0](LICENSE)) et avec les mêmes mentions de droits d’auteur.

## Ce qui change

### Fonctions masquées

Les fonctions suivantes sont **masquées, pas supprimées** : elles disparaissent de l’administration et leurs outils ne sont plus proposés au modèle de conversation. Le code d’origine reste en place, pour pouvoir reprendre les mises à jour du dépôt officiel sans conflits.

| Fonction | Identifiant |
|---|---|
| Transports (bus, RER) | `transit` |
| Ragator | `ragator` |
| Génération d’images | `image-generation` |
| Envoi par e-mail | `mail` |
| Vision locale | `vision` |
| Agents Hermes | `agents` |
| Mémoire par personne | `memory` |
| Google Photos (écran de veille) | `google-photos` |

La liste se trouve dans [`shared/fork.ts`](shared/fork.ts) : pour réafficher une fonction, retirez sa ligne.

Restent : la conversation vocale, la météo, Home Assistant, les alarmes et rappels, le lecteur audio, l’écran de veille (peintures), les satellites et les modules externes, dont **Poubelles** et **Météo libre** (Open-Meteo, sans jeton) à installer depuis **Installer des modules**.

### Panneau « Maison » sur le miroir

Courbes et état des appareils Home Assistant, affichés en permanence sur le miroir :

- **Courbes** (4 au plus) pour les capteurs chiffrés : température, humidité, CO₂, consommation… sur 6, 12, 24 ou 48 heures, avec la valeur actuelle, le minimum et le maximum.
- **Pastilles** (12 au plus) pour le reste : lumières, prises, portes et fenêtres, serrures, volets, thermostats… avec leur état en mots (« Allumée · 63 % », « Ouvert », « Verrouillée »).

Réglage : **Administration → Affichage du miroir → Panneau Maison**, une fois Home Assistant connecté (Modules → Home Assistant). En paysage, le panneau occupe la colonne de droite ; en portrait, il passe sous l’orbe. Il laisse la place aux cartes d’une conversation.

L’historique est lu dans Home Assistant (`history/history_during_period`), relu toutes les 15 minutes et complété en direct par les changements d’état.

### Affichage permanent et paysage

- **Informations du foyer toujours affichées** (poubelles, météo, minuteurs communs), même sans personne devant le miroir ; celles d’une personne restent réservées à sa présence. Réglage `forkOptions.ambientAlwaysShown` dans [`shared/fork.ts`](shared/fork.ts).
- **Paysage** : les informations passent en colonne à gauche de l’orbe, le panneau Maison à droite. Une carte de conversation reprend la colonne de gauche le temps de la réponse.
- **Téléphone couché** : panneau Maison compact (deux colonnes dès trois courbes). Ce qui ne tient pas en entier est masqué depuis la fin, jamais coupé (`web/components/useFitItems.ts`) : les courbes et pastilles importantes vont en haut de la liste.
- Les noms des personnes détectées ne font plus remonter l’écran : le pied de page leur garde une rangée.

### Modèle local (Localive)

- La description de l’outil des réveils ne porte que la date, pas l’heure : le texte envoyé au modèle ne change plus chaque minute, et llama.cpp garde ses consignes en cache.
- Une réponse vocale de Localive (WebRTC) retient la fin de conversation jusqu’à la fin de sa lecture : elle n’est plus coupée au milieu d’une phrase.
- **Micro et haut-parleurs → Annulation d’écho du navigateur** se coupe : sous Android, elle met l’appareil en mode « appel », qui garde le son sur son haut-parleur.
- La reconnaissance des visages est réactivée.

## Fichiers propres au fork

- `shared/fork.ts` : liste des fonctions masquées.
- `shared/home-panel.ts`, `server/home-panel.ts` : données et serveur du panneau Maison (table `fork_home_panel`).
- `web/components/HomePanel.tsx`, `web/components/HomePanel.css` : affichage sur le miroir.
- `web/components/admin/HomePanelSettings.tsx` : réglages dans l’administration.
- `web/components/useFitItems.ts` : rien de coupé dans les colonnes du paysage.
- `tests/home-panel.test.ts` : tests du panneau et du masquage.

Les autres fichiers ne changent qu’à quelques lignes, marquées « Fork ».

## Reprendre les mises à jour officielles

```sh
git remote add upstream https://github.com/lfpoulain/Cornelius.git
git fetch upstream
git merge upstream/main
```

## Prochaines étapes

1. Alléger les consignes envoyées au modèle local (mémoire, bus, web encore mentionnés).
2. Localive sur Mac : `[decision] dedicated = false` dans `localive.toml` (un seul serveur, deux emplacements de cache).
