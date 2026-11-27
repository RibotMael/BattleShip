export function normalizeLanguage(versionName = "French") {
  const raw = String(versionName || "").toLowerCase();
  if (raw.startsWith("fr")) return "fr";
  if (raw.startsWith("bel") || raw === "be") return "be";
  return "fr";
}

// Nombre de joueurs par id_team_mode (1v1, 2v2, 3v3, 4v4)
const TEAM_MODE_TOTAL = { 1: 2, 2: 4, 3: 6, 4: 8 };

function isBattleRoyale(game) {
  return Number(game.id_game_type) === 1 || Number(game.id_team_mode) === 5;
}

/**
 * Nombre de joueurs attendus pour une partie (null = illimité / battle royale).
 * Source de vérité unique : remplace les `switch (id_team_mode)` dupliqués dans games.js.
 */
export function totalPlayersFor(game) {
  if (isBattleRoyale(game)) return null;
  return TEAM_MODE_TOTAL[Number(game.id_team_mode)] ?? 2;
}

/** Nombre minimum de joueurs pour démarrer. */
export function minPlayersFor(game) {
  if (isBattleRoyale(game)) return 2;
  return TEAM_MODE_TOTAL[Number(game.id_team_mode)] ?? 2;
}

/** Libellé du mode d'équipe pour le lobby. */
export function teamModeLabel(game) {
  if (isBattleRoyale(game)) return "battle-royale";
  const total = TEAM_MODE_TOTAL[Number(game.id_team_mode)] ?? 2;
  return `${total / 2}v${total / 2}`;
}

// --- Anciennes fonctions (basées sur team_mode.team_size), conservées pour compatibilité ---
export function computeTotalPlayers(game, teamSize = null) {
  // Battle Royale
  if (game.id_game_type === 1) return null;

  // Solo
  if (game.id_game_type === 3) return 2;

  // Team
  if (teamSize) return teamSize * 2;

  return 2;
}

export function computeMinPlayers(game, teamSize = null) {
  if (game.id_game_type === 1) return 2;
  if (game.id_game_type === 3) return 2;
  if (teamSize) return teamSize * 2;
  return 2;
}
