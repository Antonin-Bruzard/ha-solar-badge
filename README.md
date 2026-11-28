# Solar Badge pour Home-Assistant

## Fonctionnalités

Permet d'afficher les informations liées a la production solaire dans un badge.

- État de consommation
  - GRID dès qu'une partie de l'énergie est importé depuis le réseau.
  - AUTO dès que la production solaire et/ou la batterie permet l'auto-alimentation.
  - EXP  dès qu'une surproduction est détectée que que de l'énergie est revoyée dans le réseau.
- Consommation depuis le réseau
  - Valeure positive si de l'énergie est importée depuis le réseaux
  - Valeure négative si de l'énergie est exportée sur le réseaux
- Consommation solaire
- État de charge ou de décharge de la batterie et suivi de la consommation.
  - Vert si la batterie se charge, la valeur est positive
  - Rouge si la batterie se décharge, la valeur est négative
- Pourcentage de charge de la batterie
  - Rouge si < 40%
  - Organge si > 40%
  - Vert si > 80%
## Aperçu

**GRID**
<img width="274" height="78" alt="image" src="https://github.com/user-attachments/assets/b873176e-425a-4f93-a2bb-6437575c708b" />

**AUTO**
<img width="419" height="61" alt="image" src="https://github.com/user-attachments/assets/1b01ad52-373e-4fde-b643-d1722daa79c7" />

**EXPORT**
<img width="422" height="69" alt="image" src="https://github.com/user-attachments/assets/94fc1a34-56f4-4ae3-bf33-4cff061fed87" />

**CHARGE BATTERIE**
<img width="351" height="65" alt="image" src="https://github.com/user-attachments/assets/569330c8-f64e-43a2-af57-68cf39376433" />

**DÉCHARGE BATTERIE**
<img width="350" height="67" alt="image" src="https://github.com/user-attachments/assets/adae925f-4bf8-459e-9e84-e51d5b46569f" />


## Installation

### Installation via HACS

**Ajouter le dépôt**

<img width="333" height="287" alt="image" src="https://github.com/user-attachments/assets/c7a13d86-9135-498b-8551-aad61bf5a847" />
<br>
Ajouter un "Dépôts personnalisés":

- Dépôt: `https://github.com/guillian77/ha-solar-badge`
- Type: Tableau de bord

**Télécharger**

Recherche `Solar Badge`.
<img width="1749" height="292" alt="image" src="https://github.com/user-attachments/assets/cb64a83b-09d2-4395-be8e-82acc5f9158b" />
<br>

Télécharger l'intégration.
<img width="1020" height="634" alt="image" src="https://github.com/user-attachments/assets/88835b7e-426f-4d22-a6ea-fc1278a3f356" />

### Installation Manuelle

1. Copier le répertoire `solar-badge` dans le répertoire: `config/www`.
2. "Modifier le tableau de bord" > "Gérer les ressources" > "Ajouter une ressource"
3. "Module Javascript"
4. Ajouter l'URL ci-dessous:
```
/local/solar-badge/solar-badge.js
```

## Configurations

> ℹ️ Les entités concernant la batterie sont optionelles.

```yaml
type: custom:ha-solar-badge
global_power: sensor.global_power
home_power: sensor.home_power # Optionnel
solar_power: sensor.solar_power
battery_power: sensor.battery_power # Optionnel
battery_level: sensor.battery_level # Optionnel
threshold: 60 # Défaut: 50 - Optionnel
battery_power_inversion: false # Défaut: false - Optionnel
```

### `global_power`

Puissance instantannée en Watt du réseau électrique public.

### `home_power`

Puissance instantannée représentant le consommation de la maison.

### `solar_power`

Puissance instantannée en Watt de la production solaire.

### `battery_power`

Puissance instantannée en Watt provenant de la batterie.

> NOTE: Puissance négative ou positive selon charge ou décharge.

### `battery_level`

Représentation en pourcentage de la charge de la batterie.

### `threshold`

Seuil de marge permettant de considérer l'installation en AUTO consommation.

Exemple 1:
```yaml
global_power: sensor.global_power
threshold: 60 # Défaut: 50 - Optionnel
```

`global_power = 59` alors état AUTO consommation.
`global_power = 61` alors état GRID, utilisation du réseau public.

Exemple 2:
```yaml
global_power: sensor.global_power
threshold: 0 # Défaut: 50 - Optionnel
```
`global_power = 0` alors état AUTO consommation.
`global_power = 1` alors état GRID, utilisation du réseau public.

### `battery_power_inversion`

Utile dans le cas où la puissance de votre batterie est inversée.

Par défaut, `battery_power_inversion` est a `false`.

**FALSE**
Puissance négative: décharge de la batterie.
Puissance positive: charge de la batterie.

**TRUE**
Puissance négative: charge de la batterie.
Puissance positive: décharge de la batterie.

## Carte

La carte `ha-solar-card` affiche les mêmes mesures que le badge, dans un format compact.

- Une seule ligne : l'état de consommation, puis les mesures.
  - Les pastilles passent à la ligne selon la place disponible.
- État de consommation en couleur : GRID, AUTO ou EXP, affiché selon [`state_style`](#state_style).
  - Titre affiché avant l'état, si `title` est défini.
  - Gris si `global_power` est indisponible.
- Une pastille (icône et valeur) par mesure configurée : Réseau, Maison, Solaire, Batterie (W), Batterie (%).
  - Le nom de la mesure n'est pas affiché : il apparaît au survol de la pastille.
  - Les mesures non configurées sont masquées.
  - Les pastilles Solaire et Batterie (W) restent visibles à 0 W, mais grisées.
  - Une entité indisponible affiche `—` dans une pastille grisée.
  - Les couleurs de la batterie sont les mêmes que sur le badge.
- Un clic sur une pastille de mesure ouvre le détail de l'entité (more-info).

```yaml
type: custom:ha-solar-card
title: Solaire # Optionnel
state_style: auto # Défaut: auto - Optionnel
global_power: sensor.global_power
home_power: sensor.home_power # Optionnel
solar_power: sensor.solar_power
battery_power: sensor.battery_power # Optionnel
battery_level: sensor.battery_level # Optionnel
threshold: 60 # Défaut: 50 - Optionnel
battery_power_inversion: false # Défaut: false - Optionnel
```

Les clés sont celles du badge (voir [Configurations](#configurations)). Seules les clés `title` et `state_style` sont propres à la carte.

### `state_style`

Affichage de l'état de consommation sur la carte.

| Valeur | Rendu |
|---|---|
| `auto` (défaut) | Pastille, puis liseré quand la carte fait 360 px de large ou moins. |
| `pill` | Toujours la pastille. |
| `border` | Toujours le liseré. |

- **Pastille** : pastille teintée avec l'icône d'état et le libellé `GRID`, `AUTO` ou `EXP`.
- **Liseré** : la bordure gauche de la carte prend la couleur de l'état, sans libellé.

Couleurs : rouge pour GRID, vert pour AUTO, orange pour EXP. Gris si `global_power` (Réseau) est indisponible.

## Éditeur visuel

Le badge et la carte se configurent depuis l'interface de Home-Assistant, sans écrire de YAML.

1. "Modifier le tableau de bord" > "Ajouter une carte" ou "Ajouter un badge".
2. Rechercher `Solar Card` ou `Solar Badge`.
3. Vérifier les entités proposées, puis compléter les champs.

L'éditeur propose les mêmes options que le YAML. Le champ "Titre" et l'option `state_style` (Auto, Pastille ou Liseré) n'apparaissent que dans l'éditeur de la carte, pas dans celui du badge.
