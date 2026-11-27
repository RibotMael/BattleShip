import { io } from "socket.io-client";

const SOCKET_URL = import.meta.env.VITE_API_URL;
if (!SOCKET_URL) {
  console.error("❌ VITE_API_URL non défini — la connexion socket va échouer.");
}

const socket = io(SOCKET_URL, {
  transports: ["websocket", "polling"],
  reconnectionAttempts: 10,
  reconnectionDelay: 2000,
  reconnectionDelayMax: 10000,
  timeout: 10000,
  autoConnect: true,
  withCredentials: true,
  // Le JWT est relu à CHAQUE (re)connexion : le serveur identifie le joueur grâce à lui
  // (il ne fait plus confiance au userId envoyé dans les événements).
  auth: (cb) => cb({ token: localStorage.getItem("token") }),
});

// gameId actif : permet de rejoindre à nouveau la room de la partie après une reconnexion
let _activeGameId = null;

export function setActiveGame(gameId) {
  _activeGameId = gameId ? String(gameId) : null;
}

export function clearActiveGame() {
  _activeGameId = null;
}

// Envoie le JWT courant au serveur. Nécessaire après un login/logout sur une connexion
// déjà ouverte (le handshake n'a lu le token qu'à la connexion).
export function authenticateSocket() {
  const token = localStorage.getItem("token");
  if (token) socket.emit("authenticate", { token });
}

// NB : "connect" est émis à la connexion INITIALE et à CHAQUE reconnexion.
// (Les événements "reconnect" / "reconnect_failed" ne sont pas émis par le socket mais par
// son Manager : l'ancien socket.on("reconnect") ne se déclenchait donc jamais, et la room de
// la partie n'était jamais restaurée après une coupure réseau.)
socket.on("connect", () => {
  console.info("🔌 Socket connecté :", socket.id);
  // Les rooms serveur sont perdues à la déconnexion : on rejoint celle de la partie en cours.
  // (App.vue se charge de register-user / join-user-room sur ce même événement.)
  if (_activeGameId) {
    socket.emit("join-game", { gameId: _activeGameId });
  }
});

socket.on("disconnect", (reason) => {
  console.warn("🔌 Socket déconnecté :", reason);
  if (reason === "io server disconnect") {
    socket.connect();
  }
});

socket.io.on("reconnect_failed", () => {
  console.error("❌ Socket : échec de reconnexion définitif");
  window.dispatchEvent(new CustomEvent("socket-unreachable"));
});

export function registerOnline(userId) {
  if (!userId) return;
  // Identifie d'abord la connexion (compte qui vient de se connecter), puis la déclare en ligne.
  // Les deux émissions sont traitées dans l'ordre par le serveur.
  authenticateSocket();
  socket.emit("register-user", { userId: Number(userId) });
}

export function rejoinGame(gameId, userId) {
  if (gameId) {
    socket.emit("join-game", { gameId: String(gameId) });
    // Mémoriser la partie active pour la reconnexion automatique
    setActiveGame(gameId);
  }
  if (userId) socket.emit("join-user-room", { userId: Number(userId) });
}

export function isConnected() {
  return socket.connected;
}

export default socket;
