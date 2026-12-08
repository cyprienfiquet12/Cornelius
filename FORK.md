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
| Reconnaissance des visages | `face-recognition` |
| Google Photos (écran de veille) | `google-photos` |

La liste se trouve dans [`shared/fork.ts`](shared/fork.ts) : pour réafficher une fonction, retirez sa ligne.

Restent : la conversation vocale, la météo, Home Assistant, les alarmes et rappels, le lecteur audio, l’écran de veille (peintures), les satellites et les modules externes, dont **Poubelles** et **Météo libre** (Open-Meteo, sans jeton) à installer depuis **Installer des modules**.

### Panneau « Maison » sur le miroir

Courbes et état des appareils Home Assistant, affichés en permanence sur le miroir :

- **Courbes** (4 au plus) pour les capteurs chiffrés : température, humidité, CO₂, consommation… sur 6, 12, 24 ou 48 heures, avec la valeur actuelle, le minimum et le maximum.
- **Pastilles** (12 au plus) pour le reste : lumières, prises, portes et fenêtres, serrures, volets, thermostats… avec leur état en mots (« Allumée · 63 % », « Ouvert », « Verrouillée »).

Réglage : **Administration → Affichage du miroir → Panneau Maison**, une fois Home Assistant connecté (Modules → Home Assistant). En paysage, le panneau occupe la colonne de droite ; en portrait, il passe sous l’orbe. Il laisse la place aux cartes d’une conversation.

L’historique est lu dans Home Assistant (`history/history_during_period`), relu toutes les 15 minutes et complété en direct par les changements d’état.

## Fichiers propres au fork

- `shared/fork.ts` : liste des fonctions masquées.
- `shared/home-panel.ts`, `server/home-panel.ts` : données et serveur du panneau Maison (table `fork_home_panel`).
- `web/components/HomePanel.tsx`, `web/components/HomePanel.css` : affichage sur le miroir.
- `web/components/admin/HomePanelSettings.tsx` : réglages dans l’administration.
- `tests/home-panel.test.ts` : tests du panneau et du masquage.

Les autres fichiers ne changent qu’à quelques lignes, marquées « Fork ».

## Reprendre les mises à jour officielles

```sh
git remote add upstream https://github.com/lfpoulain/Cornelius.git
git fetch upstream
git merge upstream/main
```

## Prochaines étapes

1. Converser avec un modèle local via **Localive** (Voix et modèles → fournisseur OpenAI → serveur compatible, `http://127.0.0.1:8787/v1`), en commençant par Qwen3-4B-Instruct.
2. Adapter Localive à macOS (transcription, routeur d’outils).
