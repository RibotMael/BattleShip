// ============================================================
//  Validation côté serveur des données envoyées par les clients.
//  Le client n'est jamais digne de confiance : placement, tirs et
//  éliminations sont revérifiés ici.
// ============================================================

/** Parse board_json qu'il soit stocké en texte ou déjà désérialisé par mysql2. */
export function parseBoard(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

/**
 * Valide la grille envoyée au placement.
 * @param {number[]} ships  tableau plat de 100 valeurs (0 = eau, k = numéro du bateau k)
 * @param {{size:number}[]} fleet  flotte attendue (fleetsByVersion[...])
 * @returns {string|null} message d'erreur, ou null si la grille est valide
 */
export function validateShips(ships, fleet) {
  if (!Array.isArray(ships) || ships.length !== 100) return "Grille invalide.";

  const byShip = new Map();
  for (let i = 0; i < 100; i++) {
    const v = ships[i];
    if (!Number.isInteger(v) || v < 0 || v > fleet.length)
      return "Grille invalide.";
    if (v > 0) {
      if (!byShip.has(v)) byShip.set(v, []);
      byShip.get(v).push(i);
    }
  }

  if (byShip.size !== fleet.length) return "Flotte incomplète.";

  // Les tailles des bateaux placés doivent correspondre exactement à la flotte
  const placedSizes = [...byShip.values()]
    .map((c) => c.length)
    .sort((a, b) => a - b);
  const expectedSizes = fleet.map((s) => s.size).sort((a, b) => a - b);
  if (placedSizes.some((s, i) => s !== expectedSizes[i]))
    return "Tailles de bateaux invalides.";

  // Chaque bateau doit être une ligne droite continue (horizontale ou verticale)
  for (const cells of byShip.values()) {
    if (cells.length === 1) continue;
    const xs = cells.map((i) => i % 10);
    const ys = cells.map((i) => Math.floor(i / 10));
    const sameRow = ys.every((y) => y === ys[0]);
    const sameCol = xs.every((x) => x === xs[0]);
    if (!sameRow && !sameCol) return "Bateau mal placé.";
    const axis = (sameRow ? xs : ys).slice().sort((a, b) => a - b);
    for (let i = 1; i < axis.length; i++) {
      if (axis[i] !== axis[i - 1] + 1) return "Bateau mal placé.";
    }
  }
  return null;
}

/**
 * Vrai si toutes les cases de bateaux d'un joueur ont été touchées.
 * Compte des cases DISTINCTES : plusieurs tireurs sur la même case ne comptent qu'une fois.
 */
export async function isFullySunk(db, gameId, playerId) {
  const [[boardRow]] = await db.query(
    "SELECT board_json FROM player_boards WHERE game_id = ? AND player_id = ? LIMIT 1",
    [gameId, playerId],
  );
  if (!boardRow) return false;
  const board = parseBoard(boardRow.board_json);
  const totalCells = board.flat().filter((c) => c > 0).length;
  if (totalCells === 0) return false;

  const [hits] = await db.query(
    `SELECT DISTINCT target_x, target_y FROM shots
     WHERE id_game = ? AND target_id = ? AND result IN ('hit','sunk')`,
    [gameId, playerId],
  );
  const hitShipCells = hits.filter(
    (h) => board[h.target_y]?.[h.target_x] > 0,
  ).length;
  return hitShipCells >= totalCells;
}

/**
 * Valide et enregistre un tir "pending" (résolu à la fin du tour par resolveTurn).
 * Commun au socket "shoot" et à la route HTTP POST /shoot.
 *
 * Règles vérifiées côté serveur :
 *   - coordonnées entières 0–9
 *   - partie "in_progress"
 *   - tireur et cible encore "in_game", cible ≠ tireur, pas d'allié en mode équipe
 *   - pas de doublon sur la même case
 *   - un seul tir en attente par joueur et par tour
 */
export async function registerShot(db, { gameId, playerId, targetId, x, y }) {
  gameId = Number(gameId);
  playerId = Number(playerId);
  targetId = Number(targetId);
  x = Number(x);
  y = Number(y);

  if (!gameId || !playerId || !targetId) {
    return { success: false, httpStatus: 400, message: "Paramètres manquants" };
  }
  if (![x, y].every((n) => Number.isInteger(n) && n >= 0 && n <= 9)) {
    return {
      success: false,
      httpStatus: 400,
      message: "Coordonnées invalides",
    };
  }
  if (targetId === playerId) {
    return {
      success: false,
      httpStatus: 403,
      message: "Impossible de se cibler soi-même",
    };
  }

  const [[game]] = await db.query(
    "SELECT status FROM games WHERE id_Game = ?",
    [gameId],
  );
  if (!game || game.status !== "in_progress") {
    return {
      success: false,
      httpStatus: 409,
      message: "La partie n'est pas en cours",
    };
  }

  const [players] = await db.query(
    `SELECT id_player, team_number, player_status
     FROM game_players WHERE id_game = ? AND id_player IN (?, ?)`,
    [gameId, playerId, targetId],
  );
  const shooter = players.find((p) => Number(p.id_player) === playerId);
  const target = players.find((p) => Number(p.id_player) === targetId);

  if (!shooter || shooter.player_status !== "in_game") {
    return {
      success: false,
      httpStatus: 403,
      message: "Vous ne participez pas à cette partie",
    };
  }
  if (!target || target.player_status !== "in_game") {
    return { success: false, httpStatus: 403, message: "Cible invalide" };
  }
  if (
    shooter.team_number !== null &&
    Number(shooter.team_number) === Number(target.team_number)
  ) {
    return {
      success: false,
      httpStatus: 403,
      message: "Impossible de tirer sur un allié",
    };
  }

  // Doublon exact (double-clic, reconnexion) : on renvoie l'état existant
  const [existing] = await db.query(
    `SELECT id_shot, result, state FROM shots
     WHERE id_game = ? AND target_x = ? AND target_y = ? AND target_id = ? AND id_player = ?`,
    [gameId, x, y, targetId, playerId],
  );
  if (existing.length > 0) {
    return {
      success: false,
      httpStatus: 409,
      message: "Case déjà sélectionnée ou tirée",
      result: existing[0].result,
      state: existing[0].state,
    };
  }

  // Un seul tir par tour : sinon un joueur pourrait tirer sur toute la grille
  const [[{ pending }]] = await db.query(
    "SELECT COUNT(*) AS pending FROM shots WHERE id_game = ? AND id_player = ? AND state = 'pending'",
    [gameId, playerId],
  );
  if (pending > 0) {
    return {
      success: false,
      httpStatus: 409,
      message: "Tir déjà enregistré pour ce tour",
      state: "pending",
    };
  }

  await db.query(
    `INSERT INTO shots (id_game, id_player, target_id, target_x, target_y, result, state)
     VALUES (?, ?, ?, ?, ?, NULL, 'pending')`,
    [gameId, playerId, targetId, x, y],
  );

  return { success: true, result: "pending", state: "pending", positions: [] };
}
