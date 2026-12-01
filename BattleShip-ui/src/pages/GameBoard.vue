<template>
  <!-- ============================================================
    COMPOSANT PRINCIPAL : GameBoard
    Gère l'affichage du plateau de jeu (Bataille Navale).
    Deux modes : normal (1v1, FFA) et équipe (2v2, 3v3, 4v4).
    Affiche :
      - La grille du joueur (ses propres bateaux)
      - La/les grille(s) adversaire(s) cliquables
      - Le timer de tour sous forme d'anneau SVG
      - Les popups de fin de partie et de paramètres
    ============================================================ -->
  <div class="battle-page background-tactical">
    <!-- Overlay de battement de cœur : s'affiche quand des bateaux sont coulés.
         L'intensité et la vitesse augmentent proportionnellement aux pertes. -->
    <div
      v-if="lostShipsCount > 0 && !gameOver"
      class="damage-overlay"
      :style="heartbeatStyle"
    ></div>

    <!-- ========== EN-TÊTE TACTIQUE ========== -->
    <header class="tactical-header">
      <div class="header-left">
        <!-- Animation radar décorative (CSS) -->
        <div class="radar-ping"></div>
        <h1>{{ i18nStore.t("game_sector") }}</h1>
      </div>

      <div class="header-right">
        <!-- Bouton Paramètres : ouvre la modale de réglages audio -->
        <button class="btn-tactical settings" @click="goToSettings" title="Paramètres">
          <span class="btn-text">{{ i18nStore.t("game_params") }}</span>
          <span class="btn-icon">
            <!-- Icône engrenage SVG -->
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path
                d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06-.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
              />
            </svg>
          </span>
        </button>

        <!-- Bouton Abandon : envoie une requête d'élimination volontaire -->
        <button class="btn-tactical abandon" @click="abandonGame" title="Abandonner la partie">
          <span class="btn-text">{{ i18nStore.t("game_abandon") }}</span>
          <span class="btn-icon">
            <!-- Icône croix SVG -->
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </span>
        </button>
      </div>
    </header>

    <!-- ========== OVERLAY SPECTATEUR ==========
         Affiché quand le joueur est éliminé en mode équipe.
         Il reste spectateur et peut quitter la partie. -->
    <div v-if="isSpectator && !gameOver" class="spectator-overlay">
      <div class="overlay-msg">{{ i18nStore.t("game_eliminated") }}</div>
      <button class="btn-tactical abandon" @click="goHome" style="margin-top: 10px">
        <span class="btn-text">Quitter la partie</span>
        <span class="btn-icon">
          <!-- Icône sortie/déconnexion SVG -->
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </span>
      </button>
    </div>

    <!-- ============================================================
      BRANCHE MODE ÉQUIPE (2v2, 3v3, 4v4)
      Layout 3 colonnes : grille propre + alliés | timer | ennemis
    ============================================================ -->
    <main v-if="isTeamMode" class="tactical-layout team-layout">
      <!-- ========== COLONNE GAUCHE : Ma grille + panneau alliés ========== -->
      <section class="fleet-side team-left">
        <!-- Grille personnelle du joueur -->
        <div class="grid-container main-player">
          <h2 class="grid-label">
            <span class="dot"></span>{{ i18nStore.t("game_my_fleet") }}
            <!-- Bouton masquer/révéler la grille du joueur (confidentialité) -->
            <button class="btn-hide-grid" @click="isGridHidden = !isGridHidden">
              <span class="hide-label">{{
                isGridHidden ? i18nStore.t("game_reveal") : i18nStore.t("game_hide")
              }}</span>
            </button>
          </h2>

          <div class="grid-zone">
            <!-- Masque animé affiché par-dessus la grille quand elle est cachée -->
            <transition name="mask-fade">
              <div v-if="isGridHidden" class="grid-mask">
                <span class="grid-mask-icon">
                  <!-- Icône cadenas SVG -->
                  <svg
                    width="32"
                    height="32"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </span>
                <span class="grid-mask-text">{{ i18nStore.t("game_fleet_hidden") }}</span>
              </div>
            </transition>

            <!-- Grille floue quand masquée (classe conditionnelle CSS) -->
            <div class="grid-wrapper" :class="{ 'grid-blurred': isGridHidden }">
              <div class="grid-radar player-grid">
                <!-- Chaque cellule de la grille 10x10 (100 cellules) du joueur.
                     Classes CSS appliquées selon l'état :
                       ship    → cellule occupée par un bateau
                       hit     → touchée
                       miss    → tir adverse manqué
                       sunk    → bateau coulé
                       pending → tir en attente de résolution -->
                <div
                  v-for="(cell, index) in playerGrid"
                  :key="'me-' + index"
                  class="cell"
                  :class="{
                    ship: cell.shipNumber && cell.shipNumber !== 0,
                    hit: cell.status === 'hit',
                    miss: cell.status === 'miss',
                    sunk: cell.status === 'sunk',
                    pending: cell.status === 'pending',
                  }"
                ></div>
              </div>
            </div>
          </div>
        </div>

        <!-- ===== Panneau alliés collapsible =====
             Liste les grilles (en miniature) des coéquipiers.
             Affiche leur pseudo et l'état de leurs cases (hit/miss/sunk). -->
        <div class="allies-panel" v-if="allies.length > 0">
          <!-- Bouton accordéon : ouvre/ferme le panneau alliés -->
          <button class="allies-toggle" @click="showAllies = !showAllies">
            <!-- Icône groupe de personnes SVG -->
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            ALLIÉS ({{ allies.length }})
            <!-- Chevron qui pivote (CSS) selon l'état ouvert/fermé -->
            <span class="toggle-chevron" :class="{ rotated: showAllies }">▸</span>
          </button>

          <!-- Contenu animé (transition slide) du panneau alliés -->
          <transition name="allies-slide">
            <div v-if="showAllies" class="allies-container">
              <!-- Bloc miniature par allié -->
              <div v-for="ally in allies" :key="'ally-' + ally.id" class="ally-mini-block">
                <h3 class="mini-label">{{ ally.pseudo }}</h3>
                <!-- Mini-grille de l'allié en lecture seule (pas cliquable) -->
                <div class="mini-grid ally-grid">
                  <div
                    v-for="(cell, index) in ally.grid"
                    :key="'ally-cell-' + index"
                    class="cell ally-cell"
                    :class="{ hit: cell === 'hit', miss: cell === 'miss', sunk: cell === 'sunk' }"
                  ></div>
                </div>
              </div>
            </div>
          </transition>
        </div>
      </section>

      <!-- ========== COLONNE CENTRALE : Timer de tour (Mode Équipe) ==========
           Anneau SVG animé représentant le temps restant dans le tour.
           Le stroke-dashoffset est mis à jour dynamiquement via updateCircle().
           Classe 'timer-low' déclenchée sous 5 secondes pour un effet visuel d'urgence. -->
      <section class="system-status timer-container">
        <div class="timer-module">
          <svg
            class="progress-ring timer-svg"
            viewBox="0 0 100 100"
            width="100"
            height="100"
            style="overflow: visible"
          >
            <!-- Cercle de fond (toujours plein, couleur atténuée) -->
            <circle class="timer-bg" cx="50" cy="50" r="45" />
            <!-- Cercle de progression : stroke-dashoffset calculé dynamiquement -->
            <circle
              ref="timerCircle"
              class="progress-ring__circle timer-bar"
              cx="50"
              cy="50"
              r="45"
              :class="{ 'timer-low': turnTimer <= 5 }"
            />
          </svg>
          <!-- Valeur numérique du timer affichée au centre de l'anneau -->
          <div class="timer-data">
            <span class="t-value">{{ turnTimer }}s</span>
          </div>
        </div>
      </section>

      <!-- ========== COLONNE DROITE : Grilles ennemies avec onglets ========== -->
      <section class="fleet-side team-right">
        <!-- Onglets de navigation entre les ennemis
             Chaque onglet correspond à un ennemi identifié par son pseudo.
             L'onglet actif (currentOpponentIndex) est mis en évidence.
             Les onglets des joueurs éliminés reçoivent la classe 'eliminated-tab'. -->
        <div class="enemy-tabs" v-if="enemies.length > 0">
          <button
            v-for="(enemy, i) in enemies"
            :key="'tab-' + enemy.id"
            class="enemy-tab"
            :class="{
              'active-tab': currentOpponentIndex === i,
              'eliminated-tab': enemy.eliminated,
            }"
            @click="
              currentOpponentIndex = i;
              selectedCell = null;
            "
          >
            <span class="tab-dot"></span>
            <span class="tab-pseudo">{{ enemy.pseudo }}</span>
            <!-- Indicateur de ciblage actif uniquement sur l'onglet sélectionné -->
            <span v-if="currentOpponentIndex === i" class="tab-target-icon">◎</span>
          </button>
        </div>

        <!-- Grille de l'ennemi actuellement ciblé (currentEnemy) -->
        <div class="grid-container enemy-section" v-if="currentEnemy">
          <h2 class="grid-label enemy">
            <span class="dot"></span>
            <!-- Icône viseur/réticule SVG -->
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="12" cy="12" r="10" />
              <circle cx="12" cy="12" r="3" />
              <line x1="12" y1="2" x2="12" y2="5" />
              <line x1="12" y1="19" x2="12" y2="22" />
              <line x1="2" y1="12" x2="5" y2="12" />
              <line x1="19" y1="12" x2="22" y2="12" />
            </svg>
            {{ currentEnemy.pseudo }}
            <span class="target-indicator">◀ CIBLE</span>
          </h2>

          <div class="grid-wrapper target-focus is-targeted">
            <div class="grid-radar opponent-grid">
              <!-- Cellules de la grille ennemi, cliquables pour viser.
                   La classe 'selected' indique la cellule en attente de confirmation de tir.
                   Appel à selectEnemyCell() avec l'index de l'ennemi et de la cellule. -->
              <div
                v-for="(cell, index) in currentEnemy.grid"
                :key="'enemy-cell-' + index"
                class="cell clickable-cell"
                :class="{
                  hit: cell === 'hit',
                  miss: cell === 'miss',
                  sunk: cell === 'sunk',
                  selected: cell === 'selected',
                  pending: cell === 'pending',
                }"
                @click="selectEnemyCell(currentOpponentIndex, index)"
              ></div>
            </div>
          </div>

          <!-- Miniatures des autres ennemis non ciblés actuellement.
               Cliquer dessus change la cible active (currentOpponentIndex). -->
          <div class="other-enemies-row" v-if="enemies.length > 1">
            <div
              v-for="(enemy, i) in enemies"
              :key="'thumb-' + enemy.id"
              v-show="i !== currentOpponentIndex"
              class="enemy-thumb"
              @click="
                currentOpponentIndex = i;
                selectedCell = null;
              "
              :title="'Cibler ' + enemy.pseudo"
            >
              <span class="thumb-pseudo">{{ enemy.pseudo }}</span>
              <!-- Mini-grille de l'ennemi (aperçu visuel de ses cases) -->
              <div class="thumb-grid">
                <div
                  v-for="(cell, idx) in enemy.grid"
                  :key="idx"
                  class="thumb-cell"
                  :class="{ hit: cell === 'hit', miss: cell === 'miss', sunk: cell === 'sunk' }"
                ></div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- ============================================================
      BRANCHE MODE NORMAL (1v1, FFA sans équipe)
      Layout 3 colonnes : grille joueur | timer | grille adversaire
    ============================================================ -->
    <main v-else class="tactical-layout br-layout grids-wrapper">
      <!-- ========== COLONNE GAUCHE : Grille personnelle ========== -->
      <section class="fleet-side player-side grid-section player-section">
        <div class="grid-container main-player">
          <h2 class="grid-label">
            <span class="dot"></span>{{ i18nStore.t("game_my_fleet") }}
            <!-- Bouton masquer/révéler (même logique qu'en mode équipe) -->
            <button class="btn-hide-grid" @click="isGridHidden = !isGridHidden">
              <span class="hide-label">{{
                isGridHidden ? i18nStore.t("game_reveal") : i18nStore.t("game_hide")
              }}</span>
            </button>
          </h2>

          <div class="grid-zone">
            <!-- Masque cadenas (identique au mode équipe) -->
            <transition name="mask-fade">
              <div v-if="isGridHidden" class="grid-mask">
                <span class="grid-mask-icon">🔒</span>
                <span class="grid-mask-text">{{ i18nStore.t("game_fleet_hidden") }}</span>
              </div>
            </transition>

            <div class="grid-wrapper" :class="{ 'grid-blurred': isGridHidden }">
              <div class="grid-radar player-grid">
                <!-- 100 cellules de la grille joueur avec états visuels identiques au mode équipe -->
                <div
                  v-for="(cell, index) in playerGrid"
                  :key="'me-' + index"
                  class="cell"
                  :class="{
                    ship: cell.shipNumber && cell.shipNumber !== 0,
                    hit: cell.status === 'hit',
                    miss: cell.status === 'miss',
                    sunk: cell.status === 'sunk',
                    pending: cell.status === 'pending',
                  }"
                ></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- ========== COLONNE CENTRALE : Timer de tour (Mode Normal)
           Identique au timer du mode équipe. ref="timerCircle" permet
           l'accès direct au DOM pour animer le stroke-dashoffset. ========== -->
      <section class="system-status timer-container">
        <div class="timer-module">
          <svg
            class="progress-ring timer-svg"
            viewBox="0 0 100 100"
            width="100"
            height="100"
            style="overflow: visible"
          >
            <circle class="timer-bg" cx="50" cy="50" r="45" />
            <circle
              ref="timerCircle"
              class="progress-ring__circle timer-bar"
              cx="50"
              cy="50"
              r="45"
              :class="{ 'timer-low': turnTimer <= 5 }"
            />
          </svg>
          <div class="timer-data">
            <span class="t-value">{{ turnTimer }}s</span>
          </div>
        </div>
      </section>

      <!-- ========== COLONNE DROITE : Grille adversaire (Mode Normal) ========== -->
      <section class="fleet-side enemy-side grid-section opponent-section">
        <div class="grid-container">
          <h2 class="grid-label enemy">
            <span class="dot"></span> CIBLE :
            <!-- Dropdown de sélection d'adversaire en mode FFA (plusieurs joueurs).
                 Lié à currentOpponentIndex via v-model. -->
            <select
              v-if="opponents.length > 1"
              v-model="currentOpponentIndex"
              class="target-select opponent-dropdown"
            >
              <option v-for="(opp, i) in opponents" :key="opp.id" :value="i">
                {{ opp.pseudo }}
              </option>
            </select>
            <!-- En 1v1, affichage statique sans sélecteur -->
            <span v-else>ADVERSAIRE</span>
          </h2>

          <div class="grid-wrapper target-focus is-targeted">
            <div class="grid-radar opponent-grid">
              <!-- Cellules de la grille adversaire. Cliquables via selectCell(index).
                   La cellule 'selected' est celle que le joueur a choisie pour tirer. -->
              <div
                v-for="(cell, index) in currentOpponent.grid"
                :key="'opp-cell-' + index"
                class="cell clickable-cell"
                :class="{
                  hit: cell === 'hit',
                  miss: cell === 'miss',
                  sunk: cell === 'sunk',
                  selected: cell === 'selected',
                  pending: cell === 'pending',
                }"
                @click="selectCell(index)"
              ></div>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- ============================================================
      POPUP DE FIN DE PARTIE
      Affichée via endPopup (booléen).
      Contient : icône de résultat, message, récompenses (gold/XP),
      barre de progression XP, et bouton retour à l'accueil.
    ============================================================ -->
    <transition name="hud-fade">
      <div v-if="endPopup" class="hud-overlay popup-overlay">
        <div class="hud-popup popup-content" :class="popupResultClass">
          <!-- Ligne décorative lumineuse en haut du popup -->
          <div class="glow-line"></div>

          <!-- Bandeau résultat : icône + titre (Victoire / Défaite / Égalité / Abandon) -->
          <header class="popup-result-banner">
            <span class="popup-result-icon">
              <!-- Icône trophée → victoire -->
              <svg
                v-if="popupIcon === 'trophy'"
                width="52"
                height="52"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                <path d="M4 22h16" />
                <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                <path d="M18 2H6v7a6 6 0 0 0 12 0V2z" />
              </svg>
              <!-- Icône robot triste → défaite -->
              <svg
                v-else-if="popupIcon === 'defeat'"
                width="52"
                height="52"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path
                  d="M12 2a9 9 0 0 1 9 9c0 3.18-1.65 5.97-4.14 7.6L17 22H7l.14-3.4A9 9 0 0 1 3 11a9 9 0 0 1 9-9z"
                />
                <line x1="9" y1="12" x2="9.01" y2="12" stroke-width="3" />
                <line x1="15" y1="12" x2="15.01" y2="12" stroke-width="3" />
                <path d="M10 17h4" />
              </svg>
              <!-- Icône balance → égalité -->
              <svg
                v-else-if="popupIcon === 'draw'"
                width="52"
                height="52"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <line x1="12" y1="3" x2="12" y2="21" />
                <path d="M3 6l9-3 9 3" />
                <path d="M3 18l3-9 3 9a3 3 0 0 1-6 0z" />
                <path d="M15 18l3-9 3 9a3 3 0 0 1-6 0z" />
                <line x1="3" y1="21" x2="21" y2="21" />
              </svg>
              <!-- Icône drapeau → abandon -->
              <svg
                v-else-if="popupIcon === 'abandon'"
                width="52"
                height="52"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                <line x1="4" y1="22" x2="4" y2="15" />
              </svg>
            </span>
            <h2 class="popup-result-title">{{ popupMessage }}</h2>
          </header>

          <!-- Bloc récompenses (affiché uniquement quand rewardData est disponible) -->
          <div v-if="rewardData" class="reward-grid rewards-section">
            <div class="rewards-row">
              <!-- Carte crédits (gold) gagnés -->
              <div class="reward-box gold reward-card gold-card">
                <span class="reward-card-icon">
                  <!-- Icône pièce/dollar SVG -->
                  <svg
                    width="32"
                    height="32"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="M14.5 9a2.5 2.5 0 0 0-5 0c0 5 5 3 5 6a2.5 2.5 0 0 1-5 0" />
                    <path d="M12 6v2m0 8v2" />
                  </svg>
                </span>
                <div class="reward-details">
                  <span class="value reward-card-amount">+{{ rewardData.goldGain }}</span>
                  <span class="label reward-card-label">{{ i18nStore.t("game_credits") }}</span>
                </div>
              </div>

              <!-- Carte XP (points d'expérience) gagnés -->
              <div class="reward-box xp reward-card xp-card">
                <span class="reward-card-icon">
                  <!-- Icône étoile SVG -->
                  <svg
                    width="32"
                    height="32"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <polygon
                      points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
                    />
                  </svg>
                </span>
                <div class="reward-details">
                  <span class="value reward-card-amount">+{{ rewardData.xpGain }}</span>
                  <span class="label reward-card-label">{{ i18nStore.t("game_xp") }}</span>
                </div>
              </div>
            </div>

            <!-- Bonus gold de montée de niveau (affiché si levelUp ET bonus > 0) -->
            <div
              v-if="rewardData.levelUp && rewardData.levelUpGoldGain > 0"
              class="levelup-gold-note"
            >
              <span style="display: flex; align-items: center; gap: 6px">
                <!-- Icône cadeau SVG -->
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <polyline points="20 12 20 22 4 22 4 12" />
                  <rect x="2" y="7" width="20" height="5" />
                  <line x1="12" y1="22" x2="12" y2="7" />
                  <path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" />
                  <path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" />
                </svg>
                BONUS MONTÉE DE NIVEAU :
              </span>
              <span class="levelup-gold-amount">+{{ rewardData.levelUpGoldGain }} 🪙</span>
            </div>

            <!-- Bannière de level-up (nouveau niveau atteint) -->
            <div v-if="rewardData.levelUp" class="levelup-banner">
              <!-- Icône médaille SVG -->
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                style="display: inline; vertical-align: middle; margin-right: 6px"
              >
                <circle cx="12" cy="8" r="7" />
                <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88" />
              </svg>
              {{ i18nStore.t("game_level_reached", { n: rewardData.newLevel }) }}
            </div>

            <!-- Barre de progression XP animée.
                 La largeur (animatedXpPercent) est animée via CSS transition
                 après un délai de 400ms pour un effet visuel progressif. -->
            <div class="xp-module xp-progress-block">
              <div class="xp-info xp-progress-header">
                <span>NIV. {{ rewardData.newLevel }}</span>
                <span
                  >{{ rewardData.xpIntoLevel }} / {{ rewardData.xpNeededForNext }}
                  {{ i18nStore.t("game_level_bonus") }}</span
                >
              </div>
              <div class="xp-track xp-bar-track">
                <!-- La largeur est liée à animatedXpPercent (0→valeur réelle avec délai) -->
                <div class="xp-fill xp-bar-fill" :style="{ width: animatedXpPercent + '%' }"></div>
              </div>
            </div>
          </div>

          <!-- Placeholder de chargement des récompenses (trois points animés) -->
          <div v-else class="rewards-loading">
            <span class="loading-dot"></span>
            <span class="loading-dot"></span>
            <span class="loading-dot"></span>
          </div>

          <!-- Bouton retour à l'accueil -->
          <button class="btn-radar validate btn-home" @click="goHome">
            {{ i18nStore.t("game_return_hq") }}
          </button>
        </div>
      </div>
    </transition>

    <!-- ============================================================
      MODALE PARAMÈTRES IN-GAME
      Accessible via le bouton "Paramètres" dans l'en-tête.
      Permet de régler : volume musique, effets sonores, effet heartbeat.
      Fermeture par clic sur l'overlay ou le bouton "Fermer".
    ============================================================ -->
    <transition name="hud-fade">
      <div
        v-if="showSettings"
        class="hud-overlay settings-modal-overlay"
        @click.self="showSettings = false"
      >
        <div class="hud-popup settings-modal-content">
          <div class="glow-line"></div>

          <header class="popup-result-banner">
            <h2 class="popup-result-title" style="font-size: 1.2rem; letter-spacing: 3px">
              <!-- Icône engrenage (réutilisée depuis l'en-tête) -->
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                style="display: inline; vertical-align: middle; margin-right: 8px"
              >
                <circle cx="12" cy="12" r="3" />
                <path
                  d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06-.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                />
              </svg>
              CONFIGURATION
            </h2>
          </header>

          <div class="settings-modal-body">
            <!-- Slider volume musique (0–100), lié à settingsStore.musicVolume -->
            <section class="settings-modal-section">
              <p class="settings-modal-label">VOLUME MUSIQUE</p>
              <div class="settings-modal-row">
                <input
                  type="range"
                  v-model="settingsStore.musicVolume"
                  min="0"
                  max="100"
                  class="settings-modal-slider"
                />
                <span class="settings-modal-value">{{ settingsStore.musicVolume }}%</span>
              </div>
            </section>

            <!-- Slider effets sonores (0–100), lié à settingsStore.effectsVolume.
                 Ce volume est appliqué aux sons de tir et de destruction. -->
            <section class="settings-modal-section">
              <p class="settings-modal-label">EFFETS SONORES</p>
              <div class="settings-modal-row">
                <input
                  type="range"
                  v-model="settingsStore.effectsVolume"
                  min="0"
                  max="100"
                  class="settings-modal-slider"
                />
                <span class="settings-modal-value">{{ settingsStore.effectsVolume }}%</span>
              </div>
            </section>

            <!-- Toggle (checkbox stylisée) pour activer/désactiver l'effet heartbeat visuel -->
            <section class="settings-modal-section">
              <div class="settings-modal-row settings-modal-switch-row">
                <p class="settings-modal-label" style="margin: 0">EFFET HEARTBEAT</p>
                <label class="switch">
                  <input type="checkbox" v-model="settingsStore.showHeartbeat" />
                  <span class="slider"></span>
                </label>
              </div>
            </section>
          </div>

          <!-- Fermeture de la modale paramètres -->
          <button class="btn-radar" @click="showSettings = false">FERMER</button>
        </div>
      </div>
    </transition>
  </div>
</template>

<script>
// ============================================================
//  IMPORTS
// ============================================================

// Service Socket.IO : gestion de la connexion temps réel
import socket, { rejoinGame, setActiveGame, clearActiveGame } from "../services/socket.js";

// Fichiers audio embarqués (import statique via Vite)
import heartbeatSrc from "@/assets/audio/BattementsDeCoeur.mp3"; // Son battement de cœur (danger)
import shootSrc from "@/assets/audio/shoot.mp3"; // Son de tir
import destructionSrc from "@/assets/audio/Destruction.mp3"; // Son de destruction (bateau coulé)

// Bus d'événements global pour notifier les autres composants (ex. mise à jour du profil)
import { userBus } from "@/eventBus.js";

// Stores Pinia/réactifs
import { settingsStore } from "@/stores/settings"; // Réglages audio et visuels
import { i18nStore } from "@/stores/i18n"; // Internationalisation (textes traduits)
import { useShopStore } from "@/stores/shopStore.js"; // Thèmes visuels achetés par l'utilisateur

// URL de base de l'API (configurée via variable d'environnement Vite)
const API_BASE_URL = import.meta.env.VITE_API_URL;

// Les routes /api/games exigent désormais un JWT : fetch() natif n'ajoute pas l'en-tête
// Authorization (contrairement à l'instance axios de api.js), on le fait ici.
function authFetch(url, options = {}) {
  const token = localStorage.getItem("token");
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { ...options, headers });
}

export default {
  name: "GameBoard",

  // ============================================================
  //  SETUP (Composition API partielle)
  //  Permet d'accéder au shopStore (Pinia) dans les options API
  // ============================================================
  setup() {
    const shopStore = useShopStore();
    return { shopStore };
  },

  // ============================================================
  //  PROPS
  //  gameId   : identifiant unique de la partie (fourni par le routeur)
  //  gameType : type de partie ("1v1", "2v2", "3v3", "4v4", …)
  // ============================================================
  props: {
    gameId: { type: String, required: true },
    gameType: { type: String, default: "" },
  },

  // ============================================================
  //  DATA — État local du composant
  // ============================================================
  data() {
    // Récupération de l'utilisateur depuis le localStorage
    // Normalisation : si l'objet utilise ID_Users au lieu de id, on crée l'alias
    const rawUser = JSON.parse(localStorage.getItem("user")) || {};
    if (!rawUser.id && rawUser.ID_Users) rawUser.id = rawUser.ID_Users;

    return {
      // ----- Utilisateur et Configuration -----
      user: rawUser, // Données du joueur connecté
      settingsStore, // Store des paramètres (partagé avec la modale settings)
      i18nStore, // Store i18n pour les textes traduits
      showSettings: false, // Contrôle l'affichage de la modale paramètres

      // ----- Grille et Joueurs -----
      // playerGrid : tableau de 100 objets { shipNumber, status } représentant la grille 10x10
      playerGrid: Array.from({ length: 100 }, () => ({ shipNumber: 0, status: "" })),
      opponents: [], // Liste de tous les adversaires (mode normal)
      allies: [], // Liste des alliés (mode équipe uniquement)
      enemies: [], // Liste des ennemis (mode équipe uniquement)
      myTeamNumber: null, // Numéro d'équipe du joueur (null = pas en mode équipe)
      isSpectator: false, // Vrai si le joueur est éliminé mais regarde la suite
      isGridHidden: false, // Vrai si le joueur a masqué sa propre grille
      detectedTeamMode: false, // Vrai si le serveur a confirmé un mode équipe
      playerStatus: "in_game", // "in_game" | "dead" — statut du joueur dans la partie
      showAllies: true, // Contrôle l'accordéon du panneau alliés

      // ----- Logique de Tour et Timers -----
      currentOpponentIndex: 0, // Index dans opponents[] ou enemies[] de la cible active
      selectedEnemyIndex: 0, // Index de l'ennemi dont la cellule est sélectionnée
      turnTimer: 7, // Secondes restantes dans le tour en cours (7 par défaut)
      turnStartAt: null, // Timestamp de début de tour (pour synchronisation)
      turnInterval: null, // Intervalle de tick du timer (remplacé par _startLocalTick)
      localTimerInterval: null, // Intervalle local pour le décompte fluide
      fetchInterval: null, // Intervalle de polling HTTP (tirs, statut de partie)
      pollingTimer: null, // Second intervalle de polling (checkGameStatus + fetchEnemyShots)

      // ----- Actions de Jeu -----
      selectedCell: null, // Index de la cellule sélectionnée pour tirer (null = aucune)
      isSelecting: false, // Verrou court (150ms) pour éviter les clics doubles
      hasFiredThisTurn: false, // Vrai si le joueur a déjà tiré ce tour
      firingLock: false, // Verrou interne contre les tirs en double (fin de tour auto)

      // ----- Fin de partie et Récompenses -----
      gameOver: false, // Vrai quand la partie est terminée
      endPopup: false, // Contrôle l'affichage du popup de fin de partie
      popupMessage: "", // Texte principal du popup ("Victoire !", "Défaite !", …)
      popupIcon: "", // Icône du popup : "trophy" | "defeat" | "draw" | "abandon"
      rewardData: null, // Données de récompenses reçues via socket "reward-granted"
      rewardClaimed: false, // Évite de réclamer les récompenses plusieurs fois
      animatedXpPercent: 0, // Valeur animée (0→réel) pour la barre XP du popup

      // ----- Audio -----
      heartbeatAudio: null, // Instance Audio du son de battement de cœur
      shootAudio: null, // Instance Audio du son de tir
      destructionAudio: null, // Instance Audio du son de destruction
    };
  },

  // ============================================================
  //  COMPUTED — Propriétés calculées (réactives)
  // ============================================================
  computed: {
    // ID du joueur connecté (compatible avec les deux formats de l'objet user)
    userId() {
      return this.user?.id || this.user?.ID_Users || null;
    },

    // Détermine si la partie est en mode équipe d'après le gameType ou la réponse serveur
    isTeamMode() {
      return ["2v2", "3v3", "4v4"].includes(this.gameType) || this.detectedTeamMode;
    },

    // Commodité : vrai si la partie est un 1v1 strict
    is1v1() {
      return this.gameType === "1v1";
    },

    // Nombre de bateaux distincts coulés du joueur
    // Utilisé pour l'intensité de l'effet heartbeat
    lostShipsCount() {
      const sunkShipNumbers = new Set(
        this.playerGrid
          .filter((cell) => cell.status === "sunk" && cell.shipNumber > 0)
          .map((cell) => cell.shipNumber),
      );
      return sunkShipNumbers.size;
    },

    // Style inline dynamique de l'overlay heartbeat
    // Plus les bateaux coulent, plus l'animation est rapide et intense
    heartbeatStyle() {
      if (!this.settingsStore.showHeartbeat || this.lostShipsCount <= 0 || this.gameOver) {
        return { display: "none" };
      }
      const maxShips = 5;
      const ratio = Math.min(this.lostShipsCount / maxShips, 1);
      const duration = 2 - ratio * 1.5; // Durée : 2s (0 bateau coulé) → 0.5s (tous coulés)
      const intensity = 0.2 + ratio * 0.6; // Opacité rouge : 0.2 → 0.8
      const spread = 30 + ratio * 40; // Étendue du dégradé radial : 30% → 70%
      return {
        animationDuration: `${duration}s`,
        background: `radial-gradient(circle, transparent ${100 - spread}%, rgba(180, 0, 0, ${intensity}) 100%)`,
        display: "block",
      };
    },

    // Adversaire actuellement ciblé en mode normal (basé sur currentOpponentIndex)
    currentOpponent() {
      return (
        this.opponents[this.currentOpponentIndex] || {
          id: null,
          pseudo: "Chargement...",
          grid: Array(100).fill(""),
        }
      );
    },

    // Ennemi actuellement ciblé en mode équipe (basé sur currentOpponentIndex dans enemies[])
    currentEnemy() {
      return (
        this.enemies[this.currentOpponentIndex] || {
          id: null,
          pseudo: "Chargement...",
          grid: Array(100).fill(""),
        }
      );
    },

    // Classe CSS du popup selon le résultat (pour la couleur de fond)
    popupResultClass() {
      const map = {
        trophy: "popup-victory",
        defeat: "popup-defeat",
        draw: "popup-draw",
        abandon: "popup-defeat",
      };
      return map[this.popupIcon] || "";
    },

    // Pourcentage d'XP dans le niveau actuel (0–100), utilisé pour la barre de progression
    xpProgressPercent() {
      if (!this.rewardData) return 0;
      const { xpIntoLevel, xpNeededForNext } = this.rewardData;
      if (!xpNeededForNext) return 0;
      return Math.min(100, Math.floor((xpIntoLevel / xpNeededForNext) * 100));
    },
  },

  // ============================================================
  //  WATCH — Observateurs réactifs
  // ============================================================
  watch: {
    // Quand rewardData change : déclenche l'animation de la barre XP
    // Réinitialise à 0 puis attend 400ms avant d'animer vers la valeur cible
    rewardData(val) {
      if (!val) {
        this.animatedXpPercent = 0;
        return;
      }
      this.animatedXpPercent = 0;
      this.$nextTick(() => {
        setTimeout(() => {
          this.animatedXpPercent = this.xpProgressPercent;
        }, 400);
      });
    },

    // Surveillance profonde de la grille joueur : met à jour la vitesse du heartbeat
    playerGrid: {
      deep: true,
      handler() {
        this.updateHeartbeatSpeed();
      },
    },

    // Arrête le heartbeat audio dès que la partie est terminée
    gameOver(val) {
      if (val) this.stopHeartbeat();
    },
  },

  // ============================================================
  //  MOUNTED — Initialisation au montage du composant
  // ============================================================
  mounted() {
    // Nettoyage préventif des listeners socket (évite les doublons en cas de remontage)
    this.removeSocketListeners();

    // Initialisation principale : grille, adversaires, connexion socket
    this.initGame();

    // Initialisation des objets Audio
    this.initAudio();

    // Démarrage du son heartbeat (silencieux si aucun bateau coulé)
    this.playHeartbeat();

    // ---- Listener reconnexion socket ----
    // Si la connexion est perdue puis rétablie, on rejoint la partie et resynchronise le timer
    socket.on(
      "connect",
      (this._onSocketReconnect = () => {
        if (!this.gameOver && this.opponents.length > 0) {
          rejoinGame(this.gameId, this.userId);
          this.resyncTimer();
        }
      }),
    );

    // ---- Réception du timer serveur ----
    // Si timeLeft >= 7, c'est un nouveau tour → réinitialisation complète
    socket.on("turn-timer", (data) => {
      if (data.timeLeft >= 7) this.clearPendingCells();
      this.socketTurnTimer(data);
    });

    // ---- Fin de tour ----
    socket.on("turn-ended", () => this.endTurn());

    // ---- Tir effectué par n'importe quel joueur ----
    socket.on("shot-fired", (data) => this.onShotFired(data));

    // ---- Joueur éliminé (soi ou adversaire) ----
    socket.on("player-eliminated", ({ playerId }) => {
      this.onPlayerEliminated({ playerId });
    });

    // ---- Fin de partie (reçu une seule fois) ----
    socket.on("game-over", (data) => {
      if (!this.gameOver) this.handleGameOver(data);
    });

    // ---- Démarrage/redémarrage de partie ----
    socket.on("game-started", (data) => this.handleGameStarted(data));

    // ---- Cellule verrouillée par un autre joueur (indication pending) ----
    // Ne s'applique pas au tireur lui-même (shooterId === user.id ignoré)
    socket.on("cell-pending", (data) => {
      const { targetId, index, shooterId } = data;
      if (shooterId === this.user.id) return;
      this.updateGridCell(targetId, index, "pending");
    });

    // ---- Déverrouillage d'une cellule (annulation de sélection) ----
    // Remet la cellule à vide uniquement si elle était encore en état "pending"
    socket.on("cell-unlocked", (data) => {
      const { targetId, index } = data;
      const pool = this.isTeamMode ? this.enemies : this.opponents;
      const opp = pool.find((o) => String(o.id) === String(targetId));
      if (opp && opp.grid[index] === "pending") {
        this.updateGridCell(targetId, index, "");
      }
    });

    // ---- Récompenses accordées (gold, XP, level-up) ----
    // Reçu une seule fois après la fin de partie.
    // Met à jour localStorage et notifie les autres composants via userBus.
    socket.on("reward-granted", (data) => {
      socket.off("reward-granted"); // Dé-inscription immédiate pour éviter les doublons

      if (this.rewardClaimed || this.isSpectator) return;
      this.rewardClaimed = true;
      this.rewardData = data;

      // Mise à jour du cache localStorage de l'utilisateur
      const stored = JSON.parse(localStorage.getItem("user")) || {};
      stored.gold = data.newGold;
      stored.xp = data.newXp;
      stored.level = data.newLevel;
      stored.niveau = data.newLevel;
      localStorage.setItem("user", JSON.stringify(stored));

      // Signal réactif pour que d'autres composants rafraîchissent leurs données
      userBus.userUpdated = !userBus.userUpdated;
    });

    // ---- Résultat de l'émission "shoot" (confirmation serveur) ----
    // En cas d'échec, on libère le verrou pour autoriser un nouveau tir
    socket.on("shot-result", (data) => {
      if (!data.success) {
        this.hasFiredThisTurn = false;
        this._firingLock = false;
        return;
      }
      this.selectedCell = null;
    });

    // ---- Surveillance du volume (réactivité sur le store) ----
    // Applique immédiatement le nouveau volume à tous les objets Audio existants
    this.$watch(
      () => this.settingsStore.effectsVolume,
      (newVolume) => {
        if (this.heartbeatAudio) this.heartbeatAudio.volume = newVolume / 100;
        if (this.shootAudio) this.shootAudio.volume = newVolume / 100;
        if (this.destructionAudio) this.destructionAudio.volume = newVolume / 100;
      },
    );
  },

  // ============================================================
  //  BEFORE UNMOUNT — Nettoyage avant destruction du composant
  // ============================================================
  beforeUnmount() {
    if (this.pollingTimer) clearInterval(this.pollingTimer);
    if (this.localTimerInterval) clearInterval(this.localTimerInterval);
    clearInterval(this.fetchInterval);
    clearInterval(this.turnInterval);
    this.removeSocketListeners(); // Supprime tous les écouteurs socket
    this.stopHeartbeat(); // Arrête et libère l'Audio heartbeat
    this.stopPolling(); // Arrête le polling HTTP
  },

  // ============================================================
  //  METHODS — Méthodes de l'instance
  // ============================================================
  methods: {
    // ----------------------------------------------------------
    // Supprime tous les écouteurs socket enregistrés par ce composant.
    // Appelé avant l'enregistrement (mounted) et avant la destruction.
    // ----------------------------------------------------------
    removeSocketListeners() {
      if (this._onSocketReconnect) {
        socket.off("connect", this._onSocketReconnect);
        this._onSocketReconnect = null;
      }
      socket.off("turn-timer");
      socket.off("turn-ended");
      socket.off("shot-fired");
      socket.off("player-eliminated");
      socket.off("game-over");
      socket.off("game-started");
      socket.off("cell-pending");
      socket.off("cell-unlocked");
      socket.off("shot-result");
    },

    // ----------------------------------------------------------
    // Démarre le polling HTTP toutes les 5s :
    //   - fetchEnemyShots() : récupère les tirs adverses
    //   - checkGameStatus() : vérifie si la partie est terminée
    // ----------------------------------------------------------
    startPolling() {
      this.stopPolling();
      this.pollingTimer = setInterval(() => {
        this.fetchEnemyShots();
        this.checkGameStatus();
      }, 5000);
    },

    // Arrête et réinitialise le polling HTTP
    stopPolling() {
      if (this.pollingTimer) {
        clearInterval(this.pollingTimer);
        this.pollingTimer = null;
      }
    },

    // Placeholder : les récompenses arrivent via l'événement socket "reward-granted"
    claimReward() {
      // Les récompenses arrivent via socket
    },

    // ----------------------------------------------------------
    // Synchronise toutes les grilles avec l'historique complet des tirs.
    // Appelée au montage et après reconnexion pour rattraper l'état courant.
    // Traite : tirs entrants (sur le joueur), tirs sortants (sur les ennemis),
    //          et en mode équipe, tous les tirs alliés/ennemis.
    // ----------------------------------------------------------
    async syncAllShots() {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/api/games/${this.gameId}/shots?playerId=${this.user.id}`,
          { credentials: "include" },
        );
        const data = await res.json();
        if (!data || !data.success) return;

        // Mise à jour de la grille du joueur avec les tirs reçus
        if (data.incomingShots) {
          const updatedGrid = [...this.playerGrid];
          data.incomingShots.forEach((s) => {
            const idx = parseInt(s.target_y) * 10 + parseInt(s.target_x);
            if (updatedGrid[idx]) {
              updatedGrid[idx].status = s.result ? String(s.result).toLowerCase() : "pending";
            }
          });
          this.playerGrid = updatedGrid;
        }

        // Mise à jour des grilles adverses avec les tirs du joueur
        const myShots = data.playerShots || [];
        myShots.forEach((s) => {
          if (!s.result) return;
          const idx = parseInt(s.target_y) * 10 + parseInt(s.target_x);
          this.updateGridCell(s.target_id, idx, String(s.result).toLowerCase(), s.positions);
        });

        // En mode équipe, synchronise aussi les tirs de tous les participants
        if (this.isTeamMode && data.allShots) {
          data.allShots.forEach((s) => {
            if (s.result && s.state === "resolved") {
              const idx = parseInt(s.target_y) * 10 + parseInt(s.target_x);
              this.updateGridCell(s.target_id, idx, s.result, s.positions);
            }
          });
        }
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }
    },

    // ----------------------------------------------------------
    // Traite les données du timer reçues via socket "turn-timer".
    // Si timeLeft >= 6.5 → nouveau tour (réinitialisation complète).
    // Sinon → resynchronise si l'écart avec le timer local dépasse 1.5s.
    // ----------------------------------------------------------
    socketTurnTimer({ timeLeft, turnStartAt }) {
      if (this.gameOver) return;

      const isNewTurn = timeLeft >= 6.5;

      if (isNewTurn) {
        // Nouveau tour : reset des verrous et de la sélection
        this.hasFiredThisTurn = false;
        this._firingLock = false;
        this.isSelecting = false;
        this.selectedCell = null;
        this.clearPendingCells();
        this.turnStartAt = turnStartAt || Date.now();
        this.turnTimer = 7;

        this._startLocalTick();
        this.$nextTick(() => this.updateCircle());
        return;
      }

      // Mise à jour du timestamp de début si fourni
      if (turnStartAt) {
        this.turnStartAt = turnStartAt;
      }

      // Correction du timer local si dérive > 1.5s ou si le tick n'est pas démarré
      if (!this.localTimerInterval || Math.abs(this.turnTimer - timeLeft) > 1.5) {
        this.turnTimer = Math.ceil(timeLeft);
        this._startLocalTick();
        this.$nextTick(() => this.updateCircle());
      }
    },

    // ----------------------------------------------------------
    // Lance un décompte local (intervalle de 250ms) indépendant du serveur.
    // Calcule le temps restant en fonction de l'horloge locale pour un affichage fluide.
    // Se termine automatiquement à 0 en appelant endTurn().
    // ----------------------------------------------------------
    _startLocalTick() {
      // Arrêt de l'ancien tick s'il existe
      if (this.localTimerInterval) {
        clearInterval(this.localTimerInterval);
        this.localTimerInterval = null;
      }

      const localStartTime = Date.now();
      const initialTimeLeft = this.turnTimer;

      this.localTimerInterval = setInterval(() => {
        if (this.gameOver) {
          clearInterval(this.localTimerInterval);
          this.localTimerInterval = null;
          return;
        }

        // Calcul du temps restant basé sur l'écoulement réel (évite la dérive des setInterval)
        const elapsed = (Date.now() - localStartTime) / 1000;
        const raw = initialTimeLeft - elapsed;
        const computed = raw <= 0 ? 0 : Math.ceil(raw);

        if (computed !== this.turnTimer) {
          this.turnTimer = computed;
          this.$nextTick(this.updateCircle);
        }

        // Fin du tour : arrêt du tick et déclenchement de endTurn()
        if (computed <= 0) {
          clearInterval(this.localTimerInterval);
          this.localTimerInterval = null;
          this.endTurn();
        }
      }, 250);
    },

    // ----------------------------------------------------------
    // Resynchronise le timer avec le serveur via HTTP GET /timer.
    // Corrige une dérive > 1500ms ou un timer bloqué à 0.
    // ----------------------------------------------------------
    async resyncTimer() {
      try {
        const res = await authFetch(`${API_BASE_URL}/api/games/${this.gameId}/timer`);
        const data = await res.json();

        if (!data.success || typeof data.timeLeft !== "number") return;
        if (!data.turnStartAt) return;

        const newTs = data.turnStartAt;
        const drift = this.turnStartAt ? Math.abs(newTs - this.turnStartAt) : Infinity;

        // Correction uniquement si la dérive est significative ou si le timer est bloqué
        if (drift > 1500 || this.turnTimer === 0) {
          this.turnStartAt = newTs;
          this.turnTimer = data.timeLeft;

          // Si c'est un nouveau tour, on réinitialise les verrous
          if (data.timeLeft >= 6) {
            this.hasFiredThisTurn = false;
            this._firingLock = false;
            this.clearPendingCells();
          }

          if (this.turnTimer <= 0) {
            this.endTurn();
            this.$nextTick(this.updateCircle);
          } else {
            this._startLocalTick();
            this.$nextTick(this.updateCircle);
          }
        }
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }
    },

    // ----------------------------------------------------------
    // Appelée à la fin du timer (0s) ou sur événement socket "turn-ended".
    // Si le joueur n'a pas tiré, un tir automatique aléatoire est envoyé.
    // ----------------------------------------------------------
    endTurn() {
      if (this.gameOver) return;

      if (this.localTimerInterval) {
        clearInterval(this.localTimerInterval);
        this.localTimerInterval = null;
      }

      this.turnTimer = 0;
      this.updateCircle();

      // Tir automatique si le joueur n'a pas agi et qu'aucun verrou n'est actif
      if (!this.hasFiredThisTurn && !this._firingLock) {
        this._firingLock = true;
        this.validateShot();
      }
    },

    // ----------------------------------------------------------
    // Met à jour l'anneau SVG du timer en calculant le stroke-dashoffset.
    // ratio = turnTimer / 7 → offset = circumference * (1 - ratio)
    // La transition CSS est désactivée au début du tour pour un reset instantané.
    // ----------------------------------------------------------
    updateCircle() {
      const circle = this.$refs.timerCircle;
      if (!circle) return;
      const radius = 45;
      const circumference = 2 * Math.PI * radius; // ≈ 282.7
      const ratio = Math.max(0, Math.min(this.turnTimer / 7, 1));
      const offset = circumference - ratio * circumference;
      // Désactive la transition à 7s pour le reset instantané
      circle.style.transition = this.turnTimer === 7 ? "none" : "stroke-dashoffset 1s linear";
      circle.style.strokeDashoffset = offset;
    },

    // ----------------------------------------------------------
    // Gère l'événement socket "game-started" (redémarrage de partie).
    // Réinitialise l'état, synchronise les tirs et relance le timer.
    // ----------------------------------------------------------
    handleGameStarted(data) {
      this.resetGameState();

      // Polling HTTP de secours pour les tirs et le statut
      this.fetchInterval = setInterval(async () => {
        await this.fetchEnemyShots();
        await this.checkGameStatus();
      }, 5000);

      this.syncAllShots();

      // Calcul du turnStartAt pour compenser le temps écoulé depuis le début du tour
      const tl = data.timeLeft || 7;
      this.turnStartAt = data.turnStartAt ? data.turnStartAt : Date.now() - (7 - tl) * 1000;
      this.turnTimer = tl;
      this._startLocalTick();
      this.updateCircle();
    },

    // ----------------------------------------------------------
    // Réinitialise tous les états liés à une partie en cours.
    // Appelée avant d'initialiser ou de redémarrer une partie.
    // ----------------------------------------------------------
    resetGameState() {
      clearInterval(this.turnInterval);
      clearInterval(this.fetchInterval);
      if (this.localTimerInterval) {
        clearInterval(this.localTimerInterval);
        this.localTimerInterval = null;
      }
      this.fetchInterval = null;
      this.turnInterval = null;
      this.turnTimer = 7;
      this.turnStartAt = null;
      this.gameOver = false;
      this.selectedCell = null;
      this.endPopup = false;
      this.popupMessage = "";
      this.popupIcon = "";
      this.playerStatus = "in_game";
      this.hasFiredThisTurn = false;
      this._firingLock = false;
      this.isSelecting = false;
      this.rewardData = null;
      this.rewardClaimed = false;
    },

    // ----------------------------------------------------------
    // Point d'entrée principal : initialise la partie au montage.
    // Séquence : reset → fetch grille → fetch adversaires → sync tirs →
    //            rejoindre la room socket → démarrer polling.
    // ----------------------------------------------------------
    async initGame() {
      if (this.pollingInterval) clearInterval(this.pollingInterval);
      this.pollingInterval = setInterval(() => {
        this.checkGameStatus();
        this.fetchEnemyShots();
      }, 5000);
      this.resetGameState();
      setActiveGame(this.gameId); // Mémorise la partie active pour la gestion de reconnexion

      await this.fetchPlayerBoard(); // Charge la grille du joueur
      await this.fetchOpponents(); // Charge la liste des adversaires/alliés/ennemis

      // Chargement du thème visuel acheté par le joueur (si pas déjà en cache)
      const userId = this.user?.id || this.user?.ID_Users;
      if (userId && this.shopStore.items.length === 0) {
        await this.shopStore.fetchShop(userId);
      }
      this.shopStore.applyThemeToDOM(); // Applique le thème CSS personnalisé

      // Vérification préalable : si la partie est déjà terminée, retour à l'accueil
      try {
        const res = await authFetch(
          `${API_BASE_URL}/api/games/${this.gameId}/status?playerId=${this.user.id}`,
        );
        const data = await res.json();
        if (data.success && data.status === "finished") {
          this.$router.replace("/");
          return;
        }
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }

      await this.$nextTick();
      await this.syncAllShots(); // Rattrapage de l'historique des tirs
      await this.fetchEnemyShots(); // Premier polling immédiat

      // Rejoindre les rooms socket nécessaires
      socket.emit("join-game", { gameId: this.gameId, playerId: this.user.id });
      socket.emit("join-user-room", { userId: this.userId });
      socket.emit("player-ready", { gameId: this.gameId, playerId: this.user.id });

      // Démarrage du polling périodique (si pas déjà actif)
      if (!this.fetchInterval) {
        this.fetchInterval = setInterval(async () => {
          await this.fetchEnemyShots();
          await this.checkGameStatus();
          // Resynchronisation du timer si bloqué à 0
          if (this.turnTimer === 0 && !this.gameOver) {
            await this.resyncTimer();
          }
        }, 5000);
      }
    },

    // ----------------------------------------------------------
    // Récupère la disposition des bateaux du joueur depuis l'API.
    // Convertit le tableau 2D en tableau plat de 100 objets { shipNumber, status }.
    // ----------------------------------------------------------
    async fetchPlayerBoard() {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/api/games/${this.gameId}/board?playerId=${this.user.id}`,
        );
        const data = await res.json();
        if (!data.success) return;
        // flat() aplatit le tableau 2D 10x10 en tableau de 100 éléments
        this.playerGrid = data.board
          .flat()
          .map((cell) => ({ shipNumber: cell > 0 ? cell : 0, status: "" }));
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }
    },

    // ----------------------------------------------------------
    // Récupère un seul adversaire (mode 1v1 simple, non utilisé en FFA).
    // Initialise opponents[] avec un seul élément.
    // ----------------------------------------------------------
    async fetchOpponent() {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/api/games/${this.gameId}/opponent?playerId=${this.user.id}`,
        );
        const data = await res.json();
        if (!data.success) return;
        this.opponents = [
          {
            id: data.opponentId,
            pseudo: data.opponentPseudo || "Adversaire",
            grid: Array(100).fill(""),
          },
        ];
        this.currentOpponentIndex = 0;
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }
    },

    // ----------------------------------------------------------
    // Récupère tous les adversaires et détermine le mode de jeu.
    // En mode équipe : sépare allies[] et enemies[] selon myTeamNumber.
    // En mode normal : tous les joueurs sont dans opponents[].
    // Préserve les grilles existantes pour éviter de perdre l'état visuel.
    // ----------------------------------------------------------
    async fetchOpponents() {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/api/games/${this.gameId}/opponents?playerId=${this.user.id}`,
        );
        const data = await res.json();
        if (!data.success) return;

        this.myTeamNumber = data.myTeamNumber ?? null;

        // Sauvegarde des grilles actuelles avant écrasement (pour ne pas perdre l'état des tirs)
        const existingGrids = {};
        [...this.opponents, ...this.enemies, ...this.allies].forEach((o) => {
          if (o.id && o.grid) existingGrids[String(o.id)] = o.grid;
        });

        // Construction de la liste complète en réutilisant les grilles existantes
        const all = data.opponents.map((o) => ({
          ...o,
          grid: existingGrids[String(o.id)] ?? Array(100).fill(""),
        }));

        if (this.myTeamNumber !== null) {
          // Mode équipe : séparation alliés / ennemis selon le numéro d'équipe
          this.detectedTeamMode = true;
          this.allies = all.filter(
            (o) => o.team_number !== null && Number(o.team_number) === Number(this.myTeamNumber),
          );
          this.enemies = all.filter(
            (o) => o.team_number !== null && Number(o.team_number) !== Number(this.myTeamNumber),
          );
          this.opponents = all;
          this.currentOpponentIndex = 0;
        } else {
          // Mode normal : ciblage circulaire basé sur les IDs triés
          this.detectedTeamMode = false;
          this.opponents = all;
          this.allies = [];
          this.enemies = [];
          if (all.length > 0) {
            // Détermine la cible initiale par ordre croissant d'ID (le joueur suivant dans la liste)
            const allIds = [...all.map((o) => Number(o.id)), Number(this.user.id)].sort(
              (a, b) => a - b,
            );
            const myIndex = allIds.indexOf(Number(this.user.id));
            const targetId = allIds[(myIndex + 1) % allIds.length];
            const finalIndex = all.findIndex((o) => Number(o.id) === Number(targetId));
            this.currentOpponentIndex = finalIndex !== -1 ? finalIndex : 0;
          }
        }
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }
    },

    // ----------------------------------------------------------
    // Met à jour une cellule dans la/les grille(s) d'un joueur cible.
    // Patche opponents[], enemies[] et allies[] si la cible y figure.
    // Si value = "sunk", propage aussi les positions du bateau coulé.
    // Déclenche la réactivité Vue en remplaçant les références de tableaux.
    // ----------------------------------------------------------
    updateGridCell(targetId, index, value, positions = []) {
      const resClean = String(value).toLowerCase();

      // Fonction locale : cherche targetId dans un tableau et met à jour sa grille
      const patchArray = (array) => {
        const idxInArray = array.findIndex((o) => String(o.id) === String(targetId));
        if (idxInArray !== -1) {
          const newGrid = [...array[idxInArray].grid];
          newGrid[index] = resClean;
          // Propagation des positions du bateau coulé (toutes les cases → "sunk")
          if (positions && positions.length > 0) {
            positions.forEach((p) => {
              newGrid[p.y * 10 + p.x] = "sunk";
            });
          }
          array[idxInArray] = { ...array[idxInArray], grid: newGrid };
          return true;
        }
        return false;
      };

      const hasChanged = patchArray(this.opponents);
      if (this.isTeamMode) {
        patchArray(this.enemies);
        patchArray(this.allies);
        // Remplacement des références pour déclencher la réactivité Vue
        this.enemies = [...this.enemies];
        this.allies = [...this.allies];
      }
      if (hasChanged) this.opponents = [...this.opponents];
    },

    // ----------------------------------------------------------
    // Vérifie via l'API si la partie est terminée.
    // Si oui, déclenche handleGameOver() avec les données de résultat.
    // ----------------------------------------------------------
    async checkGameStatus() {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/api/games/${this.gameId}/status?playerId=${this.user.id}`,
        );
        const data = await res.json();
        if (!data.success) return;

        if (data.status === "finished" && !this.gameOver) {
          this.handleGameOver({
            winnerId: data.winner_id,
            winnerTeam: data.winner_team ?? null,
            isDraw: data.winner_id === null && data.winner_team === null,
          });
        }
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }
    },

    // ----------------------------------------------------------
    // Sélectionne une cellule sur la grille adversaire (mode normal).
    // Vérifie les conditions : partie active, joueur vivant, pas déjà tiré,
    //   pas en cours de sélection, timer > 0, cellule disponible.
    // Émet "lock-cell" pour prévenir les autres joueurs (cellule "pending").
    // Déverrouille l'ancienne cellule si une sélection précédente existait.
    // ----------------------------------------------------------
    selectCell(index) {
      if (
        this.gameOver ||
        this.playerStatus === "dead" ||
        this.hasFiredThisTurn ||
        this.isSelecting ||
        this.turnTimer === 0
      )
        return;

      const val = this.currentOpponent.grid[index];
      // Cellules déjà jouées ou verrouillées par un autre joueur
      if (["hit", "miss", "sunk", "pending"].includes(val)) return;
      if (this.selectedCell === index) return; // Déjà sélectionnée

      this.isSelecting = true; // Verrou temporaire (150ms) anti-double-clic

      // Déverrouillage de l'ancienne cellule sélectionnée
      if (this.selectedCell !== null) {
        const oldIndex = this.selectedCell;
        this.updateGridCell(this.currentOpponent.id, oldIndex, "");
        socket.emit("unlock-cell", {
          gameId: this.gameId,
          targetId: this.currentOpponent.id,
          index: oldIndex,
          shooterId: this.user.id,
        });
      }

      // Sélection de la nouvelle cellule
      this.selectedCell = index;
      this.updateGridCell(this.currentOpponent.id, index, "selected");
      socket.emit("lock-cell", {
        gameId: this.gameId,
        targetId: this.currentOpponent.id,
        index,
        shooterId: this.user.id,
      });

      // Libération du verrou après 150ms
      setTimeout(() => {
        this.isSelecting = false;
      }, 150);
    },

    // ----------------------------------------------------------
    // Sélectionne une cellule sur la grille d'un ennemi spécifique (mode équipe).
    // Fonctionne de la même façon que selectCell() mais sur enemies[enemyIndex].
    // Met également à jour currentOpponentIndex pour changer la cible active.
    // ----------------------------------------------------------
    selectEnemyCell(enemyIndex, cellIndex) {
      if (
        this.gameOver ||
        this.playerStatus === "dead" ||
        this.hasFiredThisTurn ||
        this.isSelecting ||
        this.turnTimer === 0
      )
        return;

      const enemy = this.enemies[enemyIndex];
      if (!enemy) return;

      const val = enemy.grid[cellIndex];
      if (["hit", "miss", "sunk", "pending"].includes(val)) return;

      this.isSelecting = true;

      // Déverrouillage de la cellule précédemment sélectionnée (peut être sur un autre ennemi)
      if (this.selectedCell !== null) {
        const prevEnemy = this.enemies[this.currentOpponentIndex];
        if (prevEnemy) {
          this.updateGridCell(prevEnemy.id, this.selectedCell, "");
          socket.emit("unlock-cell", {
            gameId: this.gameId,
            targetId: prevEnemy.id,
            index: this.selectedCell,
            shooterId: this.user.id,
          });
        }
      }

      // Mise à jour de la cible et sélection
      this.currentOpponentIndex = enemyIndex;
      this.selectedCell = cellIndex;
      this.updateGridCell(enemy.id, cellIndex, "selected");
      socket.emit("lock-cell", {
        gameId: this.gameId,
        targetId: enemy.id,
        index: cellIndex,
        shooterId: this.user.id,
      });

      setTimeout(() => {
        this.isSelecting = false;
      }, 150);
    },

    // ----------------------------------------------------------
    // Réinitialise toutes les cellules "pending" et "selected" sur les grilles ennemies.
    // Appelée au début d'un nouveau tour pour nettoyer les réservations du tour précédent.
    // ----------------------------------------------------------
    clearPendingCells() {
      const pool = this.isTeamMode ? this.enemies : this.opponents;
      pool.forEach((opp) => {
        opp.grid = opp.grid.map((cell) => (cell === "pending" || cell === "selected" ? "" : cell));
      });
      this.selectedCell = null;
    },

    // ----------------------------------------------------------
    // Valide et envoie le tir du joueur.
    // Si aucune cellule n'est sélectionnée, tire aléatoirement sur une case disponible.
    // Protégé par hasFiredThisTurn et _firingLock pour éviter les doublons.
    // ----------------------------------------------------------
    async validateShot() {
      if (this.gameOver || this.hasFiredThisTurn || this.playerStatus === "dead") return;

      const targetPool = this.isTeamMode ? this.enemies : this.opponents;
      const target = targetPool[this.currentOpponentIndex];

      if (!target) {
        this._firingLock = false;
        return;
      }

      let index = this.selectedCell;

      // Tir automatique si aucune cellule sélectionnée
      if (index === null) {
        const available = [];
        target.grid.forEach((v, i) => {
          if (!["hit", "miss", "sunk"].includes(v)) available.push(i);
        });

        if (!available.length) {
          this._firingLock = false;
          return;
        }
        // Choix aléatoire parmi les cellules disponibles
        index = available[Math.floor(Math.random() * available.length)];
      }

      this.hasFiredThisTurn = true;
      this._firingLock = true;

      try {
        await this.sendShoot(index, target);
      } catch (error) {
        console.error("Erreur lors de l'envoi du tir:", error);
        // En cas d'erreur, on libère les verrous pour permettre une nouvelle tentative
        this.hasFiredThisTurn = false;
        this._firingLock = false;
      }
    },

    // ----------------------------------------------------------
    // Gère l'élimination d'un joueur (soi ou adversaire).
    // - Si c'est le joueur lui-même : passage en mode spectateur (équipe)
    //   ou affichage du popup de défaite (mode normal).
    // - Sinon : retire le joueur éliminé de la liste et ajuste currentOpponentIndex.
    // ----------------------------------------------------------
    onPlayerEliminated(data) {
      if (data.playerId === this.user.id) {
        if (this.playerStatus === "dead") return; // Déjà traité
        this.playerStatus = "dead";
        if (this.isTeamMode) {
          this.enterSpectatorMode(); // Reste spectateur si des alliés sont encore en jeu
        } else {
          this.popupIcon = data.reason === "abandon" ? "abandon" : "defeat";
          const msg =
            data.reason === "abandon" ? "Éliminé par abandon" : "Tous vos navires ont coulé !";
          this.claimReward(false);
          this.showEndPopup(msg, false);
        }
        return;
      }

      if (this.isTeamMode) {
        // Mémorise si l'ennemi courant est celui qui vient d'être éliminé
        const wasCurrentEnemy =
          String(this.enemies[this.currentOpponentIndex]?.id) === String(data.playerId);

        const oldEnemies = [...this.enemies];

        // Retire le joueur éliminé de enemies[] et allies[]
        this.enemies = this.enemies.filter((o) => String(o.id) !== String(data.playerId));
        this.allies = this.allies.filter((o) => String(o.id) !== String(data.playerId));

        // Préserve les grilles des ennemis restants
        this.enemies = this.enemies.map((enemy) => {
          const existing = oldEnemies.find((e) => String(e.id) === String(enemy.id));
          return existing || enemy;
        });

        // Correction de l'index si nécessaire
        if (this.enemies.length > 0) {
          if (wasCurrentEnemy || this.currentOpponentIndex >= this.enemies.length) {
            this.currentOpponentIndex = Math.min(
              this.currentOpponentIndex,
              this.enemies.length - 1,
            );
          }
        } else {
          this.currentOpponentIndex = 0;
        }

        this.selectedCell = null;
      } else {
        const eliminatedIndex = this.opponents.findIndex(
          (opp) => String(opp.id) === String(data.playerId),
        );

        const wasCurrentTarget = eliminatedIndex === this.currentOpponentIndex;

        const oldOpponents = [...this.opponents];

        // Retire l'adversaire éliminé en préservant les grilles des autres
        this.opponents = this.opponents
          .filter((opp) => String(opp.id) !== String(data.playerId))
          .map((opp) => {
            const existing = oldOpponents.find((o) => String(o.id) === String(opp.id));
            return existing || opp;
          });

        // Première correction d'index
        if (this.opponents.length > 0) {
          this.currentOpponentIndex = Math.min(
            this.currentOpponentIndex,
            this.opponents.length - 1,
          );
        } else {
          this.currentOpponentIndex = 0;
        }

        this.selectedCell = null;

        // Deuxième correction : si la cible courante était l'éliminé, on cherche la suivante valide
        if (this.opponents.length > 0) {
          if (wasCurrentTarget || this.currentOpponentIndex >= this.opponents.length) {
            this.currentOpponentIndex = Math.min(eliminatedIndex, this.opponents.length - 1);
          }
        } else {
          this.currentOpponentIndex = 0;
        }

        this.selectedCell = null;
      }
    },

    // Joue le son de tir (réutilise l'instance Audio pour éviter les allocations répétées)
    playShootSound() {
      if (!this.shootAudio) {
        this.shootAudio = new Audio(shootSrc);
      }
      this.shootAudio.currentTime = 0; // Rembobinage pour permettre les tirs rapprochés
      this.shootAudio.volume = this.settingsStore.effectsVolume / 100;
      this.shootAudio.play().catch(() => {}); // Catch silencieux (politique autoplay navigateur)
    },

    // ----------------------------------------------------------
    // Émet l'événement socket "shoot" avec les coordonnées du tir.
    // Convertit l'index linéaire (0-99) en coordonnées (x, y) sur la grille 10x10.
    // Place immédiatement la cellule en état "pending" en attendant la réponse serveur.
    // ----------------------------------------------------------
    sendShoot(index, targetOverride = null) {
      const target = targetOverride || (this.isTeamMode ? this.currentEnemy : this.currentOpponent);
      const x = index % 10; // Colonne
      const y = Math.floor(index / 10); // Ligne

      socket.emit("shoot", {
        gameId: this.gameId,
        playerId: this.user.id,
        targetId: target.id,
        x,
        y,
      });

      // Marquage optimiste : la cellule passe à "pending" sans attendre le serveur
      this.updateGridCell(target.id, index, "pending");
    },

    // ----------------------------------------------------------
    // Applique le résultat d'un tir directement sur une grille.
    // Utilisé pour la synchronisation HTTP (pas socket).
    // Si la cible est le joueur lui-même, met à jour playerGrid.
    // ----------------------------------------------------------
    applyShot(targetId, x, y, result, positions) {
      const idx = y * 10 + x;
      const resClean = String(result).toLowerCase();

      // Son de destruction si bateau coulé
      if (resClean === "sunk" && positions && positions.length > 0) {
        this.playDestructionSound();
      }

      // Tir sur le joueur lui-même
      if (String(targetId) === String(this.user.id)) {
        const newGrid = [...this.playerGrid];
        newGrid[idx] = { ...newGrid[idx], status: resClean };
        positions?.forEach((p) => {
          const pIdx = p.y * 10 + p.x;
          if (newGrid[pIdx]) newGrid[pIdx] = { ...newGrid[pIdx], status: "sunk" };
        });
        this.playerGrid = newGrid;
        return;
      }

      // Tir sur un adversaire
      this.updateGridCell(targetId, idx, resClean, positions);
    },

    // ----------------------------------------------------------
    // Gestionnaire de l'événement socket "shot-fired".
    // Traite un tir effectué par n'importe quel joueur.
    // Si la cible est le joueur → met à jour playerGrid + vérifie la défaite.
    // Sinon → met à jour la grille de la cible concernée.
    // ----------------------------------------------------------
    onShotFired(data) {
      this.playShootSound();
      const { targetId, x, y, result, positions } = data;
      const idx = parseInt(y) * 10 + parseInt(x);
      const safeResult = result ? String(result).toLowerCase() : "pending";

      if (safeResult === "sunk" && positions && positions.length > 0) {
        this.playDestructionSound();
      }

      if (String(targetId) === String(this.user.id)) {
        // Tir reçu : mise à jour de la grille du joueur
        const newGrid = [...this.playerGrid];
        newGrid[idx] = { ...newGrid[idx], status: safeResult };
        if (positions) {
          positions.forEach((p) => {
            const pIdx = p.y * 10 + p.x;
            if (newGrid[pIdx]) newGrid[pIdx] = { ...newGrid[pIdx], status: "sunk" };
          });
        }
        this.playerGrid = newGrid;
        this.checkDefeat(); // Vérifie si tous les bateaux sont coulés
      } else {
        // Tir sur un adversaire : mise à jour de sa grille
        this.updateGridCell(targetId, idx, safeResult, positions);
      }
    },

    // ----------------------------------------------------------
    // Polling HTTP des tirs : récupère et applique tous les tirs depuis le serveur.
    //   1. incomingShots : tirs reçus par le joueur (playerGrid)
    //   2. playerShots   : tirs effectués par le joueur (grilles adverses)
    //   3. allShots      : tous les tirs (mode équipe + pending d'autres joueurs)
    //   4. alliés        : tirs reçus par les alliés (leurs grilles)
    // ----------------------------------------------------------
    async fetchEnemyShots() {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/api/games/${this.gameId}/shots?playerId=${this.user.id}`,
          { credentials: "include" },
        );
        const data = await res.json();
        if (!data || !data.success) return;

        // --- 1. Tirs entrants (sur le joueur) ---
        const incomingShots = data.incomingShots || [];
        if (incomingShots.length > 0) {
          const updatedGrid = [...this.playerGrid];
          let changed = false;

          incomingShots.forEach((s) => {
            const idx = parseInt(s.target_y) * 10 + parseInt(s.target_x);
            if (!updatedGrid[idx]) return;
            const current = updatedGrid[idx].status;
            const incoming = s.result ? String(s.result).toLowerCase() : null;

            if (!incoming) {
              // Tir non résolu : marque "pending" seulement si pas déjà résolu
              if (current !== "hit" && current !== "miss" && current !== "sunk") {
                updatedGrid[idx] = { ...updatedGrid[idx], status: "pending" };
                changed = true;
              }
              return;
            }

            // Mise à jour si le statut a changé
            if (current !== incoming) {
              updatedGrid[idx] = { ...updatedGrid[idx], status: incoming };
              changed = true;
            }

            // Propagation des positions pour les bateaux coulés
            if (incoming === "sunk" && s.positions) {
              s.positions.forEach((p) => {
                const pIdx = p.y * 10 + p.x;
                if (updatedGrid[pIdx] && updatedGrid[pIdx].status !== "sunk") {
                  updatedGrid[pIdx] = { ...updatedGrid[pIdx], status: "sunk" };
                  changed = true;
                }
              });
            }
          });

          if (changed) {
            this.playerGrid = updatedGrid;
            this.$nextTick(() => this.checkDefeat()); // Vérifie la défaite après mise à jour
          }
        }

        // --- 2. Tirs sortants (effectués par le joueur) ---
        const myShots = data.playerShots || [];
        myShots.forEach((s) => {
          if (!s.result) return;
          const idx = parseInt(s.target_y) * 10 + parseInt(s.target_x);
          // Si la cible n'est plus dans la liste, recharge les adversaires
          if (!this.opponents.find((o) => String(o.id) === String(s.target_id))) {
            this.fetchOpponents();
          }
          this.updateGridCell(s.target_id, idx, String(s.result).toLowerCase(), s.positions);
        });

        // --- 3. Tous les tirs (pending d'autres joueurs + mode équipe) ---
        if (data.allShots) {
          data.allShots.forEach((s) => {
            // Ignore les tirs du joueur lui-même et les tirs sur lui-même (déjà traités)
            if (String(s.id_player) === String(this.user.id)) return;
            if (String(s.target_id) === String(this.user.id)) return;

            const idx = parseInt(s.target_y) * 10 + parseInt(s.target_x);
            const pool = this.isTeamMode ? this.enemies : this.opponents;
            const target = pool.find((o) => String(o.id) === String(s.target_id));
            if (!target) return;

            const currentVal = target.grid[idx];
            if (s.state === "pending" && s.result === null) {
              // Tir d'un autre joueur non résolu : marque pending si case encore libre
              if (!["hit", "miss", "sunk"].includes(currentVal)) {
                this.updateGridCell(s.target_id, idx, "pending");
              }
            } else if (s.result) {
              // Tir résolu d'un autre joueur : met à jour si pas déjà résolu
              if (!["hit", "miss", "sunk"].includes(currentVal)) {
                this.updateGridCell(s.target_id, idx, String(s.result).toLowerCase(), s.positions);
              }
            }
          });
        }

        // --- 4. Mise à jour des grilles alliées (mode équipe uniquement) ---
        if (this.isTeamMode && data.allShots) {
          this.allies.forEach((ally) => {
            // Ne considère que les tirs résolus dont l'allié est la cible
            const allyShots = data.allShots.filter(
              (s) => Number(s.target_id) === Number(ally.id) && s.result && s.state === "resolved",
            );
            if (!allyShots.length) return;
            const newGrid = [...ally.grid];
            allyShots.forEach((s) => {
              const idx = parseInt(s.target_y) * 10 + parseInt(s.target_x);
              const result = String(s.result).toLowerCase();
              newGrid[idx] = result;
              if (result === "sunk" && s.positions) {
                s.positions.forEach((p) => {
                  newGrid[p.y * 10 + p.x] = "sunk";
                });
              }
            });
            ally.grid = newGrid;
          });
        }
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }

      // Remplacement des références pour déclencher la réactivité Vue sur tous les tableaux
      this.opponents = [...this.opponents];
      if (this.isTeamMode) {
        this.enemies = [...this.enemies];
        this.allies = [...this.allies];
      }
    },

    // ----------------------------------------------------------
    // Gère la fin de partie.
    // Détermine victoire/défaite/égalité.
    // Arrête tous les intervalles et les écouteurs socket.
    // ----------------------------------------------------------
    handleGameOver(payload) {
      if (this.gameOver) return; // Protection contre les appels multiples

      this.gameOver = true;
      clearInterval(this.fetchInterval);
      clearInterval(this.turnInterval);
      this.removeSocketListeners();

      let isVictory = false;
      let msg;

      if (payload.isDraw) {
        msg = "Égalité parfaite";
        this.popupIcon = "draw";
        isVictory = false;
      } else if (this.isTeamMode && payload.winnerTeam != null) {
        // Mode équipe : victoire si l'équipe gagnante est la nôtre
        isVictory = Number(payload.winnerTeam) === Number(this.myTeamNumber);
        msg = isVictory ? "Victoire" : "Défaite";
        this.popupIcon = isVictory ? "trophy" : "defeat";
      } else {
        // Mode normal : victoire si le gagnant est le joueur connecté
        isVictory = String(payload.winnerId) === String(this.user.id);
        msg = isVictory ? "Victoire" : "Défaite";
        this.popupIcon = isVictory ? "trophy" : "defeat";
      }

      this.claimReward(isVictory);
      this.showEndPopup(`${msg} !`, isVictory);
    },

    // ----------------------------------------------------------
    // Abandon volontaire de la partie.
    // Appelle l'API pour éliminer le joueur avec la raison "abandon".
    // Peut varier selon le mode : en équipe, passage en spectateur si des alliés survivent ; en solo, fin immédiate avec popup d'abandon.
    // ----------------------------------------------------------
    async abandonGame() {
      if (!this.userId) return;
      try {
        const res = await authFetch(`${API_BASE_URL}/api/games/eliminate-player`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gameId: this.gameId, playerId: this.userId, reason: "abandon" }),
        });
        const data = await res.json();
        if (!data.success) return;

        this.playerStatus = "dead";

        if (data.finished) {
          // L'abandon du joueur a mis fin à la partie
          const myTeamWon = this.isTeamMode
            ? Number(data.winner_team) === Number(this.myTeamNumber)
            : false;
          this.claimReward(myTeamWon);
          this.popupIcon = myTeamWon ? "trophy" : "abandon";
          this.showEndPopup(myTeamWon ? "Victoire !" : "Abandon confirmé.", myTeamWon);
        } else if (this.isTeamMode) {
          // Des alliés sont encore en jeu → passage en mode spectateur
          this.enterSpectatorMode();
        } else {
          this.claimReward(false);
          this.popupIcon = "abandon";
          this.showEndPopup("Abandon confirmé.", false);
        }
      } catch {
        // En cas d'erreur réseau ou serveur, on peut afficher un message d'erreur ou réessayer
      }
    },

    // ----------------------------------------------------------
    // Affiche la popup de fin de partie et fige l'état du jeu.
    // Arrête les intervalles, déconnecte les sockets, réinitialise le timer visuel.
    // ----------------------------------------------------------
    showEndPopup(msg, isVictory = false) {
      this.popupMessage = msg;
      // Icône de repli si l'appelant ne l'a pas définie : isVictory prime sur le texte du
      // message (plus fiable que chercher "Victoire", qui dépend de la langue)
      if (!this.popupIcon) {
        if (isVictory) this.popupIcon = "trophy";
        else if (msg.includes("Égalité")) this.popupIcon = "draw";
        else if (msg.toLowerCase().includes("abandon")) this.popupIcon = "abandon";
        else this.popupIcon = "defeat";
      }
      this.endPopup = true;
      this.gameOver = true;
      clearInterval(this.fetchInterval);
      clearInterval(this.turnInterval);
      clearActiveGame(); // Efface la partie active du service socket
      this.removeSocketListeners();
      this.turnTimer = 7; // Remet le timer à plein pour l'animation de sortie
      this.updateCircle();
    },

    // Passe le joueur en mode spectateur
    enterSpectatorMode() {
      this.isSpectator = true;
      this.playerStatus = "dead";
      this.selectedCell = null;
    },

    // ----------------------------------------------------------
    // Vérifie localement si le joueur a perdu.
    // Si oui, notifie l'API pour élimination officielle.
    // Le serveur renvoie le résultat final.
    // ----------------------------------------------------------
    async checkDefeat() {
      if (this.playerStatus !== "in_game") return;

      const shipCells = this.playerGrid.filter((c) => c.shipNumber > 0);
      if (!shipCells.length) return; // Grille vide (données pas encore chargées)

      // Vérifie si toutes les cases avec bateau sont en état "hit" ou "sunk"
      const allDestroyed = shipCells.every((c) => c.status === "hit" || c.status === "sunk");
      if (!allDestroyed) return;

      this.playerStatus = "dead";
      try {
        const res = await authFetch(`${API_BASE_URL}/api/games/eliminate-player`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gameId: this.gameId, playerId: this.user.id, reason: "shot" }),
        });
        const data = await res.json();
        if (!data.success) return;

        if (data.finished) {
          // La défaite du joueur a terminé la partie
          const myTeamWon = this.isTeamMode
            ? data.winner_team === this.myTeamNumber
            : data.winner_id === this.user.id;

          let msg, isVic;
          if (data.is_draw) {
            msg = "Égalité parfaite !";
            isVic = false;
            this.popupIcon = "draw";
          } else if (myTeamWon) {
            msg = "Victoire !";
            isVic = true;
            this.popupIcon = "trophy";
          } else {
            msg = "Défaite !";
            isVic = false;
            this.popupIcon = "defeat";
          }
          this.claimReward(isVic);
          this.showEndPopup(msg, isVic);
        } else if (this.isTeamMode) {
          // Des alliés survivent → passage en spectateur
          this.enterSpectatorMode();
        } else {
          this.claimReward(false);
          this.popupIcon = "defeat";
          this.showEndPopup("Tous vos bateaux sont coulés !", false);
        }
      } catch {
        // Ignore les erreurs de fetch (timeout, réseau, etc.)
      }
    },

    // ----------------------------------------------------------
    // Initialise les audios.
    // Appelé une seule fois dans mounted().
    // ----------------------------------------------------------
    initAudio() {
      this.heartbeatAudio = new Audio(heartbeatSrc);
      this.heartbeatAudio.loop = true; // Boucle infinie tant que des bateaux sont coulés
      this.heartbeatAudio.volume = this.settingsStore.effectsVolume / 100;
      this.shootAudio = new Audio(shootSrc);
      this.shootAudio.volume = this.settingsStore.effectsVolume / 100;
      this.destructionAudio = new Audio(destructionSrc);
      this.destructionAudio.volume = this.settingsStore.effectsVolume / 100;
    },

    // Tente de lancer le son heartbeat
    playHeartbeat() {
      this.heartbeatAudio?.play().catch(() => {});
    },

    // Crée et démarre le heartbeat s'il n'existe pas encore
    startHeartbeat() {
      if (this.heartbeatAudio) return;
      this.heartbeatAudio = new Audio(heartbeatSrc);
      this.heartbeatAudio.loop = true;
      this.heartbeatAudio.volume = this.settingsStore.effectsVolume / 100;
      this.heartbeatAudio.play().catch(() => {});
    },

    // Met en pause et libère l'instance heartbeatAudio
    stopHeartbeat() {
      if (this.heartbeatAudio) {
        this.heartbeatAudio.pause();
        this.heartbeatAudio = null;
      }
    },

    // ----------------------------------------------------------
    // Ajuste la vitesse de lecture du heartbeat selon les pertes.
    // Désactive l'effet si le setting est désactivé ou si la partie est finie.
    // playbackRate : 1x (0 bateau coulé) → 1.8x (tous coulés)
    // ----------------------------------------------------------
    updateHeartbeatSpeed() {
      if (!this.settingsStore.showHeartbeat) {
        this.stopHeartbeat();
        return;
      }
      if (this.lostShipsCount > 0 && !this.gameOver) {
        this.startHeartbeat();
        if (this.heartbeatAudio) {
          const ratio = Math.min(this.lostShipsCount / 5, 1);
          this.heartbeatAudio.playbackRate = 1 + ratio * 0.8;
        }
      } else {
        this.stopHeartbeat(); // Aucun bateau coulé ou partie finie
      }
    },

    // Joue le son de destruction (bateau coulé)
    playDestructionSound() {
      if (!this.destructionAudio) {
        this.destructionAudio = new Audio(destructionSrc);
      }
      this.destructionAudio.currentTime = 0;
      this.destructionAudio.volume = this.settingsStore.effectsVolume / 100;
      this.destructionAudio.play().catch(() => {});
    },

    // Ouvre la modale des paramètres in-game
    goToSettings() {
      this.showSettings = true;
    },

    // ----------------------------------------------------------
    // Retourne à la page d'accueil.
    // Nettoyage préalable du localStorage : supprime les anciennes entrées
    // "reward_claimed_*" si leur nombre dépasse 10 (évite l'accumulation).
    // ----------------------------------------------------------
    goHome() {
      const keys = Object.keys(localStorage).filter((k) => k.startsWith("reward_claimed_"));
      if (keys.length > 10) {
        keys.slice(0, keys.length - 10).forEach((k) => localStorage.removeItem(k));
      }
      this.$router.replace("/");
    },
  },
};
</script>

<style scoped>
/*  1. IMPORT & CONFIGURATION GLOBALE  */
@import url("https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&display=swap");

html,
body {
  position: relative;
  max-width: 100%;
  overflow-x: hidden;
}

/*  2. LAYOUT PRINCIPAL  */
.battle-page {
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  min-height: 100vh;
  padding: 20px;
  background: radial-gradient(
    ellipse at 30% 20%,
    var(--ocean-mid, #0d2137) 0%,
    var(--ocean-deep, #061621) 45%,
    #000 100%
  );
  color: #dff2ee;
  font-family: "Rajdhani", sans-serif;
}

.tactical-layout {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: start;
  gap: 40px;
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
}

.br-layout {
  display: grid;
  grid-template-columns: 1fr 100px 1fr;
  align-items: end;
  gap: 30px;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
}

.player-section {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0;
  width: 100%;
}

.opponent-section {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  width: 100%;
}

.player-section .grid-container,
.opponent-section .grid-container {
  width: 100%;
  max-width: 100%;
  margin: 0;
}

.player-section .grid-radar,
.opponent-section .grid-radar {
  width: 100%;
  aspect-ratio: 1 / 1;
}

.player-section .grid-label,
.opponent-section .grid-label {
  width: 100%;
  margin-bottom: 10px;
}

.br-layout .system-status {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-top: 0;
  padding-bottom: 10px;
  width: 100px;
}

/* ---- RESPONSIVE 1v1 ---- */
@media (max-width: 850px) {
  .br-layout {
    grid-template-columns: 1fr;
    align-items: center;
    max-width: 100%;
    gap: 20px;
    justify-items: center;
  }

  .player-section,
  .opponent-section {
    align-items: center;
    width: 100%;
    max-width: 400px;
  }

  .br-layout .system-status {
    order: -1;
    padding-bottom: 0;
    width: auto;
  }
}

.fleet-side,
.grid-container,
.grid-wrapper {
  min-width: 0;
}

.fleet-side {
  display: flex;
  flex-direction: column;
  gap: 30px;
  width: 100%;
}

.team-left,
.player-side {
  align-items: flex-end;
}

/* Desktop : réserve l'espace pour les tabs absolus sur les deux colonnes */
.team-left,
.team-right {
  padding-top: 50px;
}

/* team-right est le parent de référence pour les tabs absolus */
.team-right {
  position: relative;
  align-items: flex-start;
}

.enemy-side {
  align-items: flex-start;
}

/*  3. HEADER & NAVIGATION  */
.tactical-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30px;
  padding-bottom: 15px;
  border-bottom: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.2);
}

.tactical-header h1 {
  margin: 0;
  color: var(--accent, #1de9c0);
  font-size: 1.4rem;
  font-weight: 700;
  letter-spacing: 4px;
}

.header-left,
.header-right {
  display: flex;
  align-items: center;
  gap: 15px;
}

.btn-tactical {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  background: rgba(248, 113, 113, 0.1);
  border: 1px solid rgba(248, 113, 113, 0.5);
  border-radius: 4px;
  color: #f87171;
  font-family: "Rajdhani", sans-serif;
  font-size: 0.9rem;
  font-weight: 700;
  letter-spacing: 2px;
  cursor: pointer;
  transition: all 0.3s;
}

.btn-tactical:hover {
  background: #f87171;
  color: #02080d;
  box-shadow: 0 0 15px rgba(248, 113, 113, 0.6);
}

.btn-tactical.settings {
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.08);
  border-color: rgba(var(--accent-rgb, 29, 233, 192), 0.4);
  color: var(--accent, #1de9c0);
}

.btn-tactical.settings:hover {
  background: var(--accent, #1de9c0);
  color: #02080d;
  box-shadow: 0 0 15px rgba(var(--accent-rgb, 29, 233, 192), 0.5);
}

.spectator-overlay {
  position: absolute;
  top: 80px;
  left: 50%;
  z-index: 50;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 20px;
  background: rgba(248, 113, 113, 0.15);
  border: 1px solid rgba(248, 113, 113, 0.4);
  border-radius: 4px;
  color: #f87171;
  font-size: 1rem;
  font-weight: 600;
  letter-spacing: 2px;
  backdrop-filter: blur(4px);
  transform: translateX(-50%);
}

/*  4. GRILLES (RADAR & JOUEUR)  */
.grid-container {
  width: 100%;
  max-width: 380px;
  margin: 0 auto;
}

.grid-wrapper {
  padding: 8px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.03);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.18);
  border-radius: 4px;
  box-shadow:
    0 0 20px rgba(0, 0, 0, 0.5),
    0 0 30px rgba(var(--accent-rgb, 29, 233, 192), 0.04);
}

.grid-wrapper.target-focus {
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.04);
  border-color: rgba(var(--accent-rgb, 29, 233, 192), 0.25);
}

.grid-wrapper.is-targeted {
  border-color: rgba(var(--accent-rgb, 29, 233, 192), 0.55);
  box-shadow:
    0 0 15px rgba(var(--accent-rgb, 29, 233, 192), 0.18),
    0 0 40px rgba(var(--accent-rgb, 29, 233, 192), 0.06);
}

.grid-radar {
  display: grid;
  grid-template-columns: repeat(10, 1fr);
  grid-template-rows: repeat(10, 1fr);
  gap: 2px;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  aspect-ratio: 1 / 1;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.08);
}

.target-focus .grid-radar {
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.05);
}

/*  5. CELLULES & ÉTATS DE JEU  */
.cell {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  aspect-ratio: 1 / 1;
  background: rgba(var(--ocean-deep, 6, 22, 33), 0.9);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.07);
  transition: all 0.1s;
}

.target-focus .cell {
  border-color: rgba(248, 113, 113, 0.05);
}

.clickable-cell:hover:not(.hit):not(.miss):not(.sunk) {
  background: rgba(var(--brass-rgb, 200, 147, 62), 0.25);
  cursor: crosshair;
}

.player-grid .cell.ship {
  background: rgba(var(--brass-rgb, 200, 147, 62), 0.28);
  border: 1px solid rgba(var(--brass-rgb, 200, 147, 62), 0.7);
  box-shadow:
    inset 0 0 10px rgba(var(--brass-rgb, 200, 147, 62), 0.35),
    0 0 6px rgba(var(--brass-rgb, 200, 147, 62), 0.2);
}

.cell.hit {
  z-index: 1;
  background: #f87171 !important;
  border-color: #f87171;
  box-shadow: inset 0 0 15px #000;
}

.cell.miss::after {
  content: "";
  width: 6px;
  height: 6px;
  background: rgba(255, 255, 255, 0.3);
  border-radius: 50%;
}

.cell.sunk {
  background: #1a202c !important;
  border: 1px solid #2d3748;
}

.cell.sunk::after {
  content: "✕";
  color: #f87171;
  font-size: 1.2rem;
  font-weight: bold;
  opacity: 0.8;
}

.cell.selected {
  z-index: 2;
  outline: 2px solid #fbbf24;
  background: rgba(251, 191, 36, 0.2) !important;
  box-shadow: 0 0 15px rgba(251, 191, 36, 0.4);
}

.cell.pending {
  position: relative;
  background-color: rgba(245, 158, 11, 0.6) !important;
  cursor: not-allowed;
}

.cell.pending::after {
  content: "⏳";
  font-size: 12px;
}

/*  6. SYSTÈME DE CIBLAGE & LABELS  */
.grid-label {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  min-height: 2.4rem;
  color: var(--accent, #1de9c0);
  font-size: 1.1rem;
  font-weight: 600;
  letter-spacing: 2px;
}

.grid-label.enemy {
  color: #f87171;
}

.grid-label .dot {
  width: 8px;
  height: 8px;
  background: currentColor;
  border-radius: 50%;
  flex-shrink: 0;
}

.clickable-title {
  cursor: pointer;
  transition: opacity 0.2s;
}

.clickable-title:hover {
  opacity: 0.8;
}

.target-select {
  margin-left: 10px;
  padding: 4px 8px;
  background: rgba(6, 22, 33, 0.8);
  border: 1px solid rgba(248, 113, 113, 0.5);
  border-radius: 4px;
  color: #f87171;
  font-family: "Rajdhani";
  font-size: 1rem;
  outline: none;
}

.active-target {
  text-shadow: 0 0 10px rgba(248, 113, 113, 0.6);
}

.target-indicator {
  margin-left: 8px;
  color: #fca5a5;
  font-size: 0.8rem;
  animation: pulse 1s infinite alternate;
}

/*  7. MODULE TIMER  */
.system-status {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 120px;
  padding-top: 40px;
}
.timer-module {
  position: relative;
  width: 100px;
  height: 100px;
  /* Centre le SVG dans le conteneur */
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Taille fixe identique dans les deux modes */
.timer-svg {
  width: 100px;
  height: 100px;
  transform: rotate(-90deg);
  flex-shrink: 0;
}

.timer-bg {
  fill: none;
  stroke: rgba(var(--accent-rgb, 29, 233, 192), 0.15);
  stroke-width: 4;
}

.timer-bar {
  fill: none;
  stroke: var(--accent, #1de9c0);
  stroke-width: 4;
  /* circumference = 2 * π * 45 ≈ 282.74 — ne jamais modifier r sans recalculer */
  stroke-dasharray: 282.74;
  stroke-dashoffset: 0;
  stroke-linecap: round;
  filter: drop-shadow(0 0 6px var(--accent, #1de9c0));
  transition:
    stroke-dashoffset 1s linear,
    stroke 0.3s;
}

.timer-bar.timer-low {
  stroke: #f87171 !important;
  filter: drop-shadow(0 0 8px #f87171);
}

.timer-data {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  pointer-events: none;
}

.t-value {
  color: #fff;
  font-size: 1.8rem;
  font-weight: 700;
  text-shadow: 0 0 10px rgba(255, 255, 255, 0.3);
}

/*  8. ALLIÉS  */
.allies-container {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 15px;
  width: 100%;
  max-width: 380px;
}

.ally-mini-block {
  padding: 10px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.04);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.22);
  border-radius: 4px;
}

.mini-label {
  margin-bottom: 8px;
  color: var(--accent, #1de9c0);
  font-size: 0.9rem;
  letter-spacing: 1px;
}

.mini-grid {
  display: grid;
  grid-template-columns: repeat(10, 1fr);
  gap: 1px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.08);
}

.ally-cell {
  background: #030a10;
  border: none;
  cursor: default;
}

/*  9. HUD / VICTOIRE / RÉCOMPENSES  */
.hud-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(2, 8, 13, 0.85);
  backdrop-filter: blur(8px);
}

.hud-popup {
  position: relative;
  width: 90%;
  max-width: 450px;
  padding: 40px 30px;
  background: linear-gradient(
    160deg,
    rgba(var(--ocean-mid, 13, 33, 55), 0.98) 0%,
    rgba(var(--ocean-deep, 6, 22, 33), 0.99) 100%
  );
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.35);
  border-radius: 4px;
  text-align: center;
  box-shadow:
    0 0 50px rgba(0, 0, 0, 0.8),
    inset 0 0 30px rgba(var(--accent-rgb, 29, 233, 192), 0.04),
    0 0 60px rgba(var(--accent-rgb, 29, 233, 192), 0.06);
}

.glow-line {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 2px;
  background: var(--accent, #1de9c0);
  box-shadow: 0 0 15px var(--accent, #1de9c0);
}

.popup-victory {
  border-color: rgba(251, 191, 36, 0.5);
}
.popup-victory .glow-line {
  background: #fbbf24;
  box-shadow: 0 0 15px #fbbf24;
}
.popup-victory .popup-result-title {
  color: #fbbf24;
  text-shadow: 0 0 15px rgba(251, 191, 36, 0.4);
}

.popup-defeat {
  border-color: rgba(248, 113, 113, 0.5);
}
.popup-defeat .glow-line {
  background: #f87171;
  box-shadow: 0 0 15px #f87171;
}
.popup-defeat .popup-result-title {
  color: #f87171;
  text-shadow: 0 0 15px rgba(248, 113, 113, 0.4);
}

.popup-result-banner {
  margin-bottom: 25px;
}
.popup-result-icon {
  margin-bottom: 10px;
  font-size: 3.5rem;
  display: block;
}
.popup-result-title {
  font-size: 1.8rem;
  font-weight: 700;
  letter-spacing: 4px;
  margin: 0;
}

.reward-grid {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-bottom: 30px;
}

.rewards-row {
  display: flex;
  gap: 15px;
}

.reward-box {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 15px;
  padding: 15px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.05);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.2);
  border-left: 4px solid var(--accent, #1de9c0);
}

.reward-box.gold {
  border-left-color: #fbbf24;
}
.reward-box.xp {
  border-left-color: #60a5fa;
}
.reward-card-icon {
  font-size: 2rem;
}
.reward-details {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.reward-details .value {
  font-size: 1.6rem;
  font-weight: 700;
  color: #fff;
  line-height: 1;
}
.reward-box.gold .value {
  color: #fbbf24;
}
.reward-box.xp .value {
  color: #60a5fa;
}
.reward-details .label {
  margin-top: 4px;
  color: rgba(255, 255, 255, 0.6);
  font-size: 0.7rem;
  letter-spacing: 2px;
}

.levelup-gold-note {
  display: flex;
  justify-content: space-between;
  padding: 10px 15px;
  background: rgba(251, 191, 36, 0.1);
  border: 1px dashed rgba(251, 191, 36, 0.4);
  color: rgba(251, 191, 36, 0.8);
  font-size: 0.85rem;
  letter-spacing: 1px;
}

.levelup-gold-amount {
  font-weight: 700;
  color: #fbbf24;
}

.levelup-banner {
  padding: 12px;
  background: rgba(251, 191, 36, 0.15);
  border: 1px solid #fbbf24;
  color: #fbbf24;
  font-weight: 700;
  letter-spacing: 3px;
  text-shadow: 0 0 10px rgba(251, 191, 36, 0.5);
  animation: pulse 1.5s infinite alternate;
}

.xp-module {
  margin-top: 5px;
}
.xp-info {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.8rem;
  letter-spacing: 2px;
}

.xp-track {
  width: 100%;
  height: 6px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 3px;
  overflow: hidden;
}

.xp-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--accent, #1de9c0), var(--brass, #c8933e));
  box-shadow: 0 0 12px var(--accent, #1de9c0);
  transition: width 1.2s ease 0.6s;
}

.btn-radar {
  width: 100%;
  padding: 15px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.15);
  border: 1px solid var(--accent, #1de9c0);
  color: var(--accent, #1de9c0);
  font-family: "Rajdhani";
  font-size: 1.1rem;
  font-weight: 700;
  letter-spacing: 3px;
  cursor: pointer;
  transition: all 0.3s;
}

.btn-radar:hover {
  background: var(--accent, #1de9c0);
  color: #02080d;
  box-shadow: 0 0 20px rgba(var(--accent-rgb, 29, 233, 192), 0.4);
}

.rewards-loading {
  display: flex;
  justify-content: center;
  gap: 10px;
  padding: 30px 0;
}

.loading-dot {
  width: 8px;
  height: 8px;
  background: var(--brass, #c8933e);
  border-radius: 50%;
  animation: dotBounce 1s infinite;
}

.loading-dot:nth-child(2) {
  animation-delay: 0.2s;
}
.loading-dot:nth-child(3) {
  animation-delay: 0.4s;
}

/*  10. FOG OF WAR (MASQUE GRILLE)  */
.grid-zone {
  position: relative;
}

.grid-mask {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: rgba(3, 10, 16, 0.92);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.15);
  border-radius: 4px;
  backdrop-filter: blur(2px);
  pointer-events: none;
}

.grid-mask-icon {
  font-size: 1.8rem;
  opacity: 0.6;
}
.grid-mask-text {
  color: rgba(var(--accent-rgb, 29, 233, 192), 0.4);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 3px;
}
.grid-blurred {
  filter: blur(6px);
  pointer-events: none;
  user-select: none;
}

.btn-hide-grid {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  padding: 3px 10px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.08);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.3);
  border-radius: 3px;
  color: var(--accent, #1de9c0);
  font-family: "Rajdhani", sans-serif;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 1.5px;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background 0.2s,
    box-shadow 0.2s;
}

.btn-hide-grid:hover {
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.18);
  box-shadow: 0 0 8px rgba(var(--accent-rgb, 29, 233, 192), 0.2);
}

.mask-fade-enter-active,
.mask-fade-leave-active {
  transition: opacity 0.25s ease;
}
.mask-fade-enter-from,
.mask-fade-leave-to {
  opacity: 0;
}

/*  11. SETTINGS MODAL  */
.settings-modal-overlay {
  z-index: 9999;
}
.settings-modal-content {
  max-width: 400px;
  padding: 30px 25px;
}

.settings-modal-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin-bottom: 25px;
  text-align: left;
}

.settings-modal-section {
  padding: 12px 15px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.04);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.12);
  border-radius: 4px;
}

.settings-modal-label {
  margin: 0 0 10px;
  color: var(--accent, #1de9c0);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 2px;
}

.settings-modal-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.settings-modal-switch-row {
  justify-content: space-between;
}

.settings-modal-slider {
  flex: 1;
  height: 4px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.2);
  border-radius: 2px;
  outline: none;
  -webkit-appearance: none;
  appearance: none;
}

.settings-modal-slider::-webkit-slider-thumb {
  width: 14px;
  height: 18px;
  background: var(--accent, #1de9c0);
  border-radius: 1px;
  box-shadow: 0 0 5px rgba(var(--accent-rgb, 29, 233, 192), 0.5);
  cursor: pointer;
  -webkit-appearance: none;
}

.settings-modal-value {
  min-width: 46px;
  padding: 3px 8px;
  background: rgba(var(--accent-rgb, 29, 233, 192), 0.1);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.3);
  color: var(--accent, #1de9c0);
  font-family: monospace;
  font-size: 0.85rem;
  text-align: center;
}

.settings-modal-select {
  width: 100%;
  padding: 8px 12px;
  background: rgba(3, 10, 16, 0.9);
  border: 1px solid rgba(var(--accent-rgb, 29, 233, 192), 0.4);
  border-radius: 2px;
  color: var(--accent, #1de9c0);
  font-family: "Rajdhani", sans-serif;
  font-size: 0.9rem;
  letter-spacing: 1px;
  outline: none;
}

/*  12. ANIMATIONS (KEYFRAMES)  */
.damage-overlay {
  position: fixed;
  inset: 0;
  z-index: 9998;
  pointer-events: none;
  box-shadow: inset 0 0 100px rgba(150, 0, 0, 0.2);
  animation: heartbeat infinite ease-in-out;
}

.radar-ping {
  width: 12px;
  height: 12px;
  background: var(--accent, #1de9c0);
  border-radius: 50%;
  box-shadow: 0 0 15px var(--accent, #1de9c0);
  animation: ping 1.5s infinite ease-out;
}

@keyframes heartbeat {
  0% {
    opacity: 0.2;
    transform: scale(1);
  }
  20% {
    opacity: 1;
    transform: scale(1.02);
  }
  40% {
    opacity: 0.4;
    transform: scale(1);
  }
  60% {
    opacity: 0.8;
    transform: scale(1.01);
  }
  100% {
    opacity: 0.2;
    transform: scale(1);
  }
}

@keyframes ping {
  0% {
    transform: scale(0.8);
    opacity: 1;
    box-shadow: 0 0 0 0 rgba(var(--accent-rgb, 29, 233, 192), 0.7);
  }
  100% {
    transform: scale(2);
    opacity: 0;
    box-shadow: 0 0 0 10px rgba(var(--accent-rgb, 29, 233, 192), 0);
  }
}

@keyframes pulse {
  from {
    box-shadow: 0 0 5px rgba(251, 191, 36, 0.1);
  }
  to {
    box-shadow: 0 0 15px rgba(251, 191, 36, 0.3);
  }
}

@keyframes dotBounce {
  0%,
  100% {
    transform: translateY(0);
    opacity: 0.3;
  }
  50% {
    transform: translateY(-10px);
    opacity: 1;
    box-shadow: 0 0 10px var(--accent, #1de9c0);
  }
}

/*  13. RESPONSIVE  */
@media (max-width: 850px) {
  .tactical-header h1 {
    font-size: 1rem;
  }

  .btn-tactical {
    justify-content: center;
    min-width: 40px;
    padding: 8px;
  }

  .btn-text,
  .hide-label {
    display: none;
  }
  .btn-icon {
    display: block;
    margin: 0;
    font-size: 1.2rem;
  }

  .tactical-layout {
    grid-template-columns: 1fr;
    justify-items: center;
    gap: 20px;
  }

  .team-left,
  .team-right,
  .player-side,
  .enemy-side {
    align-items: center;
  }

  /* Mobile : annule le padding réservé aux tabs, les tabs repassent dans le flux */
  .team-left,
  .team-right {
    padding-top: 0;
  }

  .system-status {
    order: -1;
    padding-top: 0;
    margin: 10px 0;
    transform: scale(0.9);
  }

  .grid-container {
    max-width: 100%;
  }
  .hud-popup {
    padding: 30px 20px;
  }
  .rewards-row {
    flex-direction: column;
  }
  .btn-hide-grid {
    padding: 3px 7px;
  }
}

/* ---- ONGLETS ENNEMIS ---- */
.enemy-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  /* Desktop : sort du flux pour ne pas pousser la grille */
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  margin-bottom: 0;
}

/* Mobile : les tabs repassent dans le flux */
@media (max-width: 850px) {
  .enemy-tabs {
    position: static;
    margin-bottom: 10px;
  }
}

.enemy-tab {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 14px;
  background: rgba(248, 113, 113, 0.06);
  border: 1px solid rgba(248, 113, 113, 0.25);
  border-radius: 4px;
  color: rgba(248, 113, 113, 0.65);
  font-family: "Rajdhani", sans-serif;
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 1.5px;
  cursor: pointer;
  transition: all 0.18s;
}

.enemy-tab:hover {
  background: rgba(248, 113, 113, 0.14);
  color: #f87171;
}

.enemy-tab.active-tab {
  background: rgba(248, 113, 113, 0.18);
  border-color: #f87171;
  color: #f87171;
  box-shadow: 0 0 10px rgba(248, 113, 113, 0.2);
}

.enemy-tab.eliminated-tab {
  opacity: 0.35;
  text-decoration: line-through;
  pointer-events: none;
}

.tab-dot {
  width: 6px;
  height: 6px;
  background: currentColor;
  border-radius: 50%;
  flex-shrink: 0;
}

.tab-target-icon {
  font-size: 0.9rem;
  animation: ping 1.5s infinite ease-out;
}

/* ---- THUMBNAILS AUTRES ENNEMIS ---- */
.other-enemies-row {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(248, 113, 113, 0.12);
}

.enemy-thumb {
  flex: 1;
  min-width: 90px;
  max-width: 130px;
  cursor: pointer;
  opacity: 0.55;
  transition:
    opacity 0.2s,
    transform 0.15s;
}

.enemy-thumb:hover {
  opacity: 1;
  transform: scale(1.04);
}

.thumb-pseudo {
  display: block;
  margin-bottom: 5px;
  color: #f87171;
  font-family: "Rajdhani", sans-serif;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 1px;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.thumb-grid {
  display: grid;
  grid-template-columns: repeat(10, 1fr);
  gap: 1px;
  background: rgba(248, 113, 113, 0.08);
  border: 1px solid rgba(248, 113, 113, 0.2);
  border-radius: 2px;
}

.thumb-cell {
  aspect-ratio: 1;
  background: #030a10;
}

.thumb-cell.hit {
  background: #f87171;
}
.thumb-cell.miss {
  background: rgba(255, 255, 255, 0.08);
}
.thumb-cell.sunk {
  background: #1a202c;
}

/* ---- PANNEAU ALLIÉS ---- */
.allies-panel {
  width: 100%;
  max-width: 380px;
}

.allies-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  background: rgba(29, 233, 192, 0.05);
  border: 1px solid rgba(29, 233, 192, 0.18);
  border-radius: 4px;
  color: rgba(29, 233, 192, 0.7);
  font-family: "Rajdhani", sans-serif;
  font-size: 0.82rem;
  font-weight: 700;
  letter-spacing: 2px;
  cursor: pointer;
  transition: background 0.18s;
}

.allies-toggle:hover {
  background: rgba(29, 233, 192, 0.1);
  color: #1de9c0;
}

.toggle-chevron {
  margin-left: auto;
  display: inline-block;
  transition: transform 0.2s;
}

.toggle-chevron.rotated {
  transform: rotate(90deg);
}

.allies-slide-enter-active,
.allies-slide-leave-active {
  transition: all 0.25s ease;
  overflow: hidden;
}

.allies-slide-enter-from,
.allies-slide-leave-to {
  max-height: 0;
  opacity: 0;
}

.allies-slide-enter-to,
.allies-slide-leave-from {
  max-height: 600px;
  opacity: 1;
}
/* ============================================================
   CORRECTIFS MOBILE (ajoutés)
   ============================================================ */

/* 1. Tir RATÉ bien visible, sur PC comme sur téléphone.
   Avant : un point de 6px, blanc à 30 % d'opacité => invisible sur les petites cases d'un
   téléphone (un tir touché, lui, colore toute la case, d'où l'absence de problème).
   Maintenant : le point suit la taille de la case, est presque opaque, avec un halo, et la
   case prend une légère teinte bleue pour être repérable d'un coup d'oeil. */
.cell.miss {
  background: rgba(120, 190, 255, 0.12);
}
.cell.miss::after {
  width: 38%;
  height: 38%;
  min-width: 7px;
  min-height: 7px;
  background: rgba(235, 248, 255, 0.92);
  box-shadow:
    0 0 0 2px rgba(150, 205, 255, 0.3),
    0 0 6px rgba(150, 205, 255, 0.55);
}
.thumb-cell.miss {
  background: rgba(150, 205, 255, 0.5);
}

/* 2. Tactile : pas de zoom au double-tap (tirs rapides), pas de flash gris au toucher */
.cell,
.clickable-cell {
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  -webkit-user-select: none;
}

/* 3. Disposition téléphone : chrono compact, puis la grille de TIR, puis ma flotte (plus petite).
   Avec des tours de 7 secondes, la grille de tir ne doit pas être sous la ligne de flottaison. */
@media (max-width: 850px) {
  .battle-page {
    padding: 8px 8px 16px;
  }
  .tactical-header h1 {
    font-size: 0.85rem;
    letter-spacing: 2px;
  }
  .tactical-layout,
  .br-layout {
    gap: 10px;
  }
  .tactical-layout .system-status {
    order: -2;
    width: auto;
    margin: 0;
    transform: none;
  }
  .timer-module,
  .timer-svg {
    width: 58px;
    height: 58px;
  }
  .t-value {
    font-size: 1.05rem;
  }
  .tactical-layout .enemy-side,
  .tactical-layout .team-right {
    order: -1;
  }
  .tactical-layout .player-side,
  .tactical-layout .team-left {
    order: 0;
  }
  /* (2 classes : doit l'emporter sur « .player-section .grid-container { max-width: 100% } ») */
  .tactical-layout .main-player {
    max-width: 210px;
  }
  /* Grille d'un allié : même taille réduite que « ma flotte » (le panneau reste déroulable) */
  .allies-container {
    grid-template-columns: 1fr;
    justify-items: center;
  }
  .ally-mini-block {
    width: 100%;
    max-width: 210px;
  }
  /* La légende du bouton Masquer/Révéler était cachée sur mobile : il ne restait qu'une
     capsule vide de 16x8px. On la réaffiche, avec une cible tactile correcte. */
  .tactical-layout .main-player .grid-label {
    gap: 6px;
    font-size: 0.85rem;
    letter-spacing: 1px;
    white-space: nowrap;
  }
  .btn-hide-grid .hide-label {
    display: inline;
  }
  .btn-hide-grid {
    min-height: 28px;
    padding: 4px 10px;
  }
  /* Sélecteur de cible (battle royale), utilisé à chaque tour : cible tactile plus grande,
     et police 16px (en dessous, Safari iPhone zoome automatiquement à l'ouverture de la liste) */
  .target-select {
    min-height: 40px;
    font-size: 16px;
  }
  .grid-wrapper {
    padding: 4px;
  }
  .grid-label {
    min-height: 0;
    margin-bottom: 6px;
    font-size: 0.95rem;
    letter-spacing: 1.5px;
  }
}
</style>