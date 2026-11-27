// ============================================================
//  scripts/restore-avatars.js
//  Restaure la table `avatar` à partir des images du dossier d'assets du front.
//
//  POURQUOI : le front affiche les avatars (inscription, profil) depuis les blobs de la
//  table `avatar`, et `users.Avatar` y fait référence par clé étrangère. Table vide =
//  plus d'inscription possible et plus d'avatar affiché.
//
//  PRINCIPE : le front retrouve les images par leur ID (`Avatar/${ID_Avatar}.png`).
//  Le nom du fichier `7.png` donne donc directement ID_Avatar = 7. Les fichiers de skins
//  (`7cosmique.png`) ne sont PAS des lignes de la table `avatar` (ils restent des assets).
//
//  Par défaut, les avatars DÉJÀ présents en base ne sont PAS remplacés (ex. tes avatars SVG
//  d'origine) : le script n'ajoute que ceux qui manquent. Il répare aussi les lignes dont
//  `mime_type` ou `Name` sont vides (sans cela l'image ne s'affiche pas dans le front,
//  qui construit `data:<mime_type>;base64,…`).
//
//  USAGE (depuis battleship-api/) :
//    node scripts/restore-avatars.js [dossierAssets] [options]
//
//    dossierAssets  défaut : ../battleship-ui/src/assets/Bataille_Navale_Assets-main
//
//    (aucune option)      écrit directement dans la base décrite par le .env
//    --dry-run            affiche ce qui serait fait, sans se connecter ni écrire
//    --sql=fichier.sql    génère un fichier SQL à importer dans phpMyAdmin (aucune connexion)
//    --check              diagnostic en LECTURE SEULE de la base (avatars, users, skins)
//    --overwrite          remplace aussi les avatars déjà en base par les fichiers des assets
//    --fix-null-users     remet Avatar = 1 aux utilisateurs dont l'avatar est NULL
//                         (la clé étrangère est ON DELETE SET NULL)
//
//  Le format de chaque image est détecté d'après son CONTENU (PNG, JPEG, WebP, GIF, SVG) : un
//  fichier `1.png` qui contient en fait un JPEG est importé avec le bon `mime_type`.
//
//  Le script est IDEMPOTENT : on peut le relancer sans risque.
// ============================================================

import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config();

const DEFAULT_AVATAR_MAX_ID = 18; // user.js : les IDs <= 18 sont les avatars par défaut
const MAX_BYTES = 2 * 1024 * 1024;
const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

// Reconnaît le vrai format d'une image d'après ses premiers octets. Un fichier "1.png" peut très
// bien contenir un JPEG ou un WebP : le navigateur a besoin du BON mime_type pour l'afficher.
function detectFormat(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE))
    return { name: "PNG", mime: "image/png" };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return { name: "JPEG", mime: "image/jpeg" };
  const head = buf.toString("latin1", 0, 12);
  if (head.startsWith("GIF87a") || head.startsWith("GIF89a"))
    return { name: "GIF", mime: "image/gif" };
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP")
    return { name: "WebP", mime: "image/webp" };
  if (/<svg[\s>]/.test(buf.toString("utf8", 0, 2000)))
    return { name: "SVG", mime: "image/svg+xml" };
  return null;
}

// Explique pourquoi un fichier n'est pas une image exploitable.
function describeUnknown(buf) {
  const text = buf.toString("utf8", 0, 120);
  if (text.startsWith("version https://git-lfs")) {
    return "pointeur Git LFS : le vrai fichier n'a pas été téléchargé (fais `git lfs pull` ou re-télécharge les assets)";
  }
  if (/^\s*(<!doctype html|<html)/i.test(text))
    return "page HTML (téléchargement raté ?)";
  const hex = [...buf.subarray(0, 8)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
  return `format non reconnu (premiers octets : ${hex} ; taille : ${buf.length} octets)`;
}

// ---------- arguments ----------
// Normalisation : un copier-coller depuis un chat ou une page web glisse souvent des espaces
// insécables / caractères invisibles après l'option, ou remplace "--" par un tiret long (— ou –).
// Sans cela, "--overwrite" suivi d'un espace insécable n'était PAS reconnu (et ignoré en silence).
const cleanArg = (a) =>
  a
    .replace(/[\u00a0\u200b-\u200d\u2060\u202f\ufeff]/g, "")
    .trim()
    .replace(/^[\u2010-\u2015\u2212]{1,2}(?=[A-Za-z])/, "--");
const args = process.argv
  .slice(2)
  .map(cleanArg)
  .filter((a) => a.length > 0);

const KNOWN_FLAGS = ["--dry-run", "--check", "--overwrite", "--fix-null-users"];
for (const a of args) {
  if (
    a.startsWith("--") &&
    !KNOWN_FLAGS.includes(a) &&
    !a.startsWith("--sql=")
  ) {
    console.error(`❌ Option inconnue : ${a}`);
    console.error(
      `   Options valides : ${KNOWN_FLAGS.join("  ")}  --sql=fichier.sql`,
    );
    process.exit(1);
  }
}

const flag = (n) => args.includes(`--${n}`);
const option = (n) =>
  args
    .find((a) => a.startsWith(`--${n}=`))
    ?.split("=")
    .slice(1)
    .join("=");
const root =
  args.find((a) => !a.startsWith("--")) ||
  "../battleship-ui/src/assets/Bataille_Navale_Assets-main";
const avatarDir = path.join(root, "Avatar");
const backgroundDir = path.join(root, "Background");

const log = (...m) => console.log(...m);
const warn = (...m) => console.warn("⚠️ ", ...m);

// ---------- lecture des assets ----------
function listFiles(dir) {
  if (!fs.existsSync(dir)) return null;
  return fs
    .readdirSync(dir)
    .filter((f) => fs.statSync(path.join(dir, f)).isFile());
}

function scanAvatars() {
  const files = listFiles(avatarDir);
  if (!files) {
    console.error(`❌ Dossier introuvable : ${path.resolve(avatarDir)}`);
    console.error(
      "   Passe le chemin du dossier d'assets en premier argument.",
    );
    process.exit(1);
  }

  const base = new Map(); // id -> { id, file, buffer, mime }
  const variants = []; // fichiers de skins (ex. 3enfer.png), informatif
  const ignored = [];

  for (const file of files.sort()) {
    const ext = path.extname(file).toLowerCase();
    const stem = path.basename(file, path.extname(file));

    if (/^\d+$/.test(stem) && MIME[ext]) {
      const id = Number(stem);
      const buffer = fs.readFileSync(path.join(avatarDir, file));
      if (buffer.length === 0) {
        warn(`${file} : fichier vide, ignoré`);
        continue;
      }
      if (buffer.length > MAX_BYTES) {
        warn(`${file} : ${buffer.length} octets (> 2 Mo), ignoré`);
        continue;
      }
      const format = detectFormat(buffer);
      if (!format) {
        warn(`${file} : ${describeUnknown(buffer)} → ignoré`);
        continue;
      }
      if (format.mime !== MIME[ext]) {
        log(
          `ℹ️  ${file} : contient en réalité du ${format.name} (extension ${ext}) → importé avec le type ${format.mime}`,
        );
      }
      if (base.has(id)) {
        warn(`${file} : ID ${id} déjà fourni par ${base.get(id).file}, ignoré`);
        continue;
      }
      base.set(id, { id, file, buffer, mime: format.mime });
    } else if (/^\d+[A-Za-z_-]+$/.test(stem)) {
      variants.push(file);
    } else {
      ignored.push(file);
    }
  }
  return { base, variants, ignored };
}

function missingDefaults(base) {
  const missing = [];
  for (let i = 1; i <= DEFAULT_AVATAR_MAX_ID; i++)
    if (!base.has(i)) missing.push(i);
  return missing;
}

const avatarName = (a) => `Avatar ${a.id}`;

// Répare les lignes dont mime_type / Name sont vides, d'après le CONTENU de l'image.
const METADATA_REPAIR = [
  "UPDATE avatar SET mime_type = 'image/svg+xml' WHERE (mime_type IS NULL OR mime_type = '') AND LOCATE('<svg', Avatar) > 0",
  "UPDATE avatar SET mime_type = 'image/png' WHERE (mime_type IS NULL OR mime_type = '') AND HEX(LEFT(Avatar, 4)) = '89504E47'",
  "UPDATE avatar SET Name = CONCAT('Avatar ', ID_Avatar) WHERE Name IS NULL OR Name = ''",
];

// ---------- modes ----------
function report(scan) {
  const ids = [...scan.base.keys()].sort((a, b) => a - b);
  log(`📁 Dossier : ${path.resolve(avatarDir)}`);
  log(`🖼  Avatars de base trouvés : ${ids.length} → IDs [${ids.join(", ")}]`);
  const missing = missingDefaults(scan.base);
  if (missing.length) {
    log(
      `ℹ️  IDs ${missing[0]}–${DEFAULT_AVATAR_MAX_ID} sans fichier dans les assets : sans importance s'il n'y a plus d'utilisateurs`,
    );
    log(
      "   qui les utilisaient (--check te dit si des utilisateurs référencent un avatar absent).",
    );
  }
  const extra = ids.filter((i) => i > DEFAULT_AVATAR_MAX_ID);
  if (extra.length)
    warn(
      `IDs > ${DEFAULT_AVATAR_MAX_ID} trouvés dans les assets : [${extra.join(", ")}] (importés quand même)`,
    );
  log(
    `🎨 Fichiers de skins (non importés en base, restent des assets) : ${scan.variants.length}`,
  );
  if (scan.ignored.length)
    log(`   Ignorés (nom non reconnu) : ${scan.ignored.join(", ")}`);
}

function writeSqlFile(scan, outFile) {
  const out = [
    "-- Restauration de la table `avatar` (généré par scripts/restore-avatars.js)",
    "-- À importer dans phpMyAdmin (onglet Importer) sur la base BatailleNavale.",
    "-- Idempotent : ré-importable sans risque.",
    flag("overwrite")
      ? "-- Mode --overwrite : les avatars déjà présents sont REMPLACÉS."
      : "-- Les avatars déjà présents sont conservés (INSERT IGNORE).",
    "SET NAMES utf8mb4;",
    "",
  ];
  for (const a of [...scan.base.values()].sort((x, y) => x.id - y.id)) {
    const values = `(${a.id}, 0x${a.buffer.toString("hex")}, '${avatarName(a)}', '${a.mime}')`;
    out.push(
      flag("overwrite")
        ? `INSERT INTO \`avatar\` (\`ID_Avatar\`, \`Avatar\`, \`Name\`, \`mime_type\`) VALUES ${values} ` +
            `ON DUPLICATE KEY UPDATE \`Avatar\` = VALUES(\`Avatar\`), \`Name\` = VALUES(\`Name\`), \`mime_type\` = VALUES(\`mime_type\`);`
        : `INSERT IGNORE INTO \`avatar\` (\`ID_Avatar\`, \`Avatar\`, \`Name\`, \`mime_type\`) VALUES ${values};`,
    );
  }
  out.push(
    "",
    "-- Réparation des mime_type / Name vides",
    ...METADATA_REPAIR.map((q) => q + ";"),
  );
  if (flag("fix-null-users")) {
    out.push("", "UPDATE `users` SET `Avatar` = 1 WHERE `Avatar` IS NULL;");
  }
  fs.writeFileSync(outFile, out.join("\n") + "\n");
  const kb = Math.round(fs.statSync(outFile).size / 1024);
  log(
    `📝 ${scan.base.size} avatar(s) écrits dans ${path.resolve(outFile)} (${kb} Ko)`,
  );
  if (kb > 2000)
    warn(
      "Fichier > 2 Mo : phpMyAdmin limite souvent l'import à 2 Mo (upload_max_filesize). Utilise le mode direct (sans --sql).",
    );
}

async function connect() {
  const sslEnabled = ["true", "1"].includes(
    String(process.env.DB_SSL).toLowerCase(),
  );
  return mysql.createConnection({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: sslEnabled
      ? {
          rejectUnauthorized:
            process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
          ...(process.env.DB_SSL_CA
            ? { ca: process.env.DB_SSL_CA.replace(/\\n/g, "\n") }
            : {}),
        }
      : undefined,
  });
}

async function restore(scan) {
  const conn = await connect();
  try {
    // On regarde d'abord ce qui existe : affectedRows n'est pas fiable pour distinguer
    // insertion / mise à jour (le client MySQL renvoie 1 dans les deux cas).
    const [existing] = await conn.query("SELECT ID_Avatar FROM avatar");
    const present = new Set(existing.map((r) => r.ID_Avatar));

    let inserted = 0;
    let updated = 0;
    let kept = 0;
    for (const a of [...scan.base.values()].sort((x, y) => x.id - y.id)) {
      const exists = present.has(a.id);
      if (exists && !flag("overwrite")) {
        kept++;
        continue;
      } // avatar déjà en base : conservé
      await conn.execute(
        `INSERT INTO avatar (ID_Avatar, Avatar, Name, mime_type) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE Avatar = VALUES(Avatar), Name = VALUES(Name), mime_type = VALUES(mime_type)`,
        [a.id, a.buffer, avatarName(a), a.mime],
      );
      if (exists) updated++;
      else inserted++;
    }
    log(
      `✅ Avatars : ${inserted} ajoutés, ${updated} remplacés, ${kept} déjà en base (conservés).`,
    );

    let repaired = 0;
    for (const q of METADATA_REPAIR)
      repaired += (await conn.query(q))[0].changedRows;
    if (repaired)
      log(
        `✅ Métadonnées réparées (mime_type / Name vides) : ${repaired} champ(s).`,
      );

    if (flag("fix-null-users")) {
      const [r] = await conn.execute(
        "UPDATE users SET Avatar = 1 WHERE Avatar IS NULL",
      );
      log(
        `✅ Utilisateurs sans avatar remis sur l'avatar 1 : ${r.affectedRows}`,
      );
    }
  } finally {
    await conn.end();
  }
}

async function check(scan) {
  const conn = await connect();
  try {
    log("\n🔎 DIAGNOSTIC DE LA BASE (lecture seule)\n");

    const [rows] = await conn.query(
      "SELECT ID_Avatar, LENGTH(Avatar) AS bytes FROM avatar ORDER BY ID_Avatar",
    );
    const inDb = new Set(rows.map((r) => r.ID_Avatar));
    log(
      `Table avatar : ${rows.length} ligne(s) → IDs [${[...inDb].join(", ")}]`,
    );
    const [[meta]] = await conn.query(
      "SELECT SUM(mime_type IS NULL OR mime_type = '') AS sans_mime, SUM(Name IS NULL OR Name = '') AS sans_nom FROM avatar",
    );
    if (Number(meta.sans_mime) > 0)
      warn(
        `${meta.sans_mime} avatar(s) sans mime_type : l'image ne s'affichera PAS dans le front → lance le script (il répare).`,
      );
    const empty = rows.filter((r) => !r.bytes);
    if (empty.length)
      warn(
        `Avatars avec image VIDE : [${empty.map((r) => r.ID_Avatar).join(", ")}]`,
      );
    const toRestore = [...scan.base.keys()].filter((i) => !inDb.has(i));
    log(
      toRestore.length
        ? `→ À restaurer depuis les assets : [${toRestore.join(", ")}]`
        : "→ Tous les avatars des assets sont déjà en base.",
    );

    const [[u]] = await conn.query(
      "SELECT COUNT(*) AS total, SUM(Avatar IS NULL) AS sans_avatar FROM users",
    );
    log(`\nUtilisateurs : ${u.total} (dont ${u.sans_avatar ?? 0} sans avatar)`);
    const [perAvatar] = await conn.query(
      "SELECT Avatar, COUNT(*) AS n FROM users GROUP BY Avatar ORDER BY Avatar",
    );
    if (perAvatar.length)
      log(
        "Répartition users.Avatar : " +
          perAvatar.map((r) => `${r.Avatar ?? "NULL"}×${r.n}`).join("  "),
      );
    if (Number(u.sans_avatar) > 0)
      log(
        "→ Relance avec --fix-null-users pour leur remettre l'avatar par défaut (1).",
      );

    // Skins : on compare ce que la base déclare avec les fichiers réellement présents
    const [skins] = await conn.query(
      "SELECT id, category, name, image_prefix FROM skin_themes ORDER BY id",
    );
    log(`\nSkins en base : ${skins.length}`);
    const avatarFiles = new Set(listFiles(avatarDir) || []);
    const bgFiles = new Set(listFiles(backgroundDir) || []);
    for (const s of skins) {
      const prefix = (s.image_prefix || "").toLowerCase();
      if (s.category === "avatar") {
        const ok = [...new Set([...inDb, ...scan.base.keys()])].filter((id) =>
          avatarFiles.has(`${id}${prefix}.png`),
        ).length;
        log(
          `  #${s.id} avatar « ${s.name} » (préfixe « ${prefix} ») : ${ok} image(s) trouvée(s) dans les assets`,
        );
        if (ok === 0)
          warn(`    aucune image ${"<id>" + prefix}.png dans ${avatarDir}`);
      } else if (s.category === "fond") {
        const f = `Accueil${prefix}.png`;
        log(
          `  #${s.id} fond « ${s.name} » : ${bgFiles.has(f) ? "OK" : "MANQUANT"} (${f})`,
        );
      } else {
        log(`  #${s.id} ${s.category} « ${s.name} »`);
      }
    }

    // Fonds présents dans les assets mais sans skin en base
    const known = new Set(
      skins
        .filter((s) => s.category === "fond")
        .map((s) => `Accueil${(s.image_prefix || "").toLowerCase()}.png`),
    );
    const orphanBg = [...bgFiles].filter(
      (f) => /^Accueil.+\.png$/.test(f) && !known.has(f),
    );
    if (orphanBg.length) {
      log(
        `\n🖼  Fonds présents dans les assets mais SANS skin en base (boutique) : ${orphanBg.join(", ")}`,
      );
      log(
        "   → Si ces fonds étaient vendus en boutique, il faut recréer leur ligne dans skin_themes (category 'fond').",
      );
    }
    const knownAv = new Set(
      skins
        .filter((s) => s.category === "avatar")
        .map((s) => (s.image_prefix || "").toLowerCase()),
    );
    const orphanAv = new Set(
      scan.variants
        .map((f) =>
          f
            .replace(/^\d+/, "")
            .replace(/\.\w+$/, "")
            .toLowerCase(),
        )
        .filter((p) => !knownAv.has(p)),
    );
    if (orphanAv.size)
      log(
        `\n🎨 Préfixes d'avatars dans les assets sans skin en base : ${[...orphanAv].join(", ")}`,
      );
  } finally {
    await conn.end();
  }
}

// ---------- main ----------
const scan = scanAvatars();
report(scan);

if (scan.base.size === 0) {
  console.error(
    "❌ Aucune image de la forme <ID>.png trouvée : rien à restaurer.",
  );
  process.exit(1);
}

try {
  if (flag("check")) {
    await check(scan);
  } else if (option("sql")) {
    writeSqlFile(scan, option("sql"));
  } else if (flag("dry-run")) {
    log(
      `\n(dry-run) ${scan.base.size} avatar(s) seraient insérés/mis à jour dans la table avatar. Aucune écriture.`,
    );
  } else {
    await restore(scan);
  }
} catch (err) {
  console.error(`❌ ${err.code || ""} ${err.message}`);
  if (
    err.code === "ER_NO_REFERENCED_ROW_2" ||
    err.code === "ER_ROW_IS_REFERENCED_2"
  )
    console.error(
      "   Contrainte de clé étrangère : vérifie l'ordre / la base ciblée.",
    );
  if (err.code === "ECONNREFUSED" || err.code === "ER_ACCESS_DENIED_ERROR")
    console.error(
      "   Vérifie DB_HOST / DB_USER / DB_PASSWORD / DB_NAME dans le .env (ou utilise --sql=fichier.sql).",
    );
  process.exit(1);
}
