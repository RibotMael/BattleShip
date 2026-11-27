import express from "express";
import {
  sendInviteToDB,
  getInvitationsForUserFromDB,
  removeInvitationFromDB,
  respondInviteDB,
} from "../stores/invitationStore.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// Toutes les routes exigent un JWT valide. L'expéditeur / le destinataire est
// toujours l'utilisateur du token (les senderId / userId du body sont ignorés).
router.use(requireAuth);

// Envoyer une invitation
router.post("/", async (req, res) => {
  const { gameId, receiverId } = req.body;
  if (!gameId || !receiverId) {
    return res.json({ success: false, message: "Paramètres manquants" });
  }

  try {
    const inviteId = await sendInviteToDB({
      gameId,
      senderId: req.user.id,
      receiverId,
    });
    res.json({ success: true, inviteId });
  } catch (err) {
    res.json({ success: false, message: err.message });
  }
});

// Récupérer les invitations de l'utilisateur (uniquement les siennes)
router.get("/:userId", async (req, res) => {
  const userId = Number(req.params.userId);
  if (userId !== req.user.id) {
    return res.status(403).json({ success: false, message: "Accès interdit." });
  }

  try {
    const invitations = await getInvitationsForUserFromDB(userId);
    res.json({ success: true, invitations });
  } catch (err) {
    console.error("[invitations/get]", err.message);
    res.json({ success: false, message: "Erreur serveur" });
  }
});

// Supprimer une invitation (expéditeur ou destinataire uniquement)
router.post("/remove", async (req, res) => {
  const { inviteId } = req.body;
  if (!inviteId)
    return res.json({ success: false, message: "Paramètres manquants" });

  try {
    const removed = await removeInvitationFromDB(inviteId, req.user.id);
    res.json({ success: removed });
  } catch (err) {
    console.error("[invitations/remove]", err.message);
    res.json({ success: false, message: "Erreur serveur" });
  }
});

// Répondre à une invitation
router.post("/respond", async (req, res) => {
  const { inviteId, accept } = req.body;
  if (!inviteId || accept === undefined) {
    return res.json({ success: false, message: "Paramètres manquants" });
  }

  try {
    const result = await respondInviteDB(inviteId, !!accept, req.user.id);
    res.json({ success: true, result });
  } catch (err) {
    res.json({ success: false, message: err.message });
  }
});

export default router;
