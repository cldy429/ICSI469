import {NaadamRoom} from './room.js';
import {json} from './responses.js';
import {wrestlerResponse} from './wrestlers.js';
import {WrestlingArena} from './wrestling-arena.js';
import {RacingArena} from './racing-arena.js';
import {horseResponse} from './horses.js';
import {RACE_AGES} from './racing-demo.js';
import {replayResponse} from './race-replays.js';
import {ArcheryArena} from './archery-arena.js';
import {archerResponse} from './archers.js';
import {SensorRoom} from './sensor-room.js';

export {NaadamRoom, WrestlingArena, RacingArena, ArcheryArena, SensorRoom};

export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    try {
      if (pathname === '/api/health') return json({ok: true, service: 'naadam-api', demo: true});
      if (pathname === '/api/sensors/rooms') {
        if (request.method !== 'POST') return json({error: 'Use POST'}, 405);
        for (let attempt = 0; attempt < 3; attempt++) {
          const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
          const code = [...crypto.getRandomValues(new Uint8Array(6))].map(n => alphabet[n % alphabet.length]).join('');
          const target = new URL(request.url); target.searchParams.set('code', code);
          const response = await env.SENSORS.getByName(code).fetch(new Request(target, {method: 'POST'}));
          if (response.status !== 409) return response;
        }
        return json({error: 'Could not create a room'}, 503);
      }
      if (pathname.startsWith('/api/sensors/')) {
        const code = pathname.split('/')[3];
        if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code ?? '')) return json({error: 'Invalid room code'}, 400);
        return await env.SENSORS.getByName(code).fetch(request);
      }
      if (pathname === '/api/archers' || pathname.startsWith('/api/archers/')) return await archerResponse(request, env.DB);
      if (/^\/api\/archery\/(events|state|reset)$/.test(pathname)) {
        const method = pathname.endsWith('/reset') ? 'POST' : 'GET';
        if (request.method !== method) return json({error: 'method not allowed'}, 405, {Allow: method});
        const params = new URL(request.url).searchParams, gender = params.get('gender') ?? 'male', speed = params.get('speed') ?? '5';
        if (!['male', 'female'].includes(gender) || !['1', '5', '10'].includes(speed)) return json({error: 'Invalid archery division or speed'}, 400);
        return await env.ARCHERY.getByName(`${gender}-${speed}x`).fetch(request);
      }
      if (pathname === '/api/horses' || pathname.startsWith('/api/horses/')) return await horseResponse(request, env.DB);
      if (pathname === '/api/racing/replays' || pathname.startsWith('/api/racing/replays/')) {
        return await replayResponse(request, env.RACE_REPLAYS);
      }
      if (/^\/api\/racing\/(events|state)$/.test(pathname)) {
        if (request.method !== 'GET') return json({error: 'method not allowed'}, 405, {Allow: 'GET'});
        const age = new URL(request.url).searchParams.get('age') ?? 'Азарга';
        if (!RACE_AGES.includes(age)) return json({error: 'Invalid race age'}, 400);
        return await env.RACING.getByName('race-' + age).fetch(request);
      }
      if (/^\/api\/wrestling\/(events|state|results|reset)$/.test(pathname)) {
        const method = pathname.endsWith('/reset') ? 'POST' : 'GET';
        if (request.method !== method) return json({error: 'method not allowed'}, 405, {Allow: method});
        const params = new URL(request.url).searchParams;
        const speed = params.get('speed') ?? '1';
        if (!['1', '5', '10'].includes(speed)) return json({error: 'Speed must be 1, 5 or 10'}, 400);
        return await env.WRESTLING.getByName('demo-' + speed + 'x').fetch(request);
      }
      if (pathname === '/api/wrestlers' || pathname.startsWith('/api/wrestlers/')) {
        return await wrestlerResponse(request, env.DB);
      }
      if (pathname === '/api/events' || pathname === '/api/comments' || pathname === '/api/subscribe'
        || /^\/api\/comments\/[a-z0-9]+\/like$/.test(pathname)) {
        return await env.NAADAM.getByName('festival').fetch(request);
      }
      return json({error: 'not found'}, 404);
    } catch (error) {
      if (error instanceof Response) return error;
      console.error('Naadam API request failed', error);
      return json({error: 'server'}, 500);
    }
  },
};
