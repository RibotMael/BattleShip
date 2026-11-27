// ============================================================
//  POINT D'ENTRÉE PRINCIPAL DU SERVEUR — server.js
//  Serveur Express + Socket.IO pour le jeu BattleShip multijoueur.
//
//  Responsabilités :
//    - Configurer Express (CORS, sécurité, body parsing, rate limiting)
//    - Créer le serveur HTTP et l'instance Socket.IO
//    - Gérer la logique des tours (timer, résolution des tirs, fin de partie)
//    - Distribuer les récompenses (gold, XP, level-up) en fin de partie
//    - Gérer les événements temps réel via Socket.IO
//    - Monter toutes les routes API REST
// ============================================================

import express from "express";
import http from "http";
import cors from "cors";
import dotenv from "dotenv";
import { Server } from "socket.io";
import db from "./db.js";
import rateLimit from "express-rate-limit";
import { verifyToken } from "./middleware/auth.js";
import { registerShot, parseBoard } from "./utils/gameValidation.js";
import { computeLevel } from "./utils/levelHelpers.js";

// Charge les variables d'environnement depuis le fichier .env
dotenv.config();

// ============================================================
//  VÉRIFICATION DES VARIABLES D'ENVIRONNEMENT CRITIQUES
//  Le serveur refuse de démarrer sans ces secrets.
//  JWT_SECRET      : signature des tokens d'authentification
//  INTERNAL_SECRET : authentification entre services internes
// ============================================================
if (!process.env.JWT_SECRET) {
  console.error("❌ JWT_SECRET manquant dans .env — arrêt du serveur.");
  process.exit(1);
}
if (!process.env.INTERNAL_SECRET) {
  console.error("❌ INTERNAL_SECRET manquant dans .env — arrêt du serveur.");
  process.exit(1);
}

// ============================================================
//  IMPORTS DES ROUTES
//  Chaque fichier de route gère une ressource ou une fonctionnalité.
// ============================================================
import authRoutes from "./routes/auth.js"; // Inscription, connexion, JWT
import userProfileRoutes from "./routes/user.js"; // Profil utilisateur
import checkPseudoRoute from "./api/check-pseudo.js"; // Vérification de disponibilité du pseudo
import avatarRouter from "./api/avatar.js"; // Upload et gestion de l'avatar
import friendsRouter from "./routes/friends.js"; // Système d'amis
import invitationsRouter from "./routes/invitations.js"; // Invitations en partie
import gamesRouter from "./routes/games.js"; // Parties : création, état, tirs, résultats
import shopRoutes from "./routes/shop.js"; // Boutique (thèmes, cosmétiques)

// Création de l'application Express
const app = express();

// Création du serveur HTTP à partir d'Express (nécessaire pour Socket.IO)
const server = http.createServer(app);

// Mapping userId → Set de socketIds : un joueur peut avoir plusieurs onglets ouverts.
// Il n'est marqué hors-ligne que lorsque son DERNIER socket se ferme.
const userSocketMap = {};

/* ==========================
   MIDDLEWARE CORS
   Contrôle les origines autorisées à interroger l'API.
   - Environnement local : localhost:5173 (dev Vite) et 127.0.0.1:5173
   - Production : domaine Vercel du frontend
   - Tout autre localhost est également accepté (flexibilité dev)
========================== */
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://battle-ship-seven.vercel.app",
  process.env.FRONTEND_URL &&
    process.env.FRONTEND_URL.trim().replace(/\/+$/, ""),
].filter(Boolean);

// Autorise uniquement localhost / 127.0.0.1 (avec port optionnel), pas tout domaine
// qui "contient" localhost (ex. https://localhost.attaquant.com).
const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

app.use(
  cors({
    origin: function (origin, callback) {
      // Les requêtes sans origine (ex. outils REST, Postman) sont acceptées
      if (!origin) return callback(null, true);
      if (allowedOrigins.indexOf(origin) !== -1) return callback(null, true);
      // Accepte n'importe quel port de localhost pour le développement local
      if (LOCAL_ORIGIN_RE.test(origin)) return callback(null, true);
      return callback(new Error("Accès refusé par CORS"), false);
    },
    credentials: true, // Autorise l'envoi de cookies et headers Authorization
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

/* ==========================
   HEADERS DE SÉCURITÉ
   Ajoutés manuellement sur chaque réponse pour réduire la surface d'attaque.
   - X-Content-Type-Options   : bloque le MIME sniffing (injection de contenu)
   - X-Frame-Options          : interdit l'intégration en iframe (clickjacking)
   - X-XSS-Protection         : active le filtre XSS du navigateur (héritage)
   - Referrer-Policy          : limite les informations envoyées dans le header Referer
========================== */
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

/* ==========================
   BODY PARSING
   Parse les corps de requêtes JSON et URL-encodés.
   Limite à 10 Mo pour supporter les uploads d'avatars en base64.
========================== */
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));

/* ==========================
   RATE LIMITING GLOBAL
   Protège toutes les routes /api contre les abus et attaques par force brute.
   - Fenêtre : 5 minutes
   - Maximum : 5000 requêtes par IP sur cette fenêtre
   - Renvoie un message d'erreur JSON standardisé en cas de dépassement
   - standardHeaders 'draft-7' : headers RateLimit-* normalisés (RFC 6585 draft)
   - xForwardedForHeader:false : désactive la lecture de X-Forwarded-For
     (évite l'usurpation d'IP derrière certains proxies mal configurés)
========================== */
const globalLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 5000,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Trop de requêtes, ralentissez." },
  validate: { xForwardedForHeader: false },
});
app.use("/api", globalLimiter);

/* ==========================
   SOCKET.IO CONFIGURATION
   Créé sur le même serveur HTTP qu'Express pour partager le port.
   La configuration CORS est dupliquée depuis Express pour les handshakes WebSocket.
========================== */
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Expose l'instance io aux routes Express via req.app.get('io')
// Permet aux routes REST de diffuser des événements socket sans import circulaire
app.set("io", io);

/* ==========================
   TIMER SERVEUR (LOGIQUE DE TOUR)
   games{} : dictionnaire en mémoire indexé par gameId (String).
   Structure d'une entrée games[sId] :
     {
       timer       : référence de l'intervalle setInterval
       turnStartAt : timestamp (ms) du début du tour en cours
       duration    : durée du tour en secondes (défaut : 7)
       ended       : booléen, vrai quand le tour est terminé (empêche double résolution)
       finished    : booléen, vrai quand la partie est terminée
       turnNumber  : compteur de tours (debug)
     }
========================== */
const games = {};

// ----------------------------------------------------------
// grantRewards(gameId, winnerId, winnerTeam, isDraw)
// Distribue les récompenses (gold, XP, level-up) à tous les joueurs
// d'une partie terminée, puis notifie chacun via son socket personnel.
//
// Règles de récompenses :
//   Victoire : +100 gold, +50 XP
//   Défaite  : +25 gold,  +25 XP
//   Level-up : +200 gold par niveau gagné (cumulable)
//
// Algorithme de progression XP :
//   XP nécessaire pour le niveau N = floor(100 × 1.02^N)
//   La fonction computeLevel() calcule le niveau actuel et
//   la progression dans ce niveau à partir de l'XP totale cumulée.
//
// Base de données mise à jour :
//   - users : Gold, xp, niveau
//   - ratio  : Win ou Defeat + Game_Played (INSERT IGNORE pour créer si inexistant)
// ----------------------------------------------------------
async function grantRewards(gameId, winnerId, winnerTeam, isDraw) {
  // Niveau et progression calculés par utils/levelHelpers.js (source unique de la formule)
  try {
    // Récupère tous les joueurs de la partie avec leur équipe
    const [players] = await db.query(
      "SELECT id_player, team_number FROM game_players WHERE id_game = ?",
      [gameId],
    );

    for (const player of players) {
      // Détermine si ce joueur a gagné selon le mode (équipe ou individuel)
      let isVictory;
      if (isDraw) isVictory = false;
      else if (winnerTeam !== null && winnerTeam !== undefined)
        isVictory = player.team_number === winnerTeam; // Mode équipe : comparer le numéro d'équipe
      else isVictory = player.id_player === winnerId; // Mode normal : comparer l'ID joueur

      try {
        const baseGold = isVictory ? 100 : 25;
        const xpGain = isVictory ? 50 : 25;

        // Récupère le gold et l'XP actuels du joueur
        const [rows] = await db.query(
          "SELECT Gold, xp FROM users WHERE ID_Users = ?",
          [player.id_player],
        );
        if (!rows.length) continue; // Joueur introuvable, on passe

        const { Gold: currentGold, xp: currentXp } = rows[0];

        // Calcul du niveau avant et après l'ajout d'XP
        const lvlBefore = computeLevel(currentXp);
        const newXp = currentXp + xpGain;
        const lvlAfter = computeLevel(newXp);
        const levelsGained = lvlAfter.level - lvlBefore.level; // Nombre de niveaux gagnés
        const levelUpGold = levelsGained * 200; // Bonus gold par level-up
        const totalGold = baseGold + levelUpGold; // Total gold à attribuer
        const newGold = currentGold + totalGold;

        // Mise à jour du profil : gold, xp, niveau
        await db.query(
          "UPDATE users SET Gold = ?, xp = ?, niveau = ? WHERE ID_Users = ?",
          [newGold, newXp, lvlAfter.level, player.id_player],
        );

        // Crée une ligne ratio si elle n'existe pas encore (INSERT IGNORE)
        await db.query(
          "INSERT IGNORE INTO ratio (ID_Profil, Win, Defeat, Game_Played) VALUES (?, 0, 0, 0)",
          [player.id_player],
        );

        // Incrémente Win ou Defeat selon le résultat + Game_Played dans tous les cas
        if (isVictory) {
          await db.query(
            "UPDATE ratio SET Win = Win + 1, Game_Played = Game_Played + 1 WHERE ID_Profil = ?",
            [player.id_player],
          );
        } else {
          await db.query(
            "UPDATE ratio SET Defeat = Defeat + 1, Game_Played = Game_Played + 1 WHERE ID_Profil = ?",
            [player.id_player],
          );
        }

        // Notification individuelle via la room socket du joueur (user_{id})
        // Le frontend écoute "reward-granted" pour afficher le popup de récompenses
        io.to(`user_${player.id_player}`).emit("reward-granted", {
          success: true,
          goldGain: totalGold, // Total gold reçu (base + level-up)
          baseGoldGain: baseGold, // Gold de base (sans bonus level-up)
          levelUpGoldGain: levelUpGold, // Bonus gold dû aux level-ups
          xpGain,
          levelsGained,
          newGold, // Nouveau solde gold total
          newXp, // Nouveau total d'XP
          newLevel: lvlAfter.level,
          xpIntoLevel: lvlAfter.xpIntoLevel, // XP dans le niveau actuel
          xpNeededForNext: lvlAfter.xpNeededForNext, // XP totale nécessaire pour le prochain niveau
          levelUp: levelsGained > 0,
          levelUpTo: levelsGained > 0 ? lvlAfter.level : null,
        });
      } catch (err) {
        // Erreur individuelle : on log mais on continue pour les autres joueurs
        console.error(`[reward] Joueur ${player.id_player}:`, err.message);
      }
    }
  } catch (err) {
    console.error("[grantRewards]", err.message);
  }
}

// ----------------------------------------------------------
// resolveTurn(gameId)
// Résout tous les tirs "pending" d'un tour :
//   1. Récupère les tirs en attente depuis la BDD
//   2. Charge les grilles des cibles (cache mémoire pour éviter les requêtes répétées)
//   3. Pour chaque tir : calcule hit/miss, détecte les bateaux coulés (sunk)
//   4. Met à jour la BDD et diffuse les résultats via socket "shot-fired"
//   5. Vérifie si des joueurs sont éliminés (tous leurs bateaux coulés)
//   6. Vérifie si la partie est terminée et déclenche la fin le cas échéant
//
// Gestion du "sunk" :
//   Un bateau est coulé quand toutes ses cases ont été touchées.
//   On recompte les hits/sunk existants sur toutes les cases du bateau
//   pour déterminer si ce tir le coule.
// ----------------------------------------------------------
async function resolveTurn(gameId) {
  const sId = String(gameId);

  try {
    // Récupère tous les tirs en attente pour cette partie
    const [pendingShots] = await db.query(
      "SELECT * FROM shots WHERE id_game = ? AND state = 'pending'",
      [gameId],
    );

    if (!pendingShots.length) return; // Aucun tir à résoudre ce tour

    // Collecte les IDs de toutes les cibles touchées ce tour
    const targetIds = [
      ...new Set(pendingShots.map((s) => Number(s.target_id))),
    ];

    // Cache des grilles indexé par targetId pour éviter les requêtes BDD répétées
    const boardCache = {};
    await Promise.all(
      targetIds.map(async (tid) => {
        const [rows] = await db.query(
          "SELECT board_json FROM player_boards WHERE game_id = ? AND player_id = ? LIMIT 1",
          [gameId, tid],
        );
        if (rows.length) boardCache[tid] = parseBoard(rows[0].board_json);
      }),
    );

    // Résolution de chaque tir individuellement
    for (const shot of pendingShots) {
      const board = boardCache[Number(shot.target_id)];
      if (!board) continue; // Grille introuvable, on ignore ce tir

      // Lecture de la valeur de la case ciblée (0 = eau, >0 = numéro du bateau)
      const cellValue = board[shot.target_y][shot.target_x];
      let result = cellValue > 0 ? "hit" : "miss";
      let positions = []; // Positions du bateau coulé (vide si juste hit ou miss)

      // Enregistrement du résultat initial (hit ou miss) en BDD
      await db.query(
        "UPDATE shots SET result = ?, state = 'resolved' WHERE id_shot = ?",
        [result, shot.id_shot],
      );

      if (result === "hit") {
        // Récupère toutes les cases du bateau touché (même numéro sur la grille)
        const shipCells = [];
        for (let y = 0; y < board.length; y++)
          for (let x = 0; x < board[y].length; x++)
            if (board[y][x] === cellValue) shipCells.push({ x, y });

        // Construit une clause WHERE dynamique pour vérifier les hits sur ce bateau
        const conditions = shipCells
          .map(() => "(target_x=? AND target_y=?)")
          .join(" OR ");
        const values = shipCells.flatMap((p) => [p.x, p.y]);

        // Compte combien de cases DISTINCTES de ce bateau ont déjà été touchées (hit ou sunk).
        // DISTINCT : en battle royale, deux joueurs peuvent toucher la même case ; sans cela
        // elle comptait deux fois et le bateau était déclaré coulé trop tôt.
        const [[{ hitCount }]] = await db.query(
          `SELECT COUNT(DISTINCT target_x, target_y) AS hitCount
           FROM shots
           WHERE id_game=? AND target_id=? AND result IN ('hit','sunk')
           AND (${conditions})`,
          [gameId, shot.target_id, ...values],
        );

        // Si toutes les cases sont touchées → le bateau est coulé
        if (hitCount >= shipCells.length) {
          result = "sunk";
          positions = shipCells; // Retourne toutes les positions pour l'animation côté client

          // Met à jour toutes les cases du bateau en "sunk" dans la BDD
          await db.query(
            `UPDATE shots SET result='sunk'
             WHERE id_game=? AND target_id=? AND result IN ('hit','sunk')
             AND (${conditions})`,
            [gameId, shot.target_id, ...values],
          );
        }
      }

      // Diffuse le résultat du tir à tous les joueurs de la room
      // Le frontend met à jour les grilles en temps réel sur réception
      io.to(sId).emit("shot-fired", {
        gameId: sId,
        shooterId: shot.id_player,
        targetId: shot.target_id,
        x: shot.target_x,
        y: shot.target_y,
        result,
        positions, // Vide pour hit/miss, rempli pour sunk (animation du bateau coulé)
        gameOver: false,
        winnerId: null,
      });
    }

    // ---- Vérification des éliminations ----
    // Pour chaque cible touchée ce tour, vérifie si tous ses bateaux sont coulés
    for (const tid of targetIds) {
      const board = boardCache[tid];
      if (!board) continue;

      // Nombre total de cases occupées par des bateaux sur la grille de la cible
      const totalCells = board.flat().filter((c) => c > 0).length;

      // Nombre de cases DISTINCTES marquées "sunk" dans la BDD pour ce joueur dans cette partie
      const [[{ sunkCount }]] = await db.query(
        "SELECT COUNT(DISTINCT target_x, target_y) AS sunkCount FROM shots WHERE id_game=? AND target_id=? AND result='sunk'",
        [gameId, tid],
      );

      // Si tous les bateaux sont coulés → le joueur est éliminé
      if (totalCells > 0 && sunkCount >= totalCells) {
        // UPDATE conditionnel (affectedRows=0 si déjà éliminé → évite la double notification)
        const [upd] = await db.query(
          `UPDATE game_players SET player_status='dead'
           WHERE id_game=? AND id_player=? AND player_status='in_game'`,
          [gameId, tid],
        );
        if (upd.affectedRows > 0) {
          // Informe tous les joueurs de l'élimination
          io.to(sId).emit("player-eliminated", {
            playerId: tid,
            reason: "shot",
          });
        }
      }
    }

    // ---- Vérification de fin de partie ----
    // Récupère les joueurs encore en vie après les éliminations de ce tour
    const [alivePlayers] = await db.query(
      "SELECT id_player, team_number FROM game_players WHERE id_game=? AND player_status='in_game'",
      [gameId],
    );

    // Détecte le mode équipe : au moins un joueur a un numéro d'équipe non null
    const isTeamMode = alivePlayers.some((p) => p.team_number !== null);
    let finished = false,
      winnerId = null,
      winnerTeam = null,
      isDraw = false;

    if (isTeamMode) {
      // Mode équipe : la partie se termine quand il ne reste qu'une seule équipe (ou aucune)
      const aliveTeams = [
        ...new Set(
          alivePlayers.map((p) => p.team_number).filter((t) => t !== null),
        ),
      ];
      if (aliveTeams.length <= 1) {
        finished = true;
        isDraw = aliveTeams.length === 0; // Égalité si aucune équipe survivante
        winnerTeam = isDraw ? null : aliveTeams[0];
        // Représentant de l'équipe gagnante (pour compatibilité avec winner_id en BDD)
        winnerId = isDraw
          ? null
          : (alivePlayers.find((p) => p.team_number === winnerTeam)
              ?.id_player ?? null);
      }
    } else {
      // Mode normal : la partie se termine quand il reste ≤ 1 joueur
      if (alivePlayers.length <= 1) {
        finished = true;
        isDraw = alivePlayers.length === 0; // Égalité si tous éliminés simultanément
        winnerId = isDraw ? null : alivePlayers[0].id_player;
      }
    }

    if (finished) {
      // UPDATE conditionnel : seul le premier thread à passer "in_progress"→"finished" gagne
      // Évite les conditions de course si resolveTurn() est appelé en parallèle
      const [updGame] = await db.query(
        "UPDATE games SET status='finished', winner_id=? WHERE id_Game=? AND status='in_progress'",
        [winnerId, gameId],
      );
      if (updGame.affectedRows > 0) {
        stopGameTimer(gameId); // Arrête le timer de la partie
        await grantRewards(gameId, winnerId, winnerTeam, isDraw); // Distribue les récompenses
        // Notifie tous les joueurs de la fin de partie
        io.to(sId).emit("game-over", {
          winnerId,
          winnerTeam,
          isDraw,
          gameId: sId,
        });
      }
    }
  } catch (err) {
    console.error("[resolveTurn]", err.message);
  }
}

// ----------------------------------------------------------
// _startTick(sId, duration)
// Lance l'intervalle de 1 seconde qui diffuse le timer aux clients.
// Calcule le temps restant en temps réel (Date.now() - turnStartAt)
// pour éviter la dérive des setInterval.
//
// À 0s :
//   - Marque le tour comme terminé (ended = true) pour éviter le double déclenchement
//   - Émet "turn-ended" aux clients
//   - Attend 1s (délai pour que tous les clients traitent la fin de tour)
//   - Appelle resolveTurn() puis démarre le tour suivant si la partie continue
// ----------------------------------------------------------
function _startTick(sId, duration) {
  // Arrêt du tick précédent s'il existe encore (protection contre les chevauchements)
  if (games[sId]?.timer) clearInterval(games[sId].timer);

  const timer = setInterval(() => {
    // Arrêt automatique si la partie a été supprimée ou marquée comme terminée
    // (`timer` est capturé en local : games[sId] peut déjà avoir été supprimé)
    if (!games[sId] || games[sId].finished) {
      clearInterval(timer);
      return;
    }

    // Calcul précis du temps restant basé sur l'horloge système
    const elapsed = (Date.now() - games[sId].turnStartAt) / 1000;
    const timeLeft = Math.max(0, Math.ceil(duration - elapsed));

    // Diffuse le timer à tous les joueurs de la room
    io.to(sId).emit("turn-timer", {
      timeLeft,
      gameId: sId,
      turnStartAt: games[sId].turnStartAt, // Inclus pour permettre la resynchronisation côté client
    });

    if (timeLeft <= 0 && !games[sId].ended) {
      games[sId].ended = true; // Verrou : empêche un deuxième déclenchement si l'intervalle retarde
      clearInterval(timer);
      io.to(sId).emit("turn-ended", { reason: "timeout", gameId: sId });

      // Délai de 1s avant résolution : laisse le temps aux derniers tirs d'arriver en BDD
      setTimeout(async () => {
        if (!games[sId] || games[sId].finished) return;
        await resolveTurn(sId); // Résout tous les tirs pending du tour
        if (games[sId] && !games[sId].finished) startTurn(sId, duration); // Tour suivant
      }, 1000);
    }
  }, 1000);
  games[sId].timer = timer;
}

// ----------------------------------------------------------
// startTurn(gameId, duration)
// Démarre un nouveau tour de jeu :
//   1. Vérifie que la partie est bien "in_progress" en BDD
//   2. Met à jour last_turn_timestamp de façon atomique (UPDATE conditionnel)
//      pour éviter les conditions de course si plusieurs instances tournent
//   3. Si l'UPDATE échoue (autre instance déjà passée), se synchronise
//      sur le timestamp déjà enregistré
//   4. Lance _startTick() et notifie les clients du début du tour
//
// La protection contre les conditions de course utilise last_turn_timestamp
// comme verrou optimiste : seul le premier qui passe de l'ancienne valeur
// à la nouvelle réussit l'UPDATE (affectedRows = 1).
// ----------------------------------------------------------
async function startTurn(gameId, duration = 7) {
  const sId = String(gameId);

  if (games[sId]?.timer) clearInterval(games[sId].timer);
  // Initialise l'entrée de la partie si elle n'existe pas encore
  if (!games[sId]) games[sId] = { turnNumber: 0 };

  try {
    // Vérifie que la partie existe et est en cours avant de démarrer un tour
    const [[gameRow]] = await db.query(
      "SELECT status, last_turn_timestamp FROM games WHERE id_Game = ?",
      [sId],
    );

    if (!gameRow || gameRow.status !== "in_progress") return;

    const prevTimestamp = gameRow.last_turn_timestamp ?? 0;
    const turnStartAt = Date.now();
    const unixNow = Math.floor(turnStartAt / 1000); // Timestamp Unix en secondes pour la BDD

    // UPDATE atomique : ne réussit que si last_turn_timestamp n'a pas changé depuis la lecture
    // Protège contre les appels concurrents à startTurn() (ex. reconnexion + timer)
    const [upd] = await db.query(
      `UPDATE games
       SET last_turn_timestamp = ?, current_round = current_round + 1
       WHERE id_Game = ?
         AND last_turn_timestamp = ?
         AND status = 'in_progress'`,
      [unixNow, sId, prevTimestamp],
    );

    if (upd.affectedRows === 0) {
      // Un autre processus a déjà démarré ce tour → synchronisation sur son timestamp
      const [[freshRow]] = await db.query(
        "SELECT last_turn_timestamp FROM games WHERE id_Game = ?",
        [sId],
      );
      if (!freshRow) return;

      // Reconstitue le turnStartAt à partir du timestamp BDD (en secondes → millisecondes)
      games[sId].turnStartAt = (freshRow.last_turn_timestamp || 0) * 1000;
      games[sId].duration = duration;
      games[sId].ended = false;
      games[sId].finished = false;
      games[sId].turnNumber = (games[sId].turnNumber || 0) + 1;

      // Diffuse quand même le timer pour que les clients reçoivent la synchro
      io.to(sId).emit("turn-timer", {
        timeLeft: duration,
        gameId: sId,
        turnStartAt: games[sId].turnStartAt,
      });

      _startTick(sId, duration);
      return;
    }

    // UPDATE réussi : ce processus est responsable du tour
    games[sId].turnStartAt = turnStartAt;
    games[sId].duration = duration;
    games[sId].ended = false;
    games[sId].finished = false;
    games[sId].turnNumber = (games[sId].turnNumber || 0) + 1;

    // Notifie les clients du début du tour avec le temps complet et le timestamp
    io.to(sId).emit("turn-timer", {
      timeLeft: duration,
      gameId: sId,
      turnStartAt,
    });

    _startTick(sId, duration);
  } catch (err) {
    console.error("[startTurn]", err.message);
  }
}

// ----------------------------------------------------------
// notifyFriendsStatus(userId, isOnline)
// Notifie tous les amis acceptés d'un utilisateur
// de son changement de statut (connexion/déconnexion).
// Émet "friend-status-change" dans la room socket de chaque ami.
// Appelée dans les événements socket "register-user" et "disconnect".
// ----------------------------------------------------------
async function notifyFriendsStatus(userId, isOnline) {
  try {
    // Récupère tous les amis acceptés (relation bidirectionnelle : Sender ou Receiver)
    const [friends] = await db.query(
      `SELECT u.ID_Users FROM friends f
       JOIN users u
         ON (u.ID_Users = f.Sender_ID AND f.Receiver_ID = ?)
         OR (u.ID_Users = f.Receiver_ID AND f.Sender_ID = ?)
       WHERE f.Status = 'Accepted'`,
      [userId, userId],
    );
    // Envoie le changement de statut à chaque ami dans sa room dédiée
    friends.forEach((f) => {
      io.to(`user_${f.ID_Users}`).emit("friend-status-change", {
        userId: Number(userId),
        isOnline,
      });
    });
  } catch {}
}

// ----------------------------------------------------------
// stopGameTimer(gameId)
// Arrête proprement le timer d'une partie et libère sa mémoire.
// Appelée quand la partie se termine (fin normale, abandon, etc.).
// ----------------------------------------------------------
function stopGameTimer(gameId) {
  const sId = String(gameId);
  if (games[sId]) {
    clearInterval(games[sId].timer);
    games[sId].finished = true;
    delete games[sId]; // Libère l'entrée mémoire (évite les fuites mémoire sur les longues sessions)
  }
}

/* ==========================
   LOGIQUE DE TIR
   La validation et l'enregistrement d'un tir sont dans utils/gameValidation.js
   (registerShot), partagés entre le socket "shoot" et la route HTTP POST /shoot.
   La résolution (hit/miss/sunk) est faite par resolveTurn() en fin de tour.
========================== */

/* ==========================
   ROUTES API
   Chaque groupe de routes est préfixé par /api.
   L'ordre de déclaration est important : les routes plus spécifiques doivent
   être déclarées avant les routes génériques.
========================== */
app.use("/api", authRoutes); // POST /api/login, /api/register, etc.
app.use("/api/users", userProfileRoutes); // GET/PUT /api/users/:id
app.use("/api/shop", shopRoutes); // GET /api/shop, POST /api/shop/buy
app.use("/api", checkPseudoRoute); // GET /api/check-pseudo
app.use("/api/friends", friendsRouter); // GET/POST /api/friends
app.use("/api/invitation", invitationsRouter); // POST /api/invitation/send, etc.
app.use("/api", avatarRouter); // POST /api/avatar/upload
app.use("/api/games", gamesRouter); // Toutes les routes de gestion des parties

// Route de santé (health check) sur la racine
app.get("/", (req, res) => {
  res.send("Bienvenue sur l'API BattleShip ! 🚢");
});

/* ==========================
   SOCKET.IO — AUTHENTIFICATION
   L'identité d'un socket vient UNIQUEMENT d'un JWT valide, jamais d'un userId
   envoyé par le client (sinon n'importe qui pourrait tirer, écouter les
   notifications ou se déclarer en ligne à la place d'un autre joueur).
   - À la connexion : le token est lu dans handshake.auth.token (si présent)
   - Après un login sur une connexion déjà ouverte : événement "authenticate"
   Une connexion anonyme reste possible (page d'accueil) mais ne peut agir sur rien.
========================== */
io.use((socket, next) => {
  const decoded = verifyToken(socket.handshake.auth?.token);
  socket.data.userId = decoded ? Number(decoded.id) : null;
  next();
});

/* ==========================
   SOCKET.IO EVENTS
   Gestion de toutes les connexions temps réel.
   userSocketMap{} : userId → Set de socketIds (plusieurs onglets possibles).
========================== */
io.on("connection", (socket) => {
  // userId pour lequel ce socket s'est enregistré "en ligne" via "register-user"
  let registeredUserId = null;

  // Retire ce socket de la présence de l'utilisateur ; ne passe hors-ligne que
  // si c'était son dernier socket connecté.
  async function goOffline(uid) {
    const sockets = userSocketMap[uid];
    if (sockets) {
      sockets.delete(socket.id);
      if (sockets.size > 0) return;
      delete userSocketMap[uid];
    }
    try {
      await db.query("UPDATE users SET Online = 0 WHERE ID_Users = ?", [uid]);
      await notifyFriendsStatus(uid, false);
    } catch (err) {
      console.error("[goOffline]", err.message);
    }
  }

  // ----------------------------------------------------------
  // authenticate
  // Le client envoie son JWT après un login/logout sur une connexion déjà ouverte.
  // Si le compte change, on quitte les rooms personnelles de l'ancien compte
  // (sinon il continuerait à recevoir les notifications/récompenses de l'autre).
  // ----------------------------------------------------------
  socket.on("authenticate", (payload) => {
    const decoded = verifyToken(payload?.token);
    const newId = decoded ? Number(decoded.id) : null;

    for (const room of [...socket.rooms]) {
      if (room.startsWith("user_") && room !== `user_${newId}`)
        socket.leave(room);
    }
    if (registeredUserId && registeredUserId !== newId) {
      const previous = registeredUserId;
      registeredUserId = null;
      goOffline(previous);
    }
    socket.data.userId = newId;
  });

  // ----------------------------------------------------------
  // join-user-room
  // Rejoint la room personnelle (user_{id}) du compte AUTHENTIFIÉ :
  // récompenses, invitations, statut des amis. Le userId du payload est ignoré.
  // ----------------------------------------------------------
  socket.on("join-user-room", () => {
    const uid = socket.data.userId;
    if (uid) socket.join(`user_${uid}`);
  });

  // ----------------------------------------------------------
  // register-user
  // Marque le compte authentifié "en ligne" et notifie ses amis.
  // ----------------------------------------------------------
  socket.on("register-user", async () => {
    const uid = socket.data.userId;
    if (!uid) return;

    registeredUserId = uid;
    (userSocketMap[uid] ??= new Set()).add(socket.id);
    socket.join(`user_${uid}`);

    try {
      await db.query("UPDATE users SET Online = 1 WHERE ID_Users = ?", [uid]);
      await notifyFriendsStatus(uid, true);
    } catch (err) {
      console.error("[register-user]", err.message);
    }
  });

  // ----------------------------------------------------------
  // disconnect
  // Déclenché automatiquement par Socket.IO (fermeture, timeout, etc.).
  // ----------------------------------------------------------
  socket.on("disconnect", () => {
    if (registeredUserId) goOffline(registeredUserId);
  });

  // ----------------------------------------------------------
  // join-game
  // Fait rejoindre le socket dans la room de la partie (identifiée par gameId).
  // Réservé aux sockets authentifiés. Toutes les diffusions liées à une partie
  // utilisent io.to(gameId).emit().
  // ----------------------------------------------------------
  socket.on("join-game", (payload) => {
    if (!socket.data.userId || !payload?.gameId) return;
    socket.join(String(payload.gameId));
  });

  // ----------------------------------------------------------
  // player-ready
  // Signale qu'un joueur est prêt (sa grille est validée).
  // Vérifie si tous les joueurs attendus ont leur grille validée.
  //   - Si oui → démarre la partie (game-started + startTurn)
  //     seulement si le timer n'est pas déjà actif (anti-doublon)
  //   - Si non → émet "waiting-for-players" avec le décompte
  // ----------------------------------------------------------
  socket.on("player-ready", async (payload) => {
    if (!socket.data.userId || !payload?.gameId) return;
    const sId = String(payload.gameId);
    try {
      // Compte les grilles validées parmi les joueurs de la partie
      const [players] = await db.query(
        "SELECT player_id FROM player_boards WHERE game_id = ? AND validated = 1",
        [sId],
      );
      // Nombre total de joueurs inscrits dans cette partie
      const [totalRows] = await db.query(
        "SELECT COUNT(*) AS count FROM game_players WHERE id_game = ?",
        [sId],
      );

      const readyCount = players.length;
      const totalExpected = totalRows[0].count;

      if (readyCount >= totalExpected && totalExpected > 0) {
        // Tous les joueurs sont prêts et aucun timer n'est déjà actif → démarrage
        if (!games[sId] || !games[sId].timer) {
          io.to(sId).emit("game-started", { timeLeft: 7 });
          startTurn(sId);
        }
      } else {
        // Encore en attente : informe tous les joueurs du statut d'attente
        io.to(sId).emit("waiting-for-players", {
          ready: readyCount,
          total: totalExpected,
        });
      }
    } catch (err) {
      console.error("[player-ready]", err.message);
    }
  });

  // ----------------------------------------------------------
  // shoot
  // Reçoit un tir du client. Le tireur est TOUJOURS le compte authentifié
  // (le playerId du payload est ignoré). La validation complète est dans
  // registerShot(). Réponse "shot-result" au tireur uniquement ; la résolution
  // réelle (hit/miss/sunk + diffusion) est faite par resolveTurn() en fin de tour.
  // ----------------------------------------------------------
  socket.on("shoot", async (payload) => {
    const playerId = socket.data.userId;
    if (!playerId) {
      return socket.emit("shot-result", {
        success: false,
        message: "Non authentifié",
      });
    }

    const { gameId, targetId, x, y } = payload || {};
    if (!gameId || !targetId || x == null || y == null) {
      return socket.emit("shot-result", {
        success: false,
        message: "Paramètres manquants",
      });
    }

    try {
      const result = await registerShot(db, {
        gameId,
        playerId,
        targetId,
        x,
        y,
      });
      delete result.httpStatus; // ne concerne que la route HTTP, pas le client socket
      socket.emit("shot-result", result);
    } catch (err) {
      console.error("[shoot socket]", err.message);
      socket.emit("shot-result", { success: false, message: "Erreur serveur" });
    }
  });

  // ----------------------------------------------------------
  // lock-cell / unlock-cell
  // Relaie la (dé)sélection d'une cellule aux AUTRES joueurs de la room, pour
  // qu'ils voient "pending" et évitent de cibler la même case.
  // Le tireur affiché est le compte authentifié, et l'émetteur doit lui-même
  // être dans la room de la partie (impossible de polluer une partie étrangère).
  // ----------------------------------------------------------
  const relayCell = (outEvent) => (data) => {
    const uid = socket.data.userId;
    const gameId = String(data?.gameId ?? "");
    if (!uid || !gameId || !socket.rooms.has(gameId)) return;
    socket.to(gameId).emit(outEvent, {
      targetId: data.targetId,
      index: data.index,
      shooterId: uid,
    });
  };
  socket.on("lock-cell", relayCell("cell-pending"));
  socket.on("unlock-cell", relayCell("cell-unlocked"));
});

/* ==========================
   SANTÉ — GET /api/health
   Réponse minimale, sans accès à la base : sert à vérifier que l'API tourne et à la
   "réveiller" (Render met les services gratuits en veille après ~15 min d'inactivité).
========================== */
app.get("/api/health", (req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

/* ==========================
   404 — Route non trouvée
   Middleware de fallback : toute requête non gérée reçoit une réponse JSON 404.
   Doit être déclaré après toutes les routes.
========================== */
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route introuvable." });
});

/* ==========================
   LANCEMENT DU SERVEUR
   PORT : variable d'environnement ou 8080 par défaut.
   server.listen() plutôt qu'app.listen() car le serveur HTTP
   est partagé avec Socket.IO.
========================== */
// Filet de sécurité : une promesse rejetée dans un handler socket ne doit pas
// faire tomber tout le serveur (comportement par défaut de Node >= 15).
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason);
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
  console.log(`🚢 Backend BattleShip sur le port ${PORT}`);
});

// ============================================================
//  EXPORTS
//  Exposés pour être utilisés par les routes et les tests :
//    io           : instance Socket.IO (notifications depuis les routes REST)
//    games        : état en mémoire des parties en cours (lecture dans /api/games/timer)
//    startTurn    : démarrage d'un tour (appelé depuis les routes si nécessaire)
//    stopGameTimer: arrêt d'un timer (appelé depuis les routes abandon/élimination)
//    grantRewards : distribution des récompenses (appelé depuis les routes si fin déclenchée en HTTP)
// ============================================================
export { io, games, startTurn, stopGameTimer, grantRewards };
