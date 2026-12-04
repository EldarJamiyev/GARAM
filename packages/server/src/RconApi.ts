import crypto from 'node:crypto';
import http from 'node:http';
import type { RoomRegistry } from './RoomRegistry.js';

export function verifyRconPassword(provided: string | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const hashA = crypto.createHash('sha256').update(provided).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function readJsonBody(req: http.IncomingMessage, maxBytes = 16 * 1024): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    let total = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          resolve(parsed as Record<string, unknown>);
          return;
        }
      } catch {
        // invalid json
      }
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

export async function handleTournamentHttpApi(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  roomRegistry: RoomRegistry,
  corsOrigin: string,
  expectedPassword = process.env.GARAM_RCON_PASSWORD || 'garam-dev-rcon'
): Promise<boolean> {
  const reqUrl = req.url || '/';
  const [reqPath, rawQuery = ''] = reqUrl.split('?');

  if (reqPath === '/api/gsi' && req.method === 'GET') {
    const params = new URLSearchParams(rawQuery);
    const roomId = params.get('room') || 'GRM-CITADEL';
    const room = roomRegistry.getExisting(roomId) ?? roomRegistry.getExisting('GRM-CITADEL');
    if (!room) {
      res.writeHead(404, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': corsOrigin });
      res.end(JSON.stringify({ error: 'Room not found' }));
      return true;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': corsOrigin,
    });
    res.end(JSON.stringify(room.getGsiPayload()));
    return true;
  }

  if (reqPath === '/api/rcon' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (!body) {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': corsOrigin });
      res.end(JSON.stringify({ ok: false, error: 'Malformed JSON body' }));
      return true;
    }

    const authHeader = typeof req.headers.authorization === 'string'
      ? req.headers.authorization.replace(/^Bearer\s+/i, '').trim()
      : undefined;
    const suppliedPassword =
      authHeader || (typeof body.password === 'string' ? body.password : undefined);

    if (!verifyRconPassword(suppliedPassword, expectedPassword)) {
      res.writeHead(401, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': corsOrigin });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized RCON credentials' }));
      return true;
    }

    const command = typeof body.command === 'string' ? body.command.trim() : '';
    const roomId = typeof body.roomId === 'string' ? body.roomId : 'GRM-CITADEL';
    const room = roomRegistry.getExisting(roomId) ?? roomRegistry.getExisting('GRM-CITADEL');
    if (!room || !command) {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': corsOrigin });
      res.end(JSON.stringify({ ok: false, error: 'Missing valid roomId or command' }));
      return true;
    }

    const result = room.executeRconCommand(command);
    res.writeHead(result.ok ? 200 : 400, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': corsOrigin,
    });
    res.end(JSON.stringify(result));
    return true;
  }

  return false;
}
