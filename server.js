const WebSocket = require("ws");
const http = require("http");

const PORT = process.env.PORT || 3001;

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.writeHead(200);
  res.end(req.url === "/health" ? "OK" : "Proxy calisiyor.");
});

const wss = new WebSocket.Server({ server });
let pumpSocket = null;
let clients = new Set();
let reconnectTimer = null;
let reconnectDelay = 5000;

// pumpportal.fun — resmi ucretsiz API
const WS_URL = "wss://pumpportal.fun/api/data";

function connectToPump() {
  console.log("[Proxy] Baglaniliyor:", WS_URL);

  try {
    pumpSocket = new WebSocket(WS_URL, {
      handshakeTimeout: 10000,
    });
  } catch (e) {
    console.error("[Proxy] Baglanti olusturulamadi:", e.message);
    scheduleReconnect();
    return;
  }

  pumpSocket.on("open", () => {
    console.log("[Proxy] BAGLANDI:", WS_URL);
    reconnectDelay = 5000;

    setTimeout(() => {
      try {
        // Yeni token olaylari - ucretsiz, API key gerektirmez
        pumpSocket.send(JSON.stringify({ method: "subscribeNewToken" }));
        // Migration olaylari - ucretsiz
        pumpSocket.send(JSON.stringify({ method: "subscribeMigration" }));
        console.log("[Proxy] Subscribe gonderildi.");
      } catch (e) {
        console.error("[Proxy] Subscribe hatasi:", e.message);
      }
    }, 500);

    broadcast({ type: "status", connected: true });
  });

  pumpSocket.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString());
      broadcast(msg);
    } catch (e) {}
  });

  pumpSocket.on("close", (code) => {
    console.log("[Proxy] Baglanti kapandi. Kod:", code);
    broadcast({ type: "status", connected: false });
    scheduleReconnect();
  });

  pumpSocket.on("error", (err) => {
    console.error("[Proxy] Hata:", err.message);
    try { pumpSocket.terminate(); } catch (e) {}
  });
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  console.log("[Proxy]", reconnectDelay / 1000 + "sn sonra yeniden deneniyor...");
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    reconnectDelay = Math.min(reconnectDelay * 1.5, 30000);
    connectToPump();
  }, reconnectDelay);
}

function broadcast(data) {
  const msg = JSON.stringify(data);
  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      try { client.send(msg); } catch (e) {}
    }
  });
}

wss.on("connection", (ws) => {
  clients.add(ws);
  console.log("[Proxy] Client baglandi. Toplam:", clients.size);
  if (pumpSocket && pumpSocket.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "status", connected: true }));
  }
  ws.on("close", () => { clients.delete(ws); });
  ws.on("error", () => { clients.delete(ws); });
});

server.listen(PORT, () => {
  console.log("[Proxy] Sunucu", PORT, "portunda calisiyor.");
  connectToPump();
});
