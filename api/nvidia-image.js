const endpoint = 'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  const authorization = req.headers.authorization || '';
  if (!/^Bearer [^\s]+$/i.test(authorization)) return res.status(401).end();
  const prompt = req.body?.prompt;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) {
    return res.status(422).end();
  }
  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: authorization, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, width: 1024, height: 1024, steps: 4, seed: 0 }),
      redirect: 'error',
      signal: AbortSignal.timeout(55000),
    });
    if (!upstream.ok) return res.status(upstream.status).end();
    const result = await upstream.json();
    return res.status(200).json(result);
  } catch (error) {
    return res.status(error?.name === 'TimeoutError' ? 504 : 502).end();
  }
}
