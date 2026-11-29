-- ============================================================
--  verifier-schema.sql  —  LECTURE SEULE : ne modifie RIEN.
--  À lancer sur la base EN LIGNE avant de déployer le nouveau code et avant la migration.
--  N'affiche aucune donnée personnelle.
-- ============================================================

SELECT '=== 1. Colonnes dont le nouveau code a besoin ET qui MANQUENT (attendu : aucune ligne) ===' AS info;
SELECT req.t AS `table`, req.c AS colonne_manquante
FROM (
  SELECT 'users' t, 'ID_Users' c UNION ALL SELECT 'users','Email' UNION ALL SELECT 'users','Password' UNION ALL SELECT 'users','Pseudo'
  UNION ALL SELECT 'users','BirthDay' UNION ALL SELECT 'users','Avatar' UNION ALL SELECT 'users','niveau' UNION ALL SELECT 'users','xp'
  UNION ALL SELECT 'users','Online' UNION ALL SELECT 'users','Gold'
  UNION ALL SELECT 'avatar','ID_Avatar' UNION ALL SELECT 'avatar','Avatar' UNION ALL SELECT 'avatar','Name' UNION ALL SELECT 'avatar','mime_type'
  UNION ALL SELECT 'ratio','ID_Profil' UNION ALL SELECT 'ratio','Win' UNION ALL SELECT 'ratio','Defeat' UNION ALL SELECT 'ratio','Game_Played'
  UNION ALL SELECT 'friends','ID_Friends' UNION ALL SELECT 'friends','Sender_ID' UNION ALL SELECT 'friends','Receiver_ID' UNION ALL SELECT 'friends','Status'
  UNION ALL SELECT 'games','id_Game' UNION ALL SELECT 'games','id_creator' UNION ALL SELECT 'games','id_game_mode' UNION ALL SELECT 'games','id_game_type'
  UNION ALL SELECT 'games','id_team_mode' UNION ALL SELECT 'games','id_version' UNION ALL SELECT 'games','status' UNION ALL SELECT 'games','winner_id'
  UNION ALL SELECT 'games','current_round' UNION ALL SELECT 'games','last_turn_timestamp'
  UNION ALL SELECT 'game_players','id_GP' UNION ALL SELECT 'game_players','id_game' UNION ALL SELECT 'game_players','id_player'
  UNION ALL SELECT 'game_players','team_number' UNION ALL SELECT 'game_players','player_status'
  UNION ALL SELECT 'player_boards','id' UNION ALL SELECT 'player_boards','game_id' UNION ALL SELECT 'player_boards','player_id'
  UNION ALL SELECT 'player_boards','board_json' UNION ALL SELECT 'player_boards','validated'
  UNION ALL SELECT 'shots','id_shot' UNION ALL SELECT 'shots','id_game' UNION ALL SELECT 'shots','id_player' UNION ALL SELECT 'shots','target_id'
  UNION ALL SELECT 'shots','target_x' UNION ALL SELECT 'shots','target_y' UNION ALL SELECT 'shots','result' UNION ALL SELECT 'shots','state'
  UNION ALL SELECT 'game_invites','ID' UNION ALL SELECT 'game_invites','id_game' UNION ALL SELECT 'game_invites','sender_id'
  UNION ALL SELECT 'game_invites','receiver_id' UNION ALL SELECT 'game_invites','status'
  UNION ALL SELECT 'skin_themes','id' UNION ALL SELECT 'skin_themes','name' UNION ALL SELECT 'skin_themes','category' UNION ALL SELECT 'skin_themes','price'
  UNION ALL SELECT 'skin_themes','image_prefix' UNION ALL SELECT 'skin_themes','folder_name'
  UNION ALL SELECT 'skin_purchases','id_user' UNION ALL SELECT 'skin_purchases','id_theme'
  UNION ALL SELECT 'skin_active','id_user' UNION ALL SELECT 'skin_active','category' UNION ALL SELECT 'skin_active','id_theme'
  UNION ALL SELECT 'mode','id_Mode' UNION ALL SELECT 'mode','name' UNION ALL SELECT 'version','id_Version' UNION ALL SELECT 'version','name'
) req
LEFT JOIN information_schema.columns ic
  ON ic.table_schema = DATABASE() AND ic.table_name = req.t AND ic.column_name = req.c
WHERE ic.column_name IS NULL;

SELECT '=== 2. Valeurs d''énumération dont le nouveau code a besoin ET qui MANQUENT (attendu : aucune ligne) ===' AS info;
SELECT req.t AS `table`, req.c AS colonne, req.v AS valeur_manquante, ic.column_type AS definition_actuelle
FROM (
  SELECT 'games' t, 'status' c, 'preparation' v UNION ALL SELECT 'games','status','placement' UNION ALL SELECT 'games','status','in_progress'
  UNION ALL SELECT 'games','status','finished'
  UNION ALL SELECT 'game_players','player_status','in_game' UNION ALL SELECT 'game_players','player_status','left' UNION ALL SELECT 'game_players','player_status','dead'
  UNION ALL SELECT 'shots','state','pending' UNION ALL SELECT 'shots','state','resolved'
  UNION ALL SELECT 'shots','result','hit' UNION ALL SELECT 'shots','result','miss' UNION ALL SELECT 'shots','result','sunk'
  UNION ALL SELECT 'game_invites','status','Pending' UNION ALL SELECT 'game_invites','status','Accepted' UNION ALL SELECT 'game_invites','status','Rejected'
  UNION ALL SELECT 'friends','Status','Pending' UNION ALL SELECT 'friends','Status','Accepted'
  UNION ALL SELECT 'skin_themes','category','avatar' UNION ALL SELECT 'skin_themes','category','bateau' UNION ALL SELECT 'skin_themes','category','fond'
) req
JOIN information_schema.columns ic
  ON ic.table_schema = DATABASE() AND ic.table_name = req.t AND ic.column_name = req.c
WHERE LOCATE(CONCAT('''', req.v, ''''), ic.column_type) = 0;

SELECT '=== 3. Clés étrangères de friends et game_players (avant migration : fk_sender, fk_receiver, game_players_ibfk_1/2 ; après : fk_friends_*, fk_gp_*) ===' AS info;
SELECT table_name AS `table`, constraint_name AS contrainte, referenced_table_name AS vers, delete_rule AS a_la_suppression
FROM information_schema.referential_constraints
WHERE constraint_schema = DATABASE() AND table_name IN ('friends', 'game_players')
ORDER BY table_name, constraint_name;

SELECT '=== 4. Joueurs inscrits en double dans une même partie (la migration les fusionne) ===' AS info;
SELECT COUNT(*) AS paires_en_double
FROM (SELECT id_game, id_player FROM game_players GROUP BY id_game, id_player HAVING COUNT(*) > 1) d;

SELECT '=== 5. Avatars : mime_type déclaré / format réel (JPEG=FFD8FF, PNG=89504E47) ===' AS info;
SELECT ID_Avatar, mime_type, LENGTH(Avatar) AS octets,
       CASE WHEN HEX(LEFT(Avatar,4)) = '89504E47' THEN 'PNG'
            WHEN HEX(LEFT(Avatar,3)) = 'FFD8FF'   THEN 'JPEG'
            WHEN LOCATE('<svg', Avatar) > 0        THEN 'SVG'
            ELSE 'inconnu' END AS format_reel
FROM avatar ORDER BY ID_Avatar;

SELECT '=== 6. Lignes ORPHELINES (la migration les supprime : elles pointent vers un compte / une partie qui n''existe plus) ===' AS info;
SELECT 'inscriptions (game_players) sans compte' AS cas, COUNT(*) AS nombre
  FROM game_players gp LEFT JOIN users u ON u.ID_Users = gp.id_player WHERE u.ID_Users IS NULL
UNION ALL SELECT 'inscriptions (game_players) sans partie', COUNT(*)
  FROM game_players gp LEFT JOIN games g ON g.id_Game = gp.id_game WHERE g.id_Game IS NULL
UNION ALL SELECT 'amitiés (friends) avec un compte disparu', COUNT(*)
  FROM friends f WHERE f.Sender_ID NOT IN (SELECT ID_Users FROM users) OR f.Receiver_ID NOT IN (SELECT ID_Users FROM users);