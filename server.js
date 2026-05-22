const WebSocket = require("ws");
const http = require("http");

const PORT = process.env.PORT || 3001;

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.url === "/health") {
    res.writeHead(200);
    res.end("OK");
  } else {
    res.writeHead(200);
    res.end("Pump.fun Proxy calisiyor.");
  }
});

const wss = new WebSocket.Server({ server });

let pumpSocket = null;
let clients = new Set();
let reconnectTimer = null;
let reconnectDelay = 5000;

// Denenecek endpoint listesi — biri çalışmazsa diğerine geçer
const ENDPOINTS = [
  {
    url: "wss://client-api-2.pump.fun/",
    headers: {
      "Origin": "https://pump.fun",
      "Host": "client-api-2.pump.fun",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    }
  },
  {
    url: "wss://frontend-api-v3.pump.fun/",
    headers: {
      "Origin": "https://pump.fun",
      "Host": "frontend-api-v3.pump.fun",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    }
  },
  {
    url: "wss://frontend-api-v2.pump.fun/",
    headers: {
      "Origin": "https://pump.fun",
      "Host": "frontend-api-v2.pump.fun",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    }
  }
];

let endpointIndex = 0;

function connectToPump() {
  const endpoint = ENDPOINTS[endpointIndex % ENDPOINTS.length];
  console.log(`[Proxy] Deneniyor: ${endpoint.url}`);

  try {
    pumpSocket = new WebSocket(endpoint.url, {
      headers: endpoint.headers,
      handshakeTimeout: 10000,
    });
  } catch(e) {
    console.error("[Proxy] Baglanti olusturulamadi:", e.message);
    scheduleReconnect();
    return;
  }

  pumpSocket.on("open", () => {
    console.log(`[Proxy] BAGLANDI: ${endpoint.url}`);
    reconnectDelay = 5000; // sıfırla

    // Subscribe mesajları gönder
    setTimeout(() => {
      try {
        pumpSocket.send(JSON.stringify({ method: "subscribeNewToken" }));
        pumpSocket.send(JSON.stringify({ method: "subscribeTokenTrade" }));
        console.log("[Proxy] Subscribe gonderildi.");
      } catch(e) {
        console.error("[Proxy] Subscribe hatasi:", e.message);
      }
    }, 1000);

    broadcast({ type: "status", connected: true, endpoint: endpoint.url });
  });

  pumpSocket.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString());
      broadcast(msg);
    } catch (e) {}
  });

  pumpSocket.on("close", (code, reason) => {
    console.log(`[Proxy] Baglanti kapandi. Kod: ${code}, Sebep: ${reason}`);
    broadcast({ type: "status", connected: false });
    endpointIndex++; // bir sonraki endpoint'i dene
    scheduleReconnect();
  });

  pumpSocket.on("error", (err) => {
    console.error(`[Proxy] Hata (${endpoint.url}):`, err.message);
    try { pumpSocket.terminate(); } catch(e) {}
  });
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  console.log(`[Proxy] ${reconnectDelay/1000}sn sonra yeniden denenecek...`);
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
      try { client.send(msg); } catch(e) {}
    }
  });
}

wss.on("connection", (ws) => {
  clients.add(ws);
  console.log(`[Proxy] Client baglandi. Toplam: ${clients.size}`);

  if (pumpSocket && pumpSocket.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "status", connected: true }));
  }

  ws.on("close", () => {
    clients.delete(ws);
    console.log(`[Proxy] Client ayrildi. Toplam: ${clients.size}`);
  });

  ws.on("error", () => clients.delete(ws));
});

server.listen(PORT, () => {
  console.log(`[Proxy] Sunucu ${PORT} portunda calisiyor.`);
  connectToPump();
});
