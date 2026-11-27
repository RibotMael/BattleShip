import db from "../db.js";
import { totalPlayersFor } from "../utils/gameRules.js";

const ACTIVE = "(player_status IS NULL OR player_status != 'left')";

/**
 * ENVOYER une invitation
 * L'expéditeur doit participer à la partie, la partie doit être en préparation,
 * et le destinataire doit exister (avant : on pouvait inviter pour n'importe quelle
 * partie, au nom de n'importe quel utilisateur).
 */
export async function sendInviteToDB({ gameId, senderId, receiverId }) {
  gameId = Number(gameId);
  senderId = Number(senderId);
  receiverId = Number(receiverId);

  if (!gameId || !receiverId) throw new Error("Paramètres manquants");
  if (receiverId === senderId)
    throw new Error("Impossible de s'inviter soi-même");

  const [[game]] = await db.execute(
    `SELECT status FROM games WHERE id_Game = ?`,
    [gameId],
  );
  if (!game) throw new Error("Partie introuvable");
  if (game.status !== "preparation")
    throw new Error("La partie a déjà commencé");

  const [member] = await db.execute(
    `SELECT 1 FROM game_players WHERE id_game = ? AND id_player = ? AND ${ACTIVE}`,
    [gameId, senderId],
  );
  if (member.length === 0)
    throw new Error("Vous ne participez pas à cette partie");

  const [receiver] = await db.execute(
    `SELECT ID_Users FROM users WHERE ID_Users = ?`,
    [receiverId],
  );
  if (receiver.length === 0) throw new Error("Utilisateur introuvable");

  const [existing] = await db.execute(
    `SELECT ID FROM game_invites 
     WHERE id_game = ? AND sender_id = ? AND receiver_id = ? AND status = 'Pending'`,
    [gameId, senderId, receiverId],
  );
  if (existing.length > 0) throw new Error("Invitation déjà en cours");

  const [result] = await db.execute(
    `INSERT INTO game_invites (id_game, sender_id, receiver_id, status)
     VALUES (?, ?, ?, 'Pending')`,
    [gameId, senderId, receiverId],
  );
  return result.insertId;
}

/**
 * RÉCUPÉRER les invitations pour un utilisateur
 */
export async function getInvitationsForUserFromDB(userId) {
  const sql = `
    SELECT gi.ID, gi.id_game, gi.sender_id, u.Pseudo AS senderPseudo
    FROM game_invites gi
    JOIN users u ON gi.sender_id = u.ID_Users
    WHERE gi.receiver_id = ? AND gi.status = 'Pending'
  `;
  const [rows] = await db.execute(sql, [userId]);
  return rows;
}

/**
 * RÉPONDRE à une invitation (Accepter/Refuser)
 *
 * Corrections :
 *  - l'invitation doit exister, appartenir au destinataire (userId) et être encore "Pending"
 *    (avant : `invites[0].id_game` plantait si l'invitation n'existait pas, et une
 *    invitation déjà traitée pouvait être ré-acceptée)
 *  - accepter n'insère le joueur que si la partie est encore en préparation et non complète
 *    (sinon l'invitation est marquée "Rejected" et une erreur explicite est renvoyée)
 */
export async function respondInviteDB(inviteId, accept, userId) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [[invite]] = await connection.execute(
      `SELECT id_game, status FROM game_invites WHERE ID = ? AND receiver_id = ? FOR UPDATE`,
      [inviteId, userId],
    );
    if (!invite) throw new Error("Invitation introuvable");
    if (invite.status !== "Pending") throw new Error("Invitation déjà traitée");

    if (!accept) {
      await connection.execute(
        `UPDATE game_invites SET status = 'Rejected' WHERE ID = ?`,
        [inviteId],
      );
      await connection.commit();
      return { success: true };
    }

    const [[game]] = await connection.execute(
      `SELECT * FROM games WHERE id_Game = ?`,
      [invite.id_game],
    );

    let unavailable = null;
    if (!game) unavailable = "Partie introuvable";
    else if (game.status !== "preparation")
      unavailable = "La partie a déjà commencé";
    else {
      const total = totalPlayersFor(game);
      if (total !== null) {
        const [[{ count }]] = await connection.execute(
          `SELECT COUNT(*) AS count FROM game_players WHERE id_game = ? AND ${ACTIVE}`,
          [invite.id_game],
        );
        const [already] = await connection.execute(
          `SELECT 1 FROM game_players WHERE id_game = ? AND id_player = ?`,
          [invite.id_game, userId],
        );
        if (already.length === 0 && count >= total)
          unavailable = "La partie est complète";
      }
    }

    if (unavailable) {
      await connection.execute(
        `UPDATE game_invites SET status = 'Rejected' WHERE ID = ?`,
        [inviteId],
      );
      await connection.commit();
      throw new Error(unavailable);
    }

    await connection.execute(
      `UPDATE game_invites SET status = 'Accepted' WHERE ID = ?`,
      [inviteId],
    );
    await connection.execute(
      `INSERT IGNORE INTO game_players (id_game, id_player, player_status) 
       VALUES (?, ?, 'in_game')`,
      [invite.id_game, userId],
    );

    await connection.commit();
    return { success: true };
  } catch (err) {
    await connection.rollback().catch(() => {});
    throw err;
  } finally {
    connection.release();
  }
}

/**
 * SUPPRIMER une invitation
 * Seuls l'expéditeur ou le destinataire peuvent la supprimer.
 */
export async function removeInvitationFromDB(inviteId, userId) {
  const [result] = await db.execute(
    `DELETE FROM game_invites WHERE ID = ? AND (receiver_id = ? OR sender_id = ?)`,
    [inviteId, userId, userId],
  );
  return result.affectedRows > 0;
}
