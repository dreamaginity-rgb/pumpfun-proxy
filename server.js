const WebSocket = require("ws");
const http = require("http");

const PORT = process.env.PORT || 3001;

// HTTP sunucusu — Render/Railway için gerekli
const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.url === "/health") {
    res.writeHead(200);
    res.end("OK");
  } else {
    res.writeHead(200);
    res.end("Pump.fun Proxy çalışıyor.");
  }
});

// Siteye bağlanan kullanıcılar için WebSocket sunucusu
const wss = new WebSocket.Server({ server });

// Pump.fun'a bağlantı
let pumpSocket = null;
let clients = new Set();
let reconnectTimer = null;

function connectToPump() {
  console.log("[Proxy] Pump.fun'a bağlanılıyor...");

  pumpSocket = new WebSocket("wss://frontend-api.pump.fun", {
    headers: {
      Origin: "https://pump.fun",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
  });

  pumpSocket.on("open", () => {
    console.log("[Proxy] Pump.fun bağlantısı kuruldu.");

    // Yeni token, trade ve migration event'lerini dinle
    const subscriptions = [
      { method: "subscribeNewToken" },
      { method: "subscribeTokenTrade" },
    ];
    subscriptions.forEach((sub) => {
      pumpSocket.send(JSON.stringify(sub));
    });

    // Bağlı tüm clientlara bildir
    broadcast({ type: "status", connected: true });
  });

  pumpSocket.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString());
      broadcast(msg);
    } catch (e) {
      // parse edilemeyen mesajı geç
    }
  });

  pumpSocket.on("close", () => {
    console.log("[Proxy] Pump.fun bağlantısı kapandı. 5sn sonra tekrar denenecek...");
    broadcast({ type: "status", connected: false });
    scheduleReconnect();
  });

  pumpSocket.on("error", (err) => {
    console.error("[Proxy] Pump.fun hatası:", err.message);
    pumpSocket.terminate();
  });
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectToPump();
  }, 5000);
}

function broadcast(data) {
  const msg = JSON.stringify(data);
  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

// Frontend'den bağlanan her kullanıcıyı yönet
wss.on("connection", (ws, req) => {
  clients.add(ws);
  console.log(`[Proxy] Yeni client bağlandı. Toplam: ${clients.size}`);

  // Pump.fun bağlıysa bildir
  if (pumpSocket && pumpSocket.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "status", connected: true }));
  }

  ws.on("close", () => {
    clients.delete(ws);
    console.log(`[Proxy] Client ayrıldı. Toplam: ${clients.size}`);
  });

  ws.on("error", () => {
    clients.delete(ws);
  });
});

server.listen(PORT, () => {
  console.log(`[Proxy] Sunucu ${PORT} portunda çalışıyor.`);
  connectToPump();
});
