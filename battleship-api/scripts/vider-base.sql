-- ============================================================
--  vider-base.sql
--  SUPPRIME TOUTES LES TABLES de la base sélectionnée (celle indiquée à la connexion).
--  À utiliser AVANT d'importer battleship-reparee.sql sur une base qui contient déjà
--  l'ancienne structure.
--
--  ⚠️ IRRÉVERSIBLE : fais une sauvegarde (mysqldump / Exporter) avant.
--  Les clés étrangères sont désactivées le temps de la suppression (sinon l'ordre des
--  DROP poserait problème). Sans effet sur une base déjà vide.
-- ============================================================
SET FOREIGN_KEY_CHECKS = 0;
SET SESSION group_concat_max_len = 100000;

SET @tables = (
  SELECT GROUP_CONCAT(CONCAT('`', table_name, '`'))
  FROM information_schema.tables
  WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
);

SET @sql = IF(@tables IS NULL,
              'SELECT "Base déjà vide" AS info',
              CONCAT('DROP TABLE IF EXISTS ', @tables));

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET FOREIGN_KEY_CHECKS = 1;
