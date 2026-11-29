-- ============================================================
--  migration-en-place.sql  —  met la base EN LIGNE à niveau SANS toucher aux comptes.
--
--  CONSERVE : utilisateurs, parties, amis valides, achats, avatars.
--  SUPPRIME seulement : les inscriptions en double et les lignes ORPHELINES
--  (inscriptions / amitiés qui pointent vers un compte ou une partie qui n'existe plus).
--  Écrit pour MariaDB 10.x. REJOUABLE sans danger, depuis n'importe quel état.
--
--  AVANT : 1) sauvegarde fraîche (mysqldump)   2) verifier-schema.sql
--
--  Sécurité : les NOUVELLES clés étrangères sont ajoutées AVANT de supprimer les anciennes.
--  Si l'ajout échoue, les anciennes protections restent en place.
-- ============================================================

-- 0. Information : ce qui va être nettoyé (lignes qui n'ont plus de propriétaire)
SELECT 'inscriptions (game_players) sans compte' AS lignes_orphelines, COUNT(*) AS nombre
  FROM game_players gp LEFT JOIN users u ON u.ID_Users = gp.id_player WHERE u.ID_Users IS NULL
UNION ALL SELECT 'inscriptions (game_players) sans partie', COUNT(*)
  FROM game_players gp LEFT JOIN games g ON g.id_Game = gp.id_game WHERE g.id_Game IS NULL
UNION ALL SELECT 'amitiés (friends) dont l''expéditeur n''existe plus', COUNT(*)
  FROM friends f LEFT JOIN users u ON u.ID_Users = f.Sender_ID WHERE u.ID_Users IS NULL
UNION ALL SELECT 'amitiés (friends) dont le destinataire n''existe plus', COUNT(*)
  FROM friends f LEFT JOIN users u ON u.ID_Users = f.Receiver_ID WHERE u.ID_Users IS NULL;

-- 1. Avatars : mime_type = format réel
UPDATE avatar SET mime_type = 'image/png'
 WHERE HEX(LEFT(Avatar, 4)) = '89504E47' AND (mime_type IS NULL OR mime_type <> 'image/png');
UPDATE avatar SET mime_type = 'image/jpeg'
 WHERE HEX(LEFT(Avatar, 3)) = 'FFD8FF' AND (mime_type IS NULL OR mime_type <> 'image/jpeg');

-- 2. game_players : doublons (on garde la ligne la plus ancienne) + clé unique
DELETE gp1 FROM game_players gp1
JOIN game_players gp2
  ON gp1.id_game = gp2.id_game AND gp1.id_player = gp2.id_player AND gp1.id_GP > gp2.id_GP;
ALTER TABLE game_players ADD UNIQUE KEY IF NOT EXISTS uq_game_player (id_game, id_player);

-- 3. Lignes orphelines : elles empêchent d'ajouter les clés étrangères
DELETE gp FROM game_players gp LEFT JOIN users u ON u.ID_Users = gp.id_player WHERE u.ID_Users IS NULL;
DELETE gp FROM game_players gp LEFT JOIN games g ON g.id_Game  = gp.id_game   WHERE g.id_Game  IS NULL;
DELETE f  FROM friends f LEFT JOIN users u ON u.ID_Users = f.Sender_ID   WHERE u.ID_Users IS NULL;
DELETE f  FROM friends f LEFT JOIN users u ON u.ID_Users = f.Receiver_ID WHERE u.ID_Users IS NULL;

-- 4. NOUVELLES clés étrangères en cascade (ajoutées d'abord, sous de NOUVEAUX noms)
ALTER TABLE game_players
  ADD CONSTRAINT fk_gp_game   FOREIGN KEY IF NOT EXISTS (id_game)   REFERENCES games (id_Game)   ON DELETE CASCADE,
  ADD CONSTRAINT fk_gp_player FOREIGN KEY IF NOT EXISTS (id_player) REFERENCES users (ID_Users) ON DELETE CASCADE;
ALTER TABLE friends
  ADD CONSTRAINT fk_friends_sender   FOREIGN KEY IF NOT EXISTS (Sender_ID)   REFERENCES users (ID_Users) ON DELETE CASCADE,
  ADD CONSTRAINT fk_friends_receiver FOREIGN KEY IF NOT EXISTS (Receiver_ID) REFERENCES users (ID_Users) ON DELETE CASCADE;

-- 5. ANCIENNES clés (sans cascade) : supprimées seulement maintenant
ALTER TABLE game_players
  DROP FOREIGN KEY IF EXISTS game_players_ibfk_1,
  DROP FOREIGN KEY IF EXISTS game_players_ibfk_2;
ALTER TABLE friends
  DROP FOREIGN KEY IF EXISTS fk_sender,
  DROP FOREIGN KEY IF EXISTS fk_receiver;

-- Contrôle final : 2 clés par table, toutes en CASCADE
SELECT table_name AS `table`, constraint_name AS contrainte, delete_rule AS a_la_suppression
FROM information_schema.referential_constraints
WHERE constraint_schema = DATABASE() AND table_name IN ('friends', 'game_players')
ORDER BY table_name, constraint_name;