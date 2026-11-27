import express from "express";
import db from "../db.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// Toutes les routes de la boutique exigent un JWT valide.
// L'identité est celle du token : le userId éventuellement envoyé par le client est ignoré
// (avant, n'importe qui pouvait acheter/équiper avec le compte et l'or d'un autre joueur).
router.use(requireAuth);

const CATEGORIES = ["avatar", "bateau", "fond"];

// Récupérer l'arsenal (Skins + Achats + Actifs + Or)
router.get("/:userId", async (req, res) => {
  const userId = req.user.id;

  // L'arsenal (achats, or) est privé : on ne consulte que le sien
  if (Number(req.params.userId) !== userId) {
    return res.status(403).json({ success: false, message: "Accès interdit." });
  }

  try {
    // Tous les items de la boutique
    const [items] = await db.query("SELECT * FROM skin_themes");

    // Les achats du joueur
    const [purchases] = await db.query(
      "SELECT id_theme FROM skin_purchases WHERE id_user = ?",
      [userId],
    );

    // Ce que le joueur a d'équipé
    const [actives] = await db.query(
      "SELECT category, id_theme FROM skin_active WHERE id_user = ?",
      [userId],
    );

    // L'or actuel du joueur
    const [user] = await db.query("SELECT Gold FROM users WHERE ID_Users = ?", [
      userId,
    ]);

    if (!user.length) {
      return res
        .status(404)
        .json({ success: false, message: "Joueur introuvable" });
    }

    const activeIds = { avatar: null, bateau: null, fond: null };
    actives.forEach((row) => {
      activeIds[row.category] = row.id_theme;
    });

    res.json({
      success: true,
      items,
      ownedIds: purchases.map((p) => p.id_theme),
      activeIds: activeIds,
      gold: user[0].Gold,
    });
  } catch (err) {
    console.error("[shop/get]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

// Acheter un skin
//
// Corrections :
//  - la transaction utilise UNE connexion dédiée (getConnection). Avant, START TRANSACTION /
//    COMMIT étaient envoyés sur le pool, donc potentiellement sur des connexions différentes :
//    la "transaction" ne protégeait rien et le ROLLBACK pouvait tomber à côté.
//  - la ligne du joueur est verrouillée (FOR UPDATE) : deux achats simultanés ne peuvent
//    plus dépenser deux fois le même or.
//  - refus d'un skin déjà possédé (avant : double débit possible).
//  - le prix et le solde sont lus DANS la transaction.
router.post("/buy", async (req, res) => {
  const userId = req.user.id;
  const skinId = Number(req.body.skinId);

  if (!Number.isInteger(skinId) || skinId <= 0) {
    return res.status(400).json({ success: false, message: "Skin invalide" });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // Verrou sur le joueur EN PREMIER : sérialise ses achats concurrents.
    // Ce doit être la toute première lecture de la transaction : en REPEATABLE READ, le
    // snapshot est pris à la première lecture simple ; si on lisait autre chose avant le
    // verrou, le contrôle "déjà possédé" ne verrait pas l'achat validé entre-temps par une
    // requête concurrente et deux achats passeraient.
    const [[player]] = await conn.query(
      "SELECT Gold FROM users WHERE ID_Users = ? FOR UPDATE",
      [userId],
    );
    const [[item]] = await conn.query(
      "SELECT price FROM skin_themes WHERE id = ?",
      [skinId],
    );

    if (!item || !player) {
      await conn.rollback();
      return res
        .status(400)
        .json({ success: false, message: "Erreur de données" });
    }

    const [owned] = await conn.query(
      "SELECT 1 FROM skin_purchases WHERE id_user = ? AND id_theme = ?",
      [userId, skinId],
    );
    if (owned.length > 0) {
      await conn.rollback();
      return res
        .status(409)
        .json({ success: false, message: "Skin déjà possédé" });
    }

    const price = Number(item.price) || 0;
    const currentGold = Number(player.Gold) || 0;

    if (currentGold < price) {
      await conn.rollback();
      return res
        .status(400)
        .json({ success: false, message: "Fonds insuffisants !" });
    }

    await conn.query("UPDATE users SET Gold = Gold - ? WHERE ID_Users = ?", [
      price,
      userId,
    ]);
    await conn.query(
      "INSERT INTO skin_purchases (id_user, id_theme) VALUES (?, ?)",
      [userId, skinId],
    );

    await conn.commit();

    res.json({ success: true, newGold: currentGold - price });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error("[shop/buy]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  } finally {
    conn.release();
  }
});

// Équiper un skin
//
// Corrections : on n'équipe qu'un skin que le joueur POSSÈDE (ou gratuit), et la catégorie
// est validée (liste blanche + cohérence avec celle du skin). Avant, n'importe quel skin
// payant pouvait être équipé sans l'avoir acheté.
router.post("/equip", async (req, res) => {
  const userId = req.user.id;
  const skinId = Number(req.body.skinId) || 0;
  const category = String(req.body.category || "").toLowerCase();

  if (!CATEGORIES.includes(category)) {
    return res
      .status(400)
      .json({ success: false, message: "Catégorie invalide" });
  }

  try {
    // Déséquiper
    if (!skinId) {
      await db.query(
        "DELETE FROM skin_active WHERE id_user = ? AND category = ?",
        [userId, category],
      );
      return res.json({ success: true });
    }

    const [[skin]] = await db.query("SELECT * FROM skin_themes WHERE id = ?", [
      skinId,
    ]);
    if (!skin) {
      return res
        .status(400)
        .json({ success: false, message: "Skin introuvable" });
    }

    // Cohérence catégorie (si la colonne est renseignée sur le skin)
    const skinCategory = String(skin.category ?? skin.type ?? "").toLowerCase();
    if (skinCategory && skinCategory !== category) {
      return res
        .status(400)
        .json({ success: false, message: "Catégorie incohérente" });
    }

    const [owned] = await db.query(
      "SELECT 1 FROM skin_purchases WHERE id_user = ? AND id_theme = ?",
      [userId, skinId],
    );
    if (owned.length === 0 && Number(skin.price) > 0) {
      return res
        .status(403)
        .json({ success: false, message: "Skin non possédé" });
    }

    await db.query(
      `INSERT INTO skin_active (id_user, category, id_theme) 
       VALUES (?, ?, ?) 
       ON DUPLICATE KEY UPDATE id_theme = VALUES(id_theme)`,
      [userId, category, skinId],
    );

    res.json({ success: true });
  } catch (err) {
    console.error("[shop/equip]", err.message);
    res.status(500).json({ success: false, message: "Erreur serveur" });
  }
});

export default router;
