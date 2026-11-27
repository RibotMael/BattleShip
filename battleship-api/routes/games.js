// ============================================================
//  ROUTES GAMES — routes/games.js
//  Gère toutes les opérations REST liées aux parties de jeu.
//
//  Responsabilités :
//    - Lister les parties publiques disponibles
//    - Créer, rejoindre, quitter et supprimer une partie
//    - Gérer le placement des bateaux et le démarrage
//    - Fournir l'état des grilles, des tirs et du timer
//    - Gérer les éliminations et la fin de partie
//    - Exposer les stats d'un joueur
//
//  Préfixe monté dans index.js : /api/games
//
//  SÉCURITÉ : toutes les routes exigent un JWT valide (router.use(requireAuth)).
//  L'identité du joueur est TOUJOURS celle du token (req.user.id) : les champs
//  hostId / userId / playerId éventuellement envoyés dans le body ou la query
//  sont ignorés, afin qu'un joueur ne puisse pas agir au nom d'un autre.
// ============================================================

import express from "express";
import db from "../db.js";
import { requireAuth } from "../middleware/auth.js";

// Flotte de bateaux organisée par version linguistique (fr, be, …)
import { fleetsByVersion } from "../utils/fleets.js";
import {
  normalizeLanguage,
  totalPlayersFor,
  minPlayersFor,
  teamModeLabel,
} from "../utils/gameRules.js";
import {
  parseBoard,
  validateShips,
  isFullySunk,
  registerShot,
} from "../utils/gameValidation.js";

// Imports du serveur principal pour piloter le jeu en temps réel depuis les routes HTTP :
//   io            → instance Socket.IO (diffusion d'événements aux joueurs)
//   stopGameTimer → arrêt propre du timer d'une partie terminée
//   grantRewards  → distribution des récompenses en fin de partie
//   games         → état en mémoire des parties actives (timers, turnStartAt…)
//   startTurn     → démarrage d'un nouveau tour de jeu
import { io, stopGameTimer, grantRewards, games, startTurn } from "../index.js";

const router = express.Router();

router.use(requireAuth);

// Un joueur "actif" est un joueur qui n'a pas quitté la partie
const ACTIVE = "(player_status IS NULL OR player_status != 'left')";

// ------------------------------------------------------------
//  Helpers
// ------------------------------------------------------------

/** Nom brut de la version + clé de langue courte ("fr" / "be"). */
async function getVersionLang(id_version) {
  const [rows] = await db.query(
    "SELECT name FROM version WHERE id_Version = ?",
    [id_version],
  );
  const name = rows.length ? rows[0].name : null;
  return { name, langKey: normalizeLanguage(name || "fr") };
}

async function countActivePlayers(gameId) {
  const [[{ count }]] = await db.query(
    `SELECT COUNT(*) AS count FROM game_players WHERE id_game = ? AND ${ACTIVE}`,
    [gameId],
  );
  return count;
}

/** Numéro d'équipe du gagnant (null en mode non-équipe ou en cas d'égalité). */
async function getWinnerTeam(gameId, winnerId) {
  if (!winnerId) return null;
  const [[wp]] = await db.query(
    "SELECT team_number FROM game_players WHERE id_game = ? AND id_player = ?",
    [gameId, winnerId],
  );
  return wp?.team_number ?? null;
}

/**
 * Supprime une partie et TOUTES ses données liées (tirs, grilles, invitations,
 * joueurs) dans une transaction, puis arrête son timer.
 * Avant, seules game_players et games étaient supprimées : avec des clés étrangères,
 * la suppression échouait dès qu'une grille ou un tir existait.
 */
async function deleteGameCascade(gameId) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("DELETE FROM shots WHERE id_game = ?", [gameId]);
    await conn.query("DELETE FROM player_boards WHERE game_id = ?", [gameId]);
    await conn.query("DELETE FROM game_invites WHERE id_game = ?", [gameId]);
    await conn.query("DELETE FROM game_players WHERE id_game = ?", [gameId]);
    await conn.query("DELETE FROM games WHERE id_Game = ?", [gameId]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  stopGameTimer(gameId);
}

// ============================================================
//  GET /public
//  Retourne la liste de toutes les parties en statut "preparation"
//  dont le mode est "Public" (visibles dans le lobby).
// ============================================================
router.get("/public", async (req, res) => {
  try {
    const [rows] = await db.query(`
  SELECT 
    g.id_Game,
    g.id_creator,
    g.status,
    g.id_team_mode,
    g.id_version,
    g.id_game_type,
    u.Pseudo AS CreatorPseudo,
    COUNT(p.id_player) AS CurrentPlayers,
    v.name AS VersionName
    FROM games g
    JOIN mode m ON g.id_game_mode = m.id_Mode
    LEFT JOIN game_players p ON g.id_Game = p.id_game AND p.player_status != 'left'
    LEFT JOIN users u ON g.id_creator = u.ID_Users
    LEFT JOIN version v ON g.id_version = v.id_Version
    WHERE g.status = 'preparation' AND m.name = 'Public'
    GROUP BY g.id_Game
    ORDER BY g.id_Game DESC
  `);

    const normalizedGames = rows.map((g) => ({
      ID_Game: g.id_Game,
      CreatorPseudo: g.CreatorPseudo || "Inconnu",
      CurrentPlayers: g.CurrentPlayers,
      TotalPlayers: totalPlayersFor(g),
      Status: g.status,
      Language: normalizeLanguage(g.VersionName || "fr"),
      TeamMode: teamModeLabel(g),
    }));

    res.json({ success: true, games: normalizedGames });
  } catch (err) {
    console.error("[games/public]", err.message);
    res.status(500).json({
      success: false,
      message: "Erreur lors de la récupération des parties publiques.",
    });
  }
});

// ============================================================
//  POST /create
//  Crée une nouvelle partie et y inscrit l'hôte (= l'utilisateur du token)
//  comme premier joueur.
//
//  Corps attendu : id_game_mode, id_game_type, id_team_mode, id_version
//  (hostId et totalPlayers éventuels sont ignorés : l'hôte vient du token,
//  le nombre de joueurs est recalculé depuis le mode).
// ============================================================
router.post("/create", async (req, res) => {
  const hostId = req.user.id;
  const id_game_mode = Number(req.body.id_game_mode);
  const id_game_type = Number(req.body.id_game_type);
  const id_version = Number(req.body.id_version);
  const id_team_mode = req.body.id_team_mode
    ? Number(req.body.id_team_mode)
    : null;

  if (!id_game_mode || !id_game_type || !id_version) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres manquants" });
  }

  try {
    const totalPlayersFinal = totalPlayersFor({ id_game_type, id_team_mode });

    const [result] = await db.execute(
      `INSERT INTO games (id_creator, id_game_mode, id_game_type, id_team_mode, id_version, status)
      VALUES (?, ?, ?, ?, ?, 'preparation')`,
      [hostId, id_game_mode, id_game_type, id_team_mode, id_version],
    );
    const gameId = result.insertId;

    // Inscription automatique de l'hôte comme premier joueur actif
    await db.execute(
      "INSERT INTO game_players (id_game, id_player, player_status) VALUES (?, ?, 'in_game')",
      [gameId, hostId],
    );

    const { name, langKey } = await getVersionLang(id_version);

    res.json({
      success: true,
      game: {
        ID_Game: gameId,
        id_creator: hostId,
        id_game_mode,
        id_game_type,
        id_team_mode,
        id_version,
        TotalPlayers: totalPlayersFinal,
        status: "preparation",
        language: (name || "fr").toLowerCase(),
      },
      mode: langKey, // Clé courte pour le frontend (sélection de la flotte et des textes)
    });
  } catch (err) {
    console.error("[games/create]", err.message);
    res.status(500).json({
      success: false,
      message: "Erreur serveur lors de la création de la partie.",
    });
  }
});

// ============================================================
//  POST /join  (gameId dans le body)  et  POST /join/:id  (gameId dans l'URL)
//  Ajoute l'utilisateur du token dans une partie.
//
//  Vérifications :
//    - la partie doit exister
//    - joueur déjà présent → on confirme (reconnexion), sans le ressusciter
//      s'il est mort ou a abandonné en cours de partie
//    - nouveau joueur → la partie doit être en "preparation" et non complète
//      (avant, ces deux contrôles n'existaient pas : on pouvait rejoindre une
//      partie pleine ou déjà lancée)
// ============================================================
async function handleJoin(req, res, gameId) {
  const playerId = req.user.id;

  if (!gameId) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres manquants" });
  }

  try {
    const [[game]] = await db.query("SELECT * FROM games WHERE id_Game = ?", [
      gameId,
    ]);
    if (!game) {
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }

    const { langKey } = await getVersionLang(game.id_version);
    const gamePayload = {
      ID_Game: game.id_Game,
      status: game.status,
      id_creator: game.id_creator,
    };

    const [[existing]] = await db.query(
      "SELECT player_status FROM game_players WHERE id_player = ? AND id_game = ?",
      [playerId, gameId],
    );

    if (existing) {
      // Seul un joueur qui avait quitté le lobby peut être réactivé, et uniquement
      // tant que la partie n'a pas commencé. Un joueur "dead"/"left" en cours de
      // partie ne revient pas en jeu.
      if (existing.player_status === "left" && game.status === "preparation") {
        await db.query(
          "UPDATE game_players SET player_status = 'in_game' WHERE id_player = ? AND id_game = ?",
          [playerId, gameId],
        );
      }
      return res.json({
        success: true,
        message: "Vous êtes déjà dans la partie",
        game: gamePayload,
        mode: langKey,
      });
    }

    if (game.status !== "preparation") {
      return res
        .status(403)
        .json({ success: false, message: "La partie a déjà commencé" });
    }

    const total = totalPlayersFor(game);
    if (total !== null && (await countActivePlayers(gameId)) >= total) {
      return res
        .status(403)
        .json({ success: false, message: "La partie est complète" });
    }

    await db.query(
      "INSERT INTO game_players (id_game, id_player, player_status) VALUES (?, ?, 'in_game')",
      [gameId, playerId],
    );

    res.json({
      success: true,
      message: "Vous avez rejoint la partie avec succès !",
      game: gamePayload,
      mode: langKey,
    });
  } catch (err) {
    console.error("[games/join]", err.message);
    res.status(500).json({
      success: false,
      message: "Erreur lors de la tentative de rejoindre la partie.",
    });
  }
}

router.post("/join", (req, res) =>
  handleJoin(req, res, parseInt(req.body.gameId, 10)),
);
router.post("/join/:id", (req, res) =>
  handleJoin(req, res, parseInt(req.params.id, 10)),
);

// ============================================================
//  GET /:id
//  Récupère les détails complets d'une partie (lobby et in-game).
//
//  Retourne :
//    - game   : données brutes + ID_Game normalisé + TotalPlayers + language
//    - players: liste des joueurs avec pseudo, avatar, équipe, statut de validation
//    - fleet  : configuration de la flotte selon la langue (fleetsByVersion)
//    - mode   : clé de langue courte ("fr" / "be")
// ============================================================
router.get("/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const [gameRows] = await db.query("SELECT * FROM games WHERE id_Game = ?", [
      id,
    ]);
    if (!gameRows.length) {
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }

    const game = gameRows[0];
    const { name, langKey } = await getVersionLang(game.id_version);

    // Jointure enrichie : pseudo et avatar du joueur, numéro d'équipe, statut de validation de grille
    const [players] = await db.query(
      `SELECT 
      gp.id_player AS ID_Users, 
      u.Pseudo, 
      u.Avatar,
      gp.team_number,  
      IFNULL(pb.validated, 0) AS validated
    FROM game_players gp
    JOIN users u ON u.ID_Users = gp.id_player
    LEFT JOIN player_boards pb ON pb.game_id = gp.id_game AND pb.player_id = gp.id_player
    WHERE gp.id_game = ?`,
      [id],
    );

    const fleet = fleetsByVersion[langKey] || fleetsByVersion.fr;

    res.json({
      success: true,
      game: {
        ...game,
        ID_Game: game.id_Game, // Normalisation de la casse de la clé
        TotalPlayers: totalPlayersFor(game),
        language: name || "fr",
      },
      players,
      fleet,
      mode: langKey,
    });
  } catch (err) {
    console.error("[games/:id]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// ============================================================
//  POST /kick
//  Expulse un joueur du lobby (uniquement en phase "preparation").
//  Seul l'hôte (id_creator = utilisateur du token) peut effectuer cette action.
//
//  Corps attendu : { gameId, targetPlayerId }
// ============================================================
router.post("/kick", async (req, res) => {
  const hostId = req.user.id;
  const gameId = Number(req.body.gameId);
  const targetPlayerId = Number(req.body.targetPlayerId);

  if (!gameId || !targetPlayerId) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres manquants" });
  }

  try {
    const [[game]] = await db.query(
      "SELECT id_creator, status FROM games WHERE id_Game = ?",
      [gameId],
    );
    if (!game || Number(game.id_creator) !== hostId) {
      return res
        .status(403)
        .json({ success: false, message: "Action non autorisée" });
    }
    if (game.status !== "preparation") {
      return res
        .status(409)
        .json({ success: false, message: "La partie a déjà commencé" });
    }
    if (targetPlayerId === hostId) {
      return res
        .status(400)
        .json({ success: false, message: "L'hôte ne peut pas s'expulser" });
    }

    await db.query(
      "DELETE FROM game_players WHERE id_game = ? AND id_player = ?",
      [gameId, targetPlayerId],
    );

    res.json({ success: true, message: "Joueur éjecté" });
  } catch (err) {
    console.error("[games/kick]", err.message);
    res
      .status(500)
      .json({ success: false, message: "Erreur lors de l'expulsion" });
  }
});

// ============================================================
//  POST /assign-team
//  Assigne un joueur à une équipe dans le lobby.
//  Seul l'hôte peut modifier les équipes, et seulement en "preparation".
//
//  Corps attendu : { gameId, playerId, team }  (team : entier 1–8 ou null)
// ============================================================
router.post("/assign-team", async (req, res) => {
  const hostId = req.user.id;
  const gameId = Number(req.body.gameId);
  const playerId = Number(req.body.playerId);
  const team =
    req.body.team === null || req.body.team === undefined
      ? null
      : Number(req.body.team);

  if (
    !gameId ||
    !playerId ||
    (team !== null && !(Number.isInteger(team) && team >= 1 && team <= 8))
  ) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres invalides" });
  }

  try {
    const [[game]] = await db.query(
      "SELECT id_creator, status FROM games WHERE id_Game = ?",
      [gameId],
    );
    if (!game || Number(game.id_creator) !== hostId) {
      return res.status(403).json({
        success: false,
        message: "Action non autorisée. Seul l'hôte peut modifier les équipes.",
      });
    }
    if (game.status !== "preparation") {
      return res
        .status(409)
        .json({ success: false, message: "La partie a déjà commencé" });
    }

    const [upd] = await db.query(
      "UPDATE game_players SET team_number = ? WHERE id_game = ? AND id_player = ?",
      [team, gameId, playerId],
    );
    if (upd.affectedRows === 0) {
      return res
        .status(404)
        .json({
          success: false,
          message: "Joueur non trouvé dans cette partie",
        });
    }

    res.json({ success: true, message: "Équipe mise à jour" });
  } catch (err) {
    console.error("[games/assign-team]", err.message);
    res
      .status(500)
      .json({ success: false, message: "Erreur lors de l'assignation" });
  }
});

// ============================================================
//  POST /start
//  Passe la partie du statut "preparation" au statut "placement"
//  (phase de placement des bateaux). Seul l'hôte peut démarrer.
//
//  Corps attendu : { gameId }
//
//  Vérifications :
//    - la partie existe et l'utilisateur du token en est l'hôte
//    - nombre de joueurs actifs ≥ minimum requis (2 pour 1v1/battle-royale,
//      4/6/8 pour les modes équipe)
//    - transition atomique preparation → placement (idempotente si déjà en placement)
//
//  Note : ne démarre pas le timer — c'est la validation des grilles
//  (/place-ships) qui déclenche 'in_progress' + startTurn().
// ============================================================
router.post("/start", async (req, res) => {
  const userId = req.user.id;
  const gameId = Number(req.body.gameId);

  if (!gameId) {
    return res
      .status(400)
      .json({ success: false, message: "ID de partie manquant" });
  }

  try {
    const [[game]] = await db.query("SELECT * FROM games WHERE id_Game = ?", [
      gameId,
    ]);
    if (!game) {
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }
    if (Number(game.id_creator) !== userId) {
      return res.status(403).json({ success: false, message: "Non autorisé" });
    }

    // Déjà démarrée : on confirme sans rien refaire (double-clic, rafraîchissement)
    if (game.status === "placement") {
      return res.json({ success: true, message: "Partie démarrée !" });
    }
    if (game.status !== "preparation") {
      return res
        .status(409)
        .json({
          success: false,
          message: "La partie ne peut plus être démarrée",
        });
    }

    const count = await countActivePlayers(gameId);
    const minPlayers = minPlayersFor(game);
    if (count < minPlayers) {
      return res.status(400).json({
        success: false,
        message: `Nombre de joueurs insuffisant (${count}/${minPlayers})`,
      });
    }

    await db.query(
      "UPDATE games SET status = 'placement' WHERE id_Game = ? AND status = 'preparation'",
      [gameId],
    );

    res.json({ success: true, message: "Partie démarrée !" });
  } catch (err) {
    console.error("[games/start]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// ============================================================
//  POST /leave
//  Gère le départ volontaire de l'utilisateur du token d'une partie en lobby.
//
//  Corps attendu : { gameId }
//
//  Deux cas distincts :
//    1. L'hôte quitte → suppression complète de la partie et de ses données
//    2. Un joueur normal quitte → suppression de sa seule ligne game_players
//       Si la partie est "in_progress" et que le nombre de joueurs restants
//       tombe sous le minimum requis, la partie repasse en "preparation"
// ============================================================
router.post("/leave", async (req, res) => {
  const playerId = req.user.id;
  const gameId = Number(req.body.gameId);

  if (!gameId) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres manquants" });
  }

  try {
    const [[game]] = await db.query(
      "SELECT id_creator, status, id_team_mode, id_game_type FROM games WHERE id_Game = ?",
      [gameId],
    );
    if (!game) {
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }

    if (Number(game.id_creator) === playerId) {
      // L'hôte quitte : dissolution complète de la partie
      await deleteGameCascade(gameId);
      return res.json({
        success: true,
        message: "Partie supprimée par l'hôte",
      });
    }

    const [[member]] = await db.query(
      "SELECT 1 AS present FROM game_players WHERE id_game = ? AND id_player = ?",
      [gameId, playerId],
    );
    if (!member) {
      return res
        .status(404)
        .json({
          success: false,
          message: "Joueur non trouvé dans cette partie",
        });
    }

    await db.query(
      "DELETE FROM game_players WHERE id_game = ? AND id_player = ?",
      [gameId, playerId],
    );

    // Si la partie est en cours, vérifie si le seuil minimum de joueurs est toujours atteint
    if (game.status === "in_progress") {
      const [[{ count }]] = await db.query(
        "SELECT COUNT(*) AS count FROM game_players WHERE id_game = ?",
        [gameId],
      );
      if (count < minPlayersFor(game)) {
        await db.query(
          "UPDATE games SET status = 'preparation' WHERE id_Game = ?",
          [gameId],
        );
      }
    }

    const [[{ count: remaining }]] = await db.query(
      "SELECT COUNT(*) AS count FROM game_players WHERE id_game = ?",
      [gameId],
    );
    return res.json({
      success: true,
      message: "Vous avez quitté la partie",
      remainingPlayers: remaining,
    });
  } catch (err) {
    console.error("[games/leave]", err.message);
    res.status(500).json({
      success: false,
      message: "Erreur serveur lors du départ du joueur",
    });
  }
});

// ============================================================
//  GET /:gameId/timer
//  Retourne le temps restant dans le tour en cours.
//  Utilisé par le client pour resynchroniser son timer local
//  après une reconnexion ou une dérive de plus de 1.5s.
//
//  Si la partie n'est pas "in_progress" ou si le timestamp est absent,
//  retourne timeLeft = 7 et turnStartAt = null (état neutre).
// ============================================================
router.get("/:gameId/timer", async (req, res) => {
  const { gameId } = req.params;
  try {
    const [[game]] = await db.query(
      "SELECT last_turn_timestamp, status FROM games WHERE id_Game = ?",
      [gameId],
    );

    if (!game) {
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }

    // Retour neutre si la partie n'a pas encore de tour en cours
    if (!game.last_turn_timestamp || game.status !== "in_progress") {
      return res.json({ success: true, timeLeft: 7, turnStartAt: null });
    }

    const turnStartMs = game.last_turn_timestamp * 1000; // Conversion Unix → millisecondes
    const elapsed = (Date.now() - turnStartMs) / 1000; // Temps écoulé en secondes
    const timeLeftRaw = Math.max(0, 7 - elapsed); // Temps restant brut (peut être décimal)

    res.json({
      success: true,
      timeLeft: Math.ceil(timeLeftRaw),
      turnStartAt: turnStartMs, // Pour que le client puisse recalculer lui-même
    });
  } catch (err) {
    console.error("[timer route]", err.message);
    res.status(500).json({ success: false });
  }
});

// ============================================================
//  DELETE /delete/:gameId
//  Supprime définitivement une partie et toutes ses données.
//  Seul l'hôte (id_creator = utilisateur du token) peut supprimer.
// ============================================================
router.delete("/delete/:gameId", async (req, res) => {
  const gameId = Number(req.params.gameId);
  const playerId = req.user.id;

  if (!gameId) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres manquants" });
  }

  try {
    const [[game]] = await db.query(
      "SELECT id_creator FROM games WHERE id_Game = ?",
      [gameId],
    );
    if (!game) {
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }
    if (Number(game.id_creator) !== playerId) {
      return res
        .status(403)
        .json({
          success: false,
          message: "Seul l'hôte peut supprimer la partie",
        });
    }

    await deleteGameCascade(gameId);
    res.json({ success: true, message: "Partie supprimée avec succès" });
  } catch (err) {
    console.error("[games/delete]", err.message);
    res.status(500).json({
      success: false,
      message: "Erreur serveur lors de la suppression de la partie",
    });
  }
});

// ============================================================
//  POST /place-ships
//  Enregistre la grille de placement de l'utilisateur du token
//  et déclenche le début de la partie si tous les joueurs sont prêts.
//
//  Corps attendu : { gameId, ships }
//    ships → tableau plat de 100 valeurs (0 = eau, >0 = numéro du bateau)
//
//  Vérifications serveur (le client n'est pas digne de confiance) :
//    - la partie est en phase "placement" et le joueur y participe
//    - la grille respecte EXACTEMENT la flotte de la version (nombre, tailles,
//      bateaux en ligne droite continue) : impossible de tricher avec 1 seul bateau
//
//  Démarrage : transition atomique placement → in_progress. Si deux joueurs
//  valident en même temps, un seul déclenche le premier tour.
// ============================================================
router.post("/place-ships", async (req, res) => {
  const playerId = req.user.id;
  const gameId = Number(req.body.gameId);
  const { ships } = req.body;

  if (!gameId || !Array.isArray(ships)) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres invalides" });
  }

  try {
    const [[game]] = await db.query("SELECT * FROM games WHERE id_Game = ?", [
      gameId,
    ]);
    if (!game) {
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }
    if (game.status !== "placement") {
      return res
        .status(409)
        .json({
          success: false,
          message: "La partie n'est pas en phase de placement",
        });
    }

    const [[member]] = await db.query(
      `SELECT 1 AS present FROM game_players WHERE id_game = ? AND id_player = ? AND ${ACTIVE}`,
      [gameId, playerId],
    );
    if (!member) {
      return res
        .status(403)
        .json({
          success: false,
          message: "Vous ne participez pas à cette partie",
        });
    }

    // Validation de la grille contre la flotte de la version de la partie
    const { langKey } = await getVersionLang(game.id_version);
    const fleet = fleetsByVersion[langKey] || fleetsByVersion.fr;
    const invalid = validateShips(ships, fleet);
    if (invalid) {
      return res.status(400).json({ success: false, message: invalid });
    }

    // Conversion du tableau plat (100 éléments) en grille 2D 10×10
    const board2D = [];
    for (let y = 0; y < 10; y++) {
      board2D.push(ships.slice(y * 10, (y + 1) * 10));
    }
    const boardJson = JSON.stringify(board2D);

    // UPSERT : mise à jour si la grille existe déjà, sinon insertion
    const [existing] = await db.query(
      "SELECT id FROM player_boards WHERE game_id = ? AND player_id = ?",
      [gameId, playerId],
    );
    if (existing.length) {
      await db.query(
        "UPDATE player_boards SET board_json = ?, validated = 1 WHERE game_id = ? AND player_id = ?",
        [boardJson, gameId, playerId],
      );
    } else {
      await db.query(
        "INSERT INTO player_boards (game_id, player_id, board_json, validated) VALUES (?, ?, ?, 1)",
        [gameId, playerId, boardJson],
      );
    }

    // Joueurs ACTIFS de cette partie ayant validé leur grille
    const [[{ ready }]] = await db.query(
      `SELECT COUNT(DISTINCT pb.player_id) AS ready
       FROM player_boards pb
       JOIN game_players gp ON gp.id_game = pb.game_id AND gp.id_player = pb.player_id
       WHERE pb.game_id = ? AND pb.validated = 1
         AND (gp.player_status IS NULL OR gp.player_status != 'left')`,
      [gameId],
    );
    const totalPlayers = Math.max(2, await countActivePlayers(gameId));

    // Démarrage automatique quand tous les joueurs ont validé leur grille
    if (ready >= totalPlayers) {
      const now = Math.floor(Date.now() / 1000); // Timestamp Unix en secondes

      // Transition ATOMIQUE : un seul appel concurrent obtient affectedRows = 1
      const [upd] = await db.query(
        `UPDATE games
         SET status = 'in_progress', current_round = 1, last_turn_timestamp = ?
         WHERE id_Game = ? AND status = 'placement'`,
        [now, gameId],
      );

      if (upd.affectedRows > 0) {
        // Activation des joueurs encore présents
        await db.query(
          `UPDATE game_players SET player_status = 'in_game'
           WHERE id_game = ? AND ${ACTIVE}`,
          [gameId],
        );

        const sId = String(gameId);
        // Anti-doublon : ne démarre le timer que si aucun n'est déjà actif
        if (!games[sId] || !games[sId].timer) {
          io.to(sId).emit("game-started", { timeLeft: 7 });
          startTurn(gameId);
        }
      }
    }

    res.json({ success: true, message: "Bateaux validés avec succès !" });
  } catch (err) {
    console.error("[games/place-ships]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// ============================================================
//  GET /:gameId/board
//  Retourne la grille de placement de l'utilisateur du token (tableau 2D).
//
//  SÉCURITÉ : on ne renvoie JAMAIS la grille d'un autre joueur. Avant, le paramètre
//  ?playerId permettait de lire la position des bateaux de n'importe quel adversaire.
//  Si un playerId différent du token est fourni, la requête est refusée.
// ============================================================
router.get("/:gameId/board", async (req, res) => {
  const { gameId } = req.params;
  const playerId = req.user.id;

  if (!gameId || gameId === "null" || gameId === "undefined") {
    return res
      .status(400)
      .json({ success: false, message: "ID de partie ou de joueur invalide." });
  }
  if (
    req.query.playerId !== undefined &&
    Number(req.query.playerId) !== playerId
  ) {
    return res.status(403).json({ success: false, message: "Accès interdit." });
  }

  try {
    const [rows] = await db.query(
      "SELECT board_json FROM player_boards WHERE game_id = ? AND player_id = ? LIMIT 1",
      [gameId, playerId],
    );

    if (rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Aucun plateau trouvé." });
    }

    let finalBoard;
    try {
      finalBoard = parseBoard(rows[0].board_json);
    } catch {
      return res
        .status(500)
        .json({
          success: false,
          message: "Format de plateau invalide en base.",
        });
    }

    res.json({ success: true, board: finalBoard });
  } catch (err) {
    console.error("[games/board]", err.message);
    res
      .status(500)
      .json({ success: false, message: "Erreur interne serveur." });
  }
});

// ============================================================
//  POST /shoot
//  Version HTTP du tir (alternative à l'événement socket "shoot").
//  Le tireur est l'utilisateur du token. Validation complète dans
//  registerShot() (partie en cours, joueurs vivants, pas d'allié, un tir par tour…).
//  La résolution (hit/miss/sunk) reste faite par resolveTurn() en fin de tour.
// ============================================================
router.post("/shoot", async (req, res) => {
  const { gameId, targetId, x, y } = req.body;

  if (!gameId || !targetId || x == null || y == null) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres manquants" });
  }

  try {
    const { httpStatus, ...result } = await registerShot(db, {
      gameId,
      playerId: req.user.id,
      targetId,
      x,
      y,
    });

    if (!result.success) {
      return res.status(httpStatus || 400).json(result);
    }
    res.json({ ...result, gameOver: false });
  } catch (err) {
    console.error("[games/shoot]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// ============================================================
//  GET /:gameId/shots
//  Retourne l'historique complet des tirs d'une partie,
//  catégorisé en trois listes pour le client (relatif à l'utilisateur du token) :
//    incomingShots → tirs reçus par le joueur
//    playerShots   → tirs effectués par le joueur
//    allShots      → tous les tirs de la partie (équipe, "pending" des autres joueurs)
//
//  Pour les tirs "sunk", ajoute positions[] (toutes les cases du bateau coulé).
// ============================================================
router.get("/:gameId/shots", async (req, res) => {
  const { gameId } = req.params;
  const playerId = req.user.id;

  try {
    const [shots] = await db.query(
      `SELECT id_player, target_id, target_x, target_y, result, state
       FROM shots
       WHERE id_game = ?`,
      [gameId],
    );

    // Cache des grilles pour enrichir les tirs "sunk" avec les positions
    const targetIds = [...new Set(shots.map((s) => s.target_id))];
    const boardCache = {};
    await Promise.all(
      targetIds.map(async (tid) => {
        const [rows] = await db.query(
          "SELECT board_json FROM player_boards WHERE game_id = ? AND player_id = ?",
          [gameId, tid],
        );
        if (rows.length) boardCache[tid] = parseBoard(rows[0].board_json);
      }),
    );

    const enhancedShots = shots.map((s) => {
      const shot = {
        ...s,
        target_x: Number(s.target_x),
        target_y: Number(s.target_y),
        id_player: Number(s.id_player),
        target_id: Number(s.target_id),
      };

      // Pour un bateau coulé, ajoute toutes les cases de ce bateau (même valeur sur la grille)
      if (shot.result === "sunk") {
        const board = boardCache[shot.target_id];
        if (board) {
          const cellValue = board[shot.target_y][shot.target_x];
          const positions = [];
          board.forEach((row, yIdx) =>
            row.forEach((cell, xIdx) => {
              if (cell === cellValue && cell > 0)
                positions.push({ x: xIdx, y: yIdx });
            }),
          );
          shot.positions = positions;
        }
      }
      return shot;
    });

    res.json({
      success: true,
      incomingShots: enhancedShots.filter((s) => s.target_id === playerId),
      playerShots: enhancedShots.filter((s) => s.id_player === playerId),
      allShots: enhancedShots,
    });
  } catch (err) {
    console.error("[games/shots]", err.message);
    res.status(500).json({
      success: false,
      message: "Erreur serveur",
      incomingShots: [],
      playerShots: [],
    });
  }
});

// ============================================================
//  GET /:gameId/opponents
//  Retourne la liste des adversaires encore en jeu (player_status = 'in_game')
//  avec leur numéro d'équipe, pour initialiser les grilles côté client.
//  Retourne également myTeamNumber (alliés vs ennemis en mode équipe).
// ============================================================
router.get("/:gameId/opponents", async (req, res) => {
  const { gameId } = req.params;
  const playerId = req.user.id;

  try {
    const [players] = await db.query(
      `SELECT u.ID_Users as id, u.pseudo, gp.team_number
       FROM users u
       JOIN game_players gp ON u.ID_Users = gp.id_player
       WHERE gp.id_game = ?
       AND u.ID_Users != ?
       AND gp.player_status = 'in_game'`,
      [gameId, playerId],
    );

    const [[myPlayer]] = await db.query(
      "SELECT team_number FROM game_players WHERE id_game = ? AND id_player = ?",
      [gameId, playerId],
    );

    res.json({
      success: true,
      opponents: players,
      myTeamNumber: myPlayer?.team_number ?? null, // null si mode non-équipe
    });
  } catch (err) {
    console.error("[games/opponents]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// ============================================================
//  POST /eliminate-player
//  Élimine l'utilisateur du token (abandon, ou tous ses bateaux coulés)
//  et gère la fin de partie si nécessaire.
//
//  Corps attendu : { gameId, reason }
//    reason : "abandon" → statut "left" | "shot" → statut "dead"
//
//  Corrections de sécurité / cohérence :
//    - un joueur ne peut éliminer QUE lui-même (avant : n'importe quel playerId,
//      donc n'importe qui pouvait éliminer un adversaire)
//    - reason "shot" n'est accepté que si le serveur constate que tous les
//      bateaux du joueur sont réellement coulés
//    - la fin de partie est ATOMIQUE (partie verrouillée FOR UPDATE, transition
//      in_progress → finished) : les récompenses ne sont distribuées qu'une fois.
//      Avant, resolveTurn() ET cette route pouvaient chacune appeler grantRewards,
//      doublant l'or et l'XP à la fin d'une partie gagnée par les tirs.
//    - si la partie est déjà terminée, on renvoie simplement le résultat enregistré
// ============================================================
router.post("/eliminate-player", async (req, res) => {
  const playerId = req.user.id;
  const gameId = Number(req.body.gameId);
  const { reason } = req.body;

  if (!gameId || !["abandon", "shot"].includes(reason)) {
    return res
      .status(400)
      .json({ success: false, message: "Paramètres invalides" });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // Verrou de la partie : sérialise les éliminations simultanées et la fin de partie
    const [[game]] = await conn.query(
      "SELECT status, winner_id FROM games WHERE id_Game = ? FOR UPDATE",
      [gameId],
    );
    if (!game) {
      await conn.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }

    const [[me]] = await conn.query(
      "SELECT player_status, team_number FROM game_players WHERE id_game = ? AND id_player = ?",
      [gameId, playerId],
    );
    if (!me) {
      await conn.rollback();
      return res
        .status(404)
        .json({
          success: false,
          message: "Joueur non trouvé dans cette partie",
        });
    }

    // Partie déjà terminée (ex. par resolveTurn) : on renvoie le résultat, sans rien rejouer
    if (game.status === "finished") {
      await conn.commit();
      const winnerTeam = await getWinnerTeam(gameId, game.winner_id);
      return res.json({
        success: true,
        finished: true,
        winner_id: game.winner_id,
        winner_team: winnerTeam,
        is_draw: game.winner_id === null && winnerTeam === null,
      });
    }

    // Une élimination "par les tirs" doit être confirmée par l'état réel des grilles
    if (reason === "shot" && !(await isFullySunk(conn, gameId, playerId))) {
      await conn.rollback();
      return res
        .status(400)
        .json({
          success: false,
          message: "Tous vos bateaux ne sont pas coulés.",
        });
    }

    // Statut BDD : "left" pour abandon volontaire, "dead" pour élimination par tirs
    const newStatus = reason === "abandon" ? "left" : "dead";
    const [upd] = await conn.query(
      `UPDATE game_players SET player_status = ?
       WHERE id_game = ? AND id_player = ? AND (player_status = 'in_game' OR player_status IS NULL)`,
      [newStatus, gameId, playerId],
    );
    const statusChanged = upd.affectedRows > 0;

    // État de TOUS les joueurs pour évaluer la condition de fin de partie
    const [players] = await conn.query(
      "SELECT id_player, player_status, team_number FROM game_players WHERE id_game = ?",
      [gameId],
    );
    const alivePlayers = players.filter((p) => p.player_status === "in_game");
    const isTeamMode = players.some((p) => p.team_number !== null);

    let finished = false;
    let winnerId = null;
    let winnerTeam = null;
    let isDraw = false;

    // La fin de partie n'a de sens que pendant la phase de jeu
    if (game.status === "in_progress") {
      if (isTeamMode) {
        const aliveTeams = [
          ...new Set(
            alivePlayers.map((p) => p.team_number).filter((t) => t !== null),
          ),
        ];
        if (aliveTeams.length === 0) {
          finished = true;
          isDraw = true;
        } else if (aliveTeams.length === 1) {
          finished = true;
          winnerTeam = aliveTeams[0];
          winnerId =
            alivePlayers.find((p) => p.team_number === winnerTeam)?.id_player ??
            null;
        }
      } else if (alivePlayers.length === 0) {
        finished = true;
        isDraw = true;
      } else if (alivePlayers.length === 1) {
        finished = true;
        winnerId = alivePlayers[0].id_player;
      }

      if (finished) {
        await conn.query(
          "UPDATE games SET status='finished', winner_id=? WHERE id_Game=? AND status='in_progress'",
          [winnerId, gameId],
        );
      }
    }

    await conn.commit(); // Validation de la transaction avant les actions socket

    // Actions post-commit : exécutées seulement si la transaction a réussi
    if (finished) {
      stopGameTimer(gameId);
      await grantRewards(gameId, winnerId, winnerTeam, isDraw);
      io.to(String(gameId)).emit("game-over", {
        winnerId,
        winnerTeam,
        isDraw,
        gameId: String(gameId),
      });
    } else if (statusChanged) {
      // Notifie les autres joueurs seulement si l'élimination vient d'avoir lieu
      // (resolveTurn() a déjà notifié les éliminations par tirs)
      io.to(String(gameId)).emit("player-eliminated", {
        playerId,
        reason,
        teamNumber: me.team_number ?? null,
        aliveCount: alivePlayers.length,
      });
    }

    return res.json({
      success: true,
      finished,
      winner_id: winnerId,
      winner_team: winnerTeam,
      is_draw: isDraw,
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error("[games/eliminate-player]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  } finally {
    conn.release(); // Libération de la connexion vers le pool dans tous les cas
  }
});

// ============================================================
//  GET /:id/status
//  Vérifie le statut actuel d'une partie et retourne le résultat
//  si elle est terminée (polling de secours du client si l'événement
//  socket "game-over" n'a pas été reçu).
// ============================================================
router.get("/:id/status", async (req, res) => {
  const gameId = req.params.id;

  try {
    const [gameRows] = await db.query(
      "SELECT status, winner_id FROM games WHERE id_Game = ?",
      [gameId],
    );

    if (!gameRows.length) {
      return res
        .status(404)
        .json({ success: false, message: "Partie introuvable" });
    }

    const game = gameRows[0];

    if (game.status === "finished") {
      // Arrête le timer si encore actif (idempotent)
      stopGameTimer(gameId);

      return res.json({
        success: true,
        status: "finished",
        winner_id: game.winner_id,
        winner_team: await getWinnerTeam(gameId, game.winner_id),
      });
    }

    return res.json({ success: true, status: game.status });
  } catch (err) {
    console.error("[games/status]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// ============================================================
//  GET /:id/stats
//  Retourne les statistiques courantes d'un joueur (gold, XP, niveau).
//  :id correspond à l'ID du joueur (pas de la partie).
// ============================================================
router.get("/:id/stats", async (req, res) => {
  const playerId = parseInt(req.params.id, 10);
  if (!playerId) return res.status(400).json({ success: false });

  try {
    const [rows] = await db.query(
      "SELECT Gold, xp, niveau FROM users WHERE ID_Users = ?",
      [playerId],
    );
    if (!rows.length) return res.status(404).json({ success: false });

    return res.json({
      success: true,
      gold: rows[0].Gold,
      xp: rows[0].xp,
      level: rows[0].niveau,
    });
  } catch {
    return res.status(500).json({ success: false });
  }
});

export default router;
