import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: 20 },
    { duration: '30s', target: 20 },
    { duration: '15s', target: 0 }
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<250'],
  }
};

const BASE = 'http://localhost:3000';

export function setup() {
  const res = http.post(`${BASE}/api/auth/login`, JSON.stringify({
    email: 'admin@inventra.local',
    password: 'admin123',
  }), { headers: { 'Content-Type': 'application/json' } });
  return { token: res.json('token') };
}

export default function (data) {
  const headers = { Authorization: `Bearer ${data.token}` };
  const r1 = http.get(`${BASE}/api/items`, { headers });
  const r2 = http.get(`${BASE}/api/movements`, { headers });

  check(r1, { 'items 200': (r) => r.status === 200 });
  check(r2, { 'movements 200': (r) => r.status === 200 });
  sleep(1);
}
