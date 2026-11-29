-- Base RÉPARÉE à partir de l'export battleship.sql :
--   clés étrangères et clé unique ajoutées ; les 6 avatars SVG de test ont été retirés.
--   La table `avatar` est VIDE : lance ensuite `node scripts/restore-avatars.js` (ou --sql=avatars.sql).
--   À importer dans une base VIDE (le fichier crée les tables, il ne supprime rien).
-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Hôte : 127.0.0.1
-- Généré le : ven. 27 nov. 2026 à 10:29
-- Version du serveur : 10.4.32-MariaDB
-- Version de PHP : 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Base de données : `battleship`
--

-- --------------------------------------------------------

--
-- Structure de la table `avatar`
--

CREATE TABLE `avatar` (
  `ID_Avatar` int(11) NOT NULL,
  `Avatar` longblob NOT NULL,
  `Name` varchar(255) NOT NULL,
  `mime_type` varchar(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `avatar`
--

-- (la table `avatar` est volontairement vide : les vrais avatars sont ajoutés par scripts/restore-avatars.js)

-- --------------------------------------------------------

--
-- Structure de la table `credit`
--

CREATE TABLE `credit` (
  `ID_Crédit` int(11) NOT NULL,
  `Credit` text NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `credit`
--

INSERT INTO `credit` (`ID_Crédit`, `Credit`) VALUES
(0, 'QRM Studio\n\n\nPHP Developer: Quentin\n\n\nCSharp Developer: Romain\n\n\nVue Developer: Mael');

-- --------------------------------------------------------

--
-- Structure de la table `friends`
--

CREATE TABLE `friends` (
  `ID_Friends` int(11) NOT NULL,
  `Sender_ID` int(11) NOT NULL,
  `Receiver_ID` int(11) NOT NULL,
  `Status` enum('Pending','Accepted','Rejected','') NOT NULL DEFAULT 'Pending'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure de la table `games`
--

CREATE TABLE `games` (
  `id_Game` int(11) NOT NULL,
  `id_game_mode` int(11) NOT NULL,
  `id_game_type` int(11) NOT NULL,
  `id_team_mode` int(11) DEFAULT NULL,
  `id_version` int(11) NOT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `status` enum('preparation','placement','in_progress','finished') NOT NULL DEFAULT 'preparation',
  `winner_id` int(11) DEFAULT NULL,
  `id_creator` int(11) DEFAULT NULL,
  `current_round` int(11) DEFAULT 1,
  `taille_grille` int(11) NOT NULL DEFAULT 10,
  `last_turn_timestamp` bigint(20) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure de la table `game_invites`
--

CREATE TABLE `game_invites` (
  `ID` int(11) NOT NULL,
  `id_game` int(11) NOT NULL,
  `sender_id` int(11) NOT NULL,
  `receiver_id` int(11) NOT NULL,
  `status` enum('Pending','Accepted','Rejected') NOT NULL DEFAULT 'Pending',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure de la table `game_players`
--

CREATE TABLE `game_players` (
  `id_GP` int(11) NOT NULL,
  `id_game` int(11) NOT NULL,
  `id_player` int(11) NOT NULL,
  `team_number` int(11) DEFAULT NULL,
  `player_status` enum('in_game','left','finished','invited','dead') DEFAULT 'invited'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure de la table `mode`
--

CREATE TABLE `mode` (
  `id_Mode` int(11) NOT NULL,
  `name` varchar(20) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `mode`
--

INSERT INTO `mode` (`id_Mode`, `name`) VALUES
(1, 'Public'),
(2, 'Private');

-- --------------------------------------------------------

--
-- Structure de la table `option`
--

CREATE TABLE `option` (
  `ID_Option` int(11) NOT NULL,
  `Volume` int(11) NOT NULL,
  `Languages` varchar(255) NOT NULL,
  `Colorblind` tinyint(1) NOT NULL,
  `Theme` blob NOT NULL,
  `ID_Users` int(11) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `option`
--

INSERT INTO `option` (`ID_Option`, `Volume`, `Languages`, `Colorblind`, `Theme`, `ID_Users`) VALUES
(6, 15, 'French', 0, 0x6e6f726d616c, 3),
(7, 78, 'fr', 1, 0x6e6f726d616c, 34);

-- --------------------------------------------------------

--
-- Structure de la table `player_boards`
--

CREATE TABLE `player_boards` (
  `id` int(11) NOT NULL,
  `game_id` int(11) NOT NULL,
  `player_id` int(11) NOT NULL,
  `board_json` text NOT NULL,
  `validated` tinyint(1) DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure de la table `ratio`
--

CREATE TABLE `ratio` (
  `ID_Profil` int(11) NOT NULL,
  `Win` int(11) NOT NULL DEFAULT 0,
  `Defeat` int(11) NOT NULL DEFAULT 0,
  `Game_Played` int(11) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

-- --------------------------------------------------------

--
-- Structure de la table `rules`
--

CREATE TABLE `rules` (
  `ID_Rules` int(11) NOT NULL,
  `French` text NOT NULL,
  `Belgium` text NOT NULL,
  `BattleRoyal` text NOT NULL,
  `Team` text NOT NULL,
  `French_en` text DEFAULT NULL,
  `Belgium_en` text DEFAULT NULL,
  `BattleRoyal_en` text DEFAULT NULL,
  `Team_en` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `rules`
--

INSERT INTO `rules` (`ID_Rules`, `French`, `Belgium`, `BattleRoyal`, `Team`, `French_en`, `Belgium_en`, `BattleRoyal_en`, `Team_en`) VALUES
(3, 'Le mode de jeu Français comporte 5 bateaux : \n	- Porte-avions (5 cases)\n	- Croiseur (4 cases)\n	- 2 Contre-torpilleurs (3 cases)\n	- Torpilleur (2 cases)', 'Le mode de jeu Belges comporte 10 bateaux :\n	- Cuirassé (4 cases)\n	- 2 Croiseurs (3 cases)\n	- 3 Torpilleurs (2 cases)\n	- 4 Sous-marins (1 case)', 'Battle Royal:\n\nLe mode de jeu Battle Royal permet aux joueurs de s\'affronter en un contre tous, sans limite de participants. Il est possible de jouer en mode public ou privé, en version française ou belge.', 'Par équipe:\n\nLe mode de jeu en Équipe permet aux joueurs de s\'affronter en équipe de 2, 3 et 4. Il est possible de faire de plus grande équipe mais seulement en privé. Mode accessible en public et privé, en version française et belge.', 'The French game mode includes 5 ships:\n        \n	- Aircraft Carrier (5 spaces)\n	- Cruiser (4 spaces)\n	- 2 Destroyers (3 spaces)\n	- Torpedo Boat (2 spaces)', 'The Belgian game mode includes 10 ships:\n        \n	- Battleship (4 spaces)\n	- 2 Cruisers (3 spaces)\n	- 3 Torpedo Boats (2 spaces)\n	- 4 Submarines (1 space)', 'Battle Royal:\n\nThe Battle Royal game mode allows players to compete one-on-one, with no limit on the number of participants. \nIt is possible to play in public or private mode, in the French or Belgian versions.', 'Team:\n\nThe Team game mode allows players to compete in teams of 2, 3, and 4. Larger teams are possible, but only in private mode. \nThis mode is accessible in public and private mode, in the French and Belgian versions.');

-- --------------------------------------------------------

--
-- Structure de la table `shop_items`
--

CREATE TABLE `shop_items` (
  `id` int(11) NOT NULL,
  `slug` varchar(50) NOT NULL,
  `name` varchar(100) NOT NULL,
  `description` varchar(255) DEFAULT '',
  `category` enum('theme','avatar','title') NOT NULL DEFAULT 'theme',
  `price` int(11) NOT NULL DEFAULT 0,
  `css_vars` text DEFAULT NULL,
  `preview_color` varchar(7) DEFAULT '#ffffff',
  `sort_order` int(11) DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `shop_items`
--

INSERT INTO `shop_items` (`id`, `slug`, `name`, `description`, `category`, `price`, `css_vars`, `preview_color`, `sort_order`) VALUES
(1, 'default', 'Classique', 'Le theme naval par defaut. Gratuit.', 'theme', 0, '{\"--ocean-deep\":\"#071520\",\"--ocean-mid\":\"#0d2137\",\"--brass\":\"#c8933e\",\"--brass-light\":\"#eac040\",\"--accent\":\"#5eead4\"}', '#0d2137', 1),
(2, 'crimson', 'Amiral Rouge', 'Tons rouges et or — pour les commandants aguerris.', 'theme', 200, '{\"--ocean-deep\":\"#1a0a0a\",\"--ocean-mid\":\"#2d1111\",\"--brass\":\"#d4443c\",\"--brass-light\":\"#ff6b5e\",\"--accent\":\"#ff9a8b\"}', '#2d1111', 2),
(3, 'arctic', 'Arctique', 'Bleu glace et blanc — guerre dans le grand nord.', 'theme', 200, '{\"--ocean-deep\":\"#0a1a2e\",\"--ocean-mid\":\"#122a44\",\"--brass\":\"#6fb4d4\",\"--brass-light\":\"#a0d8ef\",\"--accent\":\"#d0f0ff\"}', '#122a44', 3),
(4, 'abyss', 'Abysses', 'Violet profond — terreur des profondeurs.', 'theme', 350, '{\"--ocean-deep\":\"#0d0818\",\"--ocean-mid\":\"#1a1030\",\"--brass\":\"#9b59b6\",\"--brass-light\":\"#c084e0\",\"--accent\":\"#e0b0ff\"}', '#1a1030', 4),
(5, 'phantom', 'Fantome', 'Gris spectral et vert pale — flotte invisible.', 'theme', 350, '{\"--ocean-deep\":\"#0e0e0e\",\"--ocean-mid\":\"#1a1a1a\",\"--brass\":\"#7a7a7a\",\"--brass-light\":\"#a0a0a0\",\"--accent\":\"#b0ffb0\"}', '#1a1a1a', 5),
(6, 'gold', 'Or Massif', 'Or et noir — pour les plus riches capitaines.', 'theme', 500, '{\"--ocean-deep\":\"#0f0a00\",\"--ocean-mid\":\"#1a1400\",\"--brass\":\"#ffd700\",\"--brass-light\":\"#ffe44d\",\"--accent\":\"#fff8b0\"}', '#1a1400', 6);

-- --------------------------------------------------------

--
-- Structure de la table `shots`
--

CREATE TABLE `shots` (
  `id_shot` int(11) NOT NULL,
  `id_game` int(11) NOT NULL,
  `id_player` int(11) NOT NULL,
  `target_id` int(11) DEFAULT NULL,
  `target_x` int(11) NOT NULL,
  `target_y` int(11) NOT NULL,
  `result` enum('hit','miss','sunk') DEFAULT 'miss',
  `state` enum('pending','resolved') DEFAULT 'pending',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `turn` int(11) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure de la table `skin_active`
--

CREATE TABLE `skin_active` (
  `id_user` int(11) NOT NULL,
  `category` enum('avatar','bateau','fond') NOT NULL,
  `id_theme` int(11) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

-- --------------------------------------------------------

--
-- Structure de la table `skin_purchases`
--

CREATE TABLE `skin_purchases` (
  `id` int(11) NOT NULL,
  `id_user` int(11) NOT NULL,
  `id_theme` int(11) NOT NULL,
  `purchased_at` datetime DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

-- --------------------------------------------------------

--
-- Structure de la table `skin_themes`
--

CREATE TABLE `skin_themes` (
  `id` int(11) NOT NULL,
  `category` enum('avatar','bateau','fond') NOT NULL,
  `name` varchar(100) NOT NULL,
  `price` int(11) NOT NULL DEFAULT 0,
  `folder_name` varchar(100) NOT NULL,
  `image_prefix` varchar(50) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

--
-- Déchargement des données de la table `skin_themes`
--

INSERT INTO `skin_themes` (`id`, `category`, `name`, `price`, `folder_name`, `image_prefix`) VALUES
(1, 'avatar', 'Cosmique', 5000, 'Cosmique', 'cosmique'),
(2, 'avatar', 'Cyberpunk', 3000, 'Cyberpunk', 'neon'),
(3, 'avatar', 'Enfer', 800, 'Enfer', 'enfer'),
(4, 'avatar', 'Abyssal', 700, 'Abyssal', 'fantome'),
(5, 'avatar', 'Fleur Spirituel', 600, 'FleurSpirituel', 'fleur');

-- --------------------------------------------------------

--
-- Structure de la table `team_mode`
--

CREATE TABLE `team_mode` (
  `id_Team` int(11) NOT NULL,
  `team_size` int(11) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `team_mode`
--

INSERT INTO `team_mode` (`id_Team`, `team_size`) VALUES
(1, 1),
(2, 2),
(3, 3),
(4, 4);

-- --------------------------------------------------------

--
-- Structure de la table `traductions`
--

CREATE TABLE `traductions` (
  `id` int(11) NOT NULL,
  `lang` varchar(5) NOT NULL,
  `key` varchar(100) NOT NULL,
  `value` text NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

-- --------------------------------------------------------

--
-- Structure de la table `type`
--

CREATE TABLE `type` (
  `id_Type` int(11) NOT NULL,
  `name` varchar(20) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `type`
--

INSERT INTO `type` (`id_Type`, `name`) VALUES
(1, 'BattleRoyal'),
(2, 'Team'),
(3, 'Solo');

-- --------------------------------------------------------

--
-- Structure de la table `update`
--

CREATE TABLE `update` (
  `ID_Update` int(11) NOT NULL,
  `Last_version` varchar(255) NOT NULL,
  `New_version` text NOT NULL,
  `New_version_fr` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `update`
--

INSERT INTO `update` (`ID_Update`, `Last_version`, `New_version`, `New_version_fr`) VALUES
(0, '', 'Welcome, Commander!\n\nYou have just joined the very first version of our Simultaneous Multiplayer Naval Battle game!\n\nPrepare your fleet, sharpen your strategy, and dive into intense naval warfare against other players in real-time.\n\nThank you for being part of this adventure from the very beginning – your mission starts now!\nAbout this first version:\n\nThis initial version of the game is a playable prototype that allows you to face another player simultaneously; each of you places your fleet and launches attacks at the same time.\n\nAvailable features:\n\nManual fleet placement\n\nSimultaneous attack system\n\nSimple and functional game interface\n\nDisplay of hits and misses\n\nThe objective: To test the core mechanics of real-time multiplayer gameplay and gather your feedback to improve the experience!\n\nMany improvements are on the way, including in-game chat, firing animations, a ranking system, and much more...', 'Bienvenue Commandant ! \n\nTu viens de rejoindre la toute première version de notre jeu Bataille Navale Multijoueur en Simultané !\n\nPrépare ta flotte, affûte ta stratégie, et plonge dans une guerre navale intense contre d\'autres joueurs en temps réel.\n\nMerci de faire partie de cette aventure dès le début – ta mission commence maintenant !\nÀ propos de cette première version :\n\nCette version initiale du jeu est un prototype jouable qui te permet d\'affronter un autre joueur en simultané, chacun plaçant sa flotte et lançant ses attaques en même temps.\n\nFonctionnalités disponibles :\n\nPlacement manuel de la flotte\n\nSystème d’attaque en simultané\n\nInterface de jeu simple et fonctionnelle\n\nAffichage des tirs réussis et ratés\n\nL’objectif : tester les bases du gameplay multijoueur en temps réel, et récolter vos retours pour améliorer l’expérience !\n\nDe nombreuses améliorations sont à venir, comme le chat en jeu, des animations de tirs, un système de classement, et bien plus encore...');

-- --------------------------------------------------------

--
-- Structure de la table `users`
--

CREATE TABLE `users` (
  `ID_Users` int(11) NOT NULL,
  `Email` varchar(255) NOT NULL,
  `Password` varchar(255) NOT NULL,
  `Pseudo` varchar(50) NOT NULL,
  `BirthDay` date NOT NULL,
  `Avatar` int(11) DEFAULT 1,
  `niveau` int(11) NOT NULL DEFAULT 0,
  `xp` int(11) NOT NULL DEFAULT 0,
  `Online` int(11) NOT NULL DEFAULT 0,
  `Gold` int(11) NOT NULL DEFAULT 0,
  `Created_At` timestamp NOT NULL DEFAULT current_timestamp(),
  `active_theme` varchar(50) DEFAULT 'default'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure de la table `user_purchases`
--

CREATE TABLE `user_purchases` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `item_id` int(11) NOT NULL,
  `purchased_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure de la table `version`
--

CREATE TABLE `version` (
  `id_Version` int(11) NOT NULL,
  `name` varchar(20) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Déchargement des données de la table `version`
--

INSERT INTO `version` (`id_Version`, `name`) VALUES
(1, 'French'),
(2, 'Belgium');

--
-- Index pour les tables déchargées
--

--
-- Index pour la table `avatar`
--
ALTER TABLE `avatar`
  ADD PRIMARY KEY (`ID_Avatar`);

--
-- Index pour la table `credit`
--
ALTER TABLE `credit`
  ADD PRIMARY KEY (`ID_Crédit`);

--
-- Index pour la table `friends`
--
ALTER TABLE `friends`
  ADD PRIMARY KEY (`ID_Friends`),
  ADD KEY `fk_sender` (`Sender_ID`),
  ADD KEY `fk_receiver` (`Receiver_ID`);

--
-- Index pour la table `games`
--
ALTER TABLE `games`
  ADD PRIMARY KEY (`id_Game`),
  ADD KEY `game_mode_id` (`id_game_mode`),
  ADD KEY `game_type_id` (`id_game_type`),
  ADD KEY `team_mode_id` (`id_team_mode`),
  ADD KEY `version_id` (`id_version`),
  ADD KEY `fk_winner` (`winner_id`),
  ADD KEY `fk_creator` (`id_creator`);

--
-- Index pour la table `game_invites`
--
ALTER TABLE `game_invites`
  ADD PRIMARY KEY (`ID`),
  ADD KEY `fk_gi_sender` (`sender_id`),
  ADD KEY `fk_gi_receiver` (`receiver_id`),
  ADD KEY `fk_gi_game` (`id_game`);

--
-- Index pour la table `game_players`
--
ALTER TABLE `game_players`
  ADD PRIMARY KEY (`id_GP`),
  ADD KEY `game_id` (`id_game`),
  ADD KEY `player_id` (`id_player`);

--
-- Index pour la table `mode`
--
ALTER TABLE `mode`
  ADD PRIMARY KEY (`id_Mode`);

--
-- Index pour la table `option`
--
ALTER TABLE `option`
  ADD PRIMARY KEY (`ID_Option`),
  ADD KEY `fk_options_users` (`ID_Users`);

--
-- Index pour la table `player_boards`
--
ALTER TABLE `player_boards`
  ADD PRIMARY KEY (`id`),
  ADD KEY `game_id` (`game_id`),
  ADD KEY `player_id` (`player_id`);

--
-- Index pour la table `ratio`
--
ALTER TABLE `ratio`
  ADD PRIMARY KEY (`ID_Profil`);

--
-- Index pour la table `rules`
--
ALTER TABLE `rules`
  ADD PRIMARY KEY (`ID_Rules`);

--
-- Index pour la table `shop_items`
--
ALTER TABLE `shop_items`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `slug` (`slug`);

--
-- Index pour la table `shots`
--
ALTER TABLE `shots`
  ADD PRIMARY KEY (`id_shot`),
  ADD KEY `id_game` (`id_game`),
  ADD KEY `id_player` (`id_player`);

--
-- Index pour la table `skin_active`
--
ALTER TABLE `skin_active`
  ADD PRIMARY KEY (`id_user`,`category`),
  ADD KEY `id_theme` (`id_theme`);

--
-- Index pour la table `skin_purchases`
--
ALTER TABLE `skin_purchases`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `id_user` (`id_user`,`id_theme`),
  ADD KEY `id_theme` (`id_theme`);

--
-- Index pour la table `skin_themes`
--
ALTER TABLE `skin_themes`
  ADD PRIMARY KEY (`id`);

--
-- Index pour la table `team_mode`
--
ALTER TABLE `team_mode`
  ADD PRIMARY KEY (`id_Team`);

--
-- Index pour la table `traductions`
--
ALTER TABLE `traductions`
  ADD PRIMARY KEY (`id`);

--
-- Index pour la table `type`
--
ALTER TABLE `type`
  ADD PRIMARY KEY (`id_Type`);

--
-- Index pour la table `update`
--
ALTER TABLE `update`
  ADD PRIMARY KEY (`ID_Update`);

--
-- Index pour la table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`ID_Users`),
  ADD KEY `fk_user_avatar` (`Avatar`);

--
-- Index pour la table `user_purchases`
--
ALTER TABLE `user_purchases`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_user_item` (`user_id`,`item_id`),
  ADD KEY `item_id` (`item_id`);

--
-- Index pour la table `version`
--
ALTER TABLE `version`
  ADD PRIMARY KEY (`id_Version`);

--
-- AUTO_INCREMENT pour les tables déchargées
--

--
-- AUTO_INCREMENT pour la table `avatar`
--
ALTER TABLE `avatar`
  MODIFY `ID_Avatar` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=25;

--
-- AUTO_INCREMENT pour la table `friends`
--
ALTER TABLE `friends`
  MODIFY `ID_Friends` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT pour la table `games`
--
ALTER TABLE `games`
  MODIFY `id_Game` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=88;

--
-- AUTO_INCREMENT pour la table `game_invites`
--
ALTER TABLE `game_invites`
  MODIFY `ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT pour la table `game_players`
--
ALTER TABLE `game_players`
  MODIFY `id_GP` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=181;

--
-- AUTO_INCREMENT pour la table `mode`
--
ALTER TABLE `mode`
  MODIFY `id_Mode` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT pour la table `option`
--
ALTER TABLE `option`
  MODIFY `ID_Option` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=9;

--
-- AUTO_INCREMENT pour la table `player_boards`
--
ALTER TABLE `player_boards`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=169;

--
-- AUTO_INCREMENT pour la table `rules`
--
ALTER TABLE `rules`
  MODIFY `ID_Rules` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT pour la table `shop_items`
--
ALTER TABLE `shop_items`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=7;

--
-- AUTO_INCREMENT pour la table `shots`
--
ALTER TABLE `shots`
  MODIFY `id_shot` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3762;

--
-- AUTO_INCREMENT pour la table `skin_purchases`
--
ALTER TABLE `skin_purchases`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT pour la table `skin_themes`
--
ALTER TABLE `skin_themes`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT pour la table `team_mode`
--
ALTER TABLE `team_mode`
  MODIFY `id_Team` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT pour la table `traductions`
--
ALTER TABLE `traductions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=227;

--
-- AUTO_INCREMENT pour la table `type`
--
ALTER TABLE `type`
  MODIFY `id_Type` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT pour la table `users`
--
ALTER TABLE `users`
  MODIFY `ID_Users` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=57;

--
-- AUTO_INCREMENT pour la table `user_purchases`
--
ALTER TABLE `user_purchases`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=38;

--
-- AUTO_INCREMENT pour la table `version`
--
ALTER TABLE `version`
  MODIFY `id_Version` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- Contraintes pour les tables déchargées
--

--
-- Contraintes pour la table `games`
--
ALTER TABLE `games`
  ADD CONSTRAINT `fk_creator` FOREIGN KEY (`id_creator`) REFERENCES `users` (`ID_Users`),
  ADD CONSTRAINT `fk_winner` FOREIGN KEY (`winner_id`) REFERENCES `users` (`ID_Users`),
  ADD CONSTRAINT `games_ibfk_1` FOREIGN KEY (`id_game_mode`) REFERENCES `mode` (`id_Mode`),
  ADD CONSTRAINT `games_ibfk_2` FOREIGN KEY (`id_game_type`) REFERENCES `type` (`id_Type`),
  ADD CONSTRAINT `games_ibfk_3` FOREIGN KEY (`id_team_mode`) REFERENCES `team_mode` (`id_Team`),
  ADD CONSTRAINT `games_ibfk_4` FOREIGN KEY (`id_version`) REFERENCES `version` (`id_Version`);
-- ------------------------------------------------------------
-- Ajouts de réparation (battleship-reparee.sql)
-- ------------------------------------------------------------

-- Réglages (`option`) de comptes qui n'existent plus (utilisateurs 3 et 34) : sans leur
-- compte ils sont inutilisables et feraient échouer la clé étrangère ci-dessous.
DELETE FROM `option` WHERE `ID_Users` NOT IN (SELECT `ID_Users` FROM `users`);

-- Les IDs d'avatar <= 18 sont réservés aux avatars par défaut (cf. routes/user.js) :
-- les avatars importés par les joueurs commenceront donc à 19.
ALTER TABLE `avatar` AUTO_INCREMENT = 19;

-- Un joueur ne peut pas être inscrit deux fois dans la même partie
ALTER TABLE `game_players` ADD UNIQUE KEY `uq_game_player` (`id_game`, `id_player`);

-- Clés étrangères (absentes de l'export local ; `games` les avait déjà)
ALTER TABLE `friends`
  ADD CONSTRAINT `fk_receiver` FOREIGN KEY (`Receiver_ID`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_sender` FOREIGN KEY (`Sender_ID`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE;

ALTER TABLE `game_invites`
  ADD CONSTRAINT `fk_gi_game` FOREIGN KEY (`id_game`) REFERENCES `games` (`id_Game`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_gi_receiver` FOREIGN KEY (`receiver_id`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_gi_sender` FOREIGN KEY (`sender_id`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE;

ALTER TABLE `game_players`
  ADD CONSTRAINT `game_players_ibfk_1` FOREIGN KEY (`id_game`) REFERENCES `games` (`id_Game`) ON DELETE CASCADE,
  ADD CONSTRAINT `game_players_ibfk_2` FOREIGN KEY (`id_player`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE;

ALTER TABLE `option`
  ADD CONSTRAINT `fk_options_users` FOREIGN KEY (`ID_Users`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE;

ALTER TABLE `player_boards`
  ADD CONSTRAINT `player_boards_ibfk_1` FOREIGN KEY (`game_id`) REFERENCES `games` (`id_Game`) ON DELETE CASCADE,
  ADD CONSTRAINT `player_boards_ibfk_2` FOREIGN KEY (`player_id`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE;

ALTER TABLE `ratio`
  ADD CONSTRAINT `ratio_ibfk_1` FOREIGN KEY (`ID_Profil`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE;

ALTER TABLE `shots`
  ADD CONSTRAINT `shots_ibfk_1` FOREIGN KEY (`id_game`) REFERENCES `games` (`id_Game`) ON DELETE CASCADE,
  ADD CONSTRAINT `shots_ibfk_2` FOREIGN KEY (`id_player`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE;

ALTER TABLE `skin_active`
  ADD CONSTRAINT `skin_active_ibfk_1` FOREIGN KEY (`id_user`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE,
  ADD CONSTRAINT `skin_active_ibfk_2` FOREIGN KEY (`id_theme`) REFERENCES `skin_themes` (`id`) ON DELETE CASCADE;

ALTER TABLE `skin_purchases`
  ADD CONSTRAINT `skin_purchases_ibfk_1` FOREIGN KEY (`id_user`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE,
  ADD CONSTRAINT `skin_purchases_ibfk_2` FOREIGN KEY (`id_theme`) REFERENCES `skin_themes` (`id`) ON DELETE CASCADE;

ALTER TABLE `users`
  ADD CONSTRAINT `fk_user_avatar` FOREIGN KEY (`Avatar`) REFERENCES `avatar` (`ID_Avatar`) ON DELETE SET NULL;

ALTER TABLE `user_purchases`
  ADD CONSTRAINT `user_purchases_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`ID_Users`) ON DELETE CASCADE,
  ADD CONSTRAINT `user_purchases_ibfk_2` FOREIGN KEY (`item_id`) REFERENCES `shop_items` (`id`) ON DELETE CASCADE;

COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
