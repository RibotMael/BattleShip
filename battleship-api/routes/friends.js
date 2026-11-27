import express from "express";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// Toutes les routes exigent un JWT valide. L'identité est celle du token :
// le userId éventuellement envoyé par le client est ignoré (avant, on pouvait
// envoyer/accepter/supprimer des demandes d'ami au nom de n'importe quel compte).
router.use(requireAuth);

// Les listes d'amis / demandes sont privées : on ne consulte que les siennes
function requireOwnListing(req, res, next) {
  if (Number(req.params.userId) !== req.user.id) {
    return res.status(403).json({ success: false, message: "Accès interdit." });
  }
  next();
}

// Ajouter un ami par pseudo ou email EXACT
// (avant : recherche LIKE '%…%' + premier résultat → pouvait ajouter le mauvais joueur
//  et permettait de deviner des emails par recherche partielle)
router.post("/add", async (req, res) => {
  const userId = req.user.id;
  const { identifier } = req.body;

  if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
    return res
      .status(400)
      .json({ success: false, message: "Champs manquants" });
  }

  const identifierTrimmed = identifier.trim();

  try {
    const [users] = await query(
      `SELECT ID_Users, Pseudo
       FROM users
       WHERE Pseudo = ? OR Email = ?
       LIMIT 1`,
      [identifierTrimmed, identifierTrimmed.toLowerCase()],
    );

    if (users.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Utilisateur introuvable" });
    }

    const friend = users[0];
    const friendId = Number(friend.ID_Users);

    if (friendId === userId) {
      return res
        .status(400)
        .json({ success: false, message: "Impossible de s'ajouter soi-même" });
    }

    const [rel] = await query(
      `SELECT * 
       FROM friends 
       WHERE (Sender_ID=? AND Receiver_ID=?) OR (Sender_ID=? AND Receiver_ID=?)`,
      [userId, friendId, friendId, userId],
    );

    if (rel.length > 0) {
      return res
        .status(400)
        .json({ success: false, message: "Relation déjà existante" });
    }

    const [result] = await query(
      "INSERT INTO friends (Sender_ID, Receiver_ID, Status) VALUES (?, ?, 'Pending')",
      [userId, friendId],
    );

    res.json({
      success: true,
      message: "Demande d'ami envoyée",
      relationId: result.insertId,
      friend: { id: friendId, pseudo: friend.Pseudo },
    });
  } catch (err) {
    console.error("[friends/add]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// Accepter une demande reçue
router.post("/accept", async (req, res) => {
  const userId = req.user.id;
  const friendId = Number(req.body.friendId);

  if (!friendId)
    return res
      .status(400)
      .json({ success: false, message: "Champs manquants" });

  try {
    const [result] = await query(
      "UPDATE friends SET Status='Accepted' WHERE Sender_ID=? AND Receiver_ID=? AND Status='Pending'",
      [friendId, userId],
    );

    if (result.affectedRows === 0)
      return res
        .status(400)
        .json({ success: false, message: "Pas de demande en attente" });

    res.json({ success: true, message: "Demande acceptée", friendId });
  } catch (err) {
    console.error("[friends/accept]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// Liste des amis acceptés
router.get("/list/:userId", requireOwnListing, async (req, res) => {
  const userId = req.user.id;

  try {
    const [results] = await query(
      `SELECT 
          u.ID_Users AS id,
          u.Pseudo AS pseudo,
          u.Online,
          u.niveau, 
          a.Avatar AS avatar_blob,
          a.mime_type
       FROM friends f
       JOIN users u 
         ON (u.ID_Users = f.Sender_ID AND f.Receiver_ID = ?) 
         OR (u.ID_Users = f.Receiver_ID AND f.Sender_ID = ?)
       LEFT JOIN avatar a 
         ON u.Avatar = a.ID_Avatar
       WHERE f.Status='Accepted'`,
      [userId, userId],
    );

    const friends = results.map((r) => ({
      ID_Users: r.id,
      Pseudo: r.pseudo,
      Avatar: r.avatar_blob ? r.avatar_blob.toString("base64") : null,
      mime_type: r.mime_type || "image/png",
      isOnline: r.Online === 1,
      niveau: r.niveau ?? 0,
    }));

    res.json(friends);
  } catch (err) {
    console.error("[friends/list]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// Liste des demandes reçues
router.get("/requests/:userId", requireOwnListing, async (req, res) => {
  const userId = req.user.id;

  try {
    const [results] = await query(
      `SELECT 
          f.ID_Friends AS requestId,
          u.ID_Users AS id,
          u.Pseudo AS pseudo,
          u.Online,
          a.Avatar AS avatar_blob,
          a.mime_type
       FROM friends f
       JOIN users u ON u.ID_Users = f.Sender_ID
       LEFT JOIN avatar a 
         ON u.Avatar = a.ID_Avatar
       WHERE f.Receiver_ID=? AND f.Status='Pending'`,
      [userId],
    );

    const requests = results.map((r) => ({
      requestId: r.requestId,
      ID_Users: r.id,
      Pseudo: r.pseudo,
      Avatar: r.avatar_blob ? r.avatar_blob.toString("base64") : null,
      mime_type: r.mime_type || "image/png",
      isOnline: r.Online === 1,
    }));

    res.json(requests);
  } catch (err) {
    console.error("[friends/requests]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// Supprimer un ami (ou refuser/annuler une demande)
router.post("/remove", async (req, res) => {
  const userId = req.user.id;
  const friendId = Number(req.body.friendId);

  if (!friendId)
    return res
      .status(400)
      .json({ success: false, message: "Champs manquants" });

  try {
    const [result] = await query(
      "DELETE FROM friends WHERE (Sender_ID=? AND Receiver_ID=?) OR (Sender_ID=? AND Receiver_ID=?)",
      [userId, friendId, friendId, userId],
    );

    if (result.affectedRows === 0)
      return res
        .status(404)
        .json({ success: false, message: "Relation introuvable" });

    res.json({ success: true, message: "Ami supprimé", friendId });
  } catch (err) {
    console.error("[friends/remove]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

export default router;
