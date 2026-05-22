exports.handler = async function(event) {
  const ca = event.queryStringParameters?.ca;
  
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json',
  };

  if (!ca || ca.length < 10) {
    return { statusCode: 400, headers: cors, body: JSON.stringify({ error: 'ca required' }) };
  }

  // 1. DexScreener (en güvenilir kaynak)
  try {
    const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${ca}`);
    if (r.ok) {
      const d = await r.json();
      const pair = d.pairs?.find(p => p.chainId === 'solana') || d.pairs?.[0];
      if (pair) {
        return {
          statusCode: 200,
          headers: cors,
          body: JSON.stringify({
            mcap:  pair.fdv ?? pair.marketCap ?? null,
            price: parseFloat(pair.priceUsd) || null,
            vol:   pair.volume?.h24 ?? null,
            ch24:  pair.priceChange?.h24 ?? null,
            src:   'dexscreener',
          }),
        };
      }
    }
  } catch(e) {}

  // 2. Pump.fun yedek
  try {
    const r = await fetch(`https://frontend-api.pump.fun/coins/${ca}`);
    if (r.ok) {
      const d = await r.json();
      return {
        statusCode: 200,
        headers: cors,
        body: JSON.stringify({
          mcap:  d.usd_market_cap ?? null,
          price: d.sol_price ?? null,
          vol:   d.volume_24h ?? null,
          ch24:  null,
          src:   'pumpfun',
        }),
      };
    }
  } catch(e) {}

  return { statusCode: 404, headers: cors, body: JSON.stringify({ error: 'not found' }) };
};
