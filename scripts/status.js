/**
 * 운영 상태 한눈에 보기. (2026-11-20 신설)
 *
 *   node scripts/status.js            전체
 *   node scripts/status.js failures   주문 실패 기록만 (모바일 손님이 어디서 막히는지)
 *
 * 세션이 바뀔 때마다 같은 조회를 즉석에서 다시 짜는 것이 낭비라 고정해 둔다.
 * 읽기만 한다 — 아무것도 바꾸지 않는다.
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const env = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
const g = (k) => {
  const m = env.match(new RegExp('^' + k + '=(.*)$', 'm'));
  return m ? m[1].trim() : '';
};
const B = g('NEXT_PUBLIC_SUPABASE_URL');
const K = g('SUPABASE_SERVICE_ROLE_KEY');
const H = { apikey: K, Authorization: 'Bearer ' + K };
const HJ = { ...H, 'Content-Type': 'application/json' };

const t = (d) => new Date(d).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const won = (n) => Number(n || 0).toLocaleString('ko-KR');
const ago = (d) => Math.round((Date.now() - new Date(d).getTime()) / 60000);

async function q(p) {
  const r = await fetch(B + '/rest/v1/' + p, { headers: H });
  return r.ok ? r.json() : [];
}
async function count(p) {
  const r = await fetch(B + '/rest/v1/' + p, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } });
  const cr = r.headers.get('content-range') || '/?';
  return cr.split('/')[1];
}

/** 브라우저 문자열을 사람이 읽는 이름으로 */
function browserOf(ua) {
  if (/NAVER/.test(ua || '')) return '네이버앱';
  if (/KAKAO/i.test(ua || '')) return '카카오앱';
  if (/SamsungBrowser/.test(ua || '')) return '삼성브라우저';
  if (/iPhone|iPad/.test(ua || '')) return '아이폰';
  if (/Mobile/.test(ua || '')) return '모바일크롬';
  return 'PC';
}

async function loadFailures(maxDays = 40) {
  const days = await (
    await fetch(B + '/storage/v1/object/list/daemon-diagnostics', {
      method: 'POST',
      headers: HJ,
      body: JSON.stringify({ prefix: 'checkout-failures/', limit: maxDays }),
    })
  ).json();

  const out = [];
  for (const d of Array.isArray(days) ? days : []) {
    const files = await (
      await fetch(B + '/storage/v1/object/list/daemon-diagnostics', {
        method: 'POST',
        headers: HJ,
        body: JSON.stringify({ prefix: 'checkout-failures/' + d.name + '/', limit: 300 }),
      })
    ).json();
    for (const f of Array.isArray(files) ? files : []) {
      const r = await fetch(
        B + '/storage/v1/object/daemon-diagnostics/checkout-failures/' + d.name + '/' + f.name,
        { headers: H }
      );
      if (!r.ok) continue;
      try { out.push(await r.json()); } catch { /* 깨진 파일은 건너뛴다 */ }
    }
  }
  return out.sort((a, b) => new Date(b.at) - new Date(a.at));
}

async function showFailures() {
  const recs = await loadFailures();
  console.log('■ 주문 실패 기록 ' + recs.length + '건');
  if (!recs.length) return;

  const by = {}, ua = {}, miss = {};
  for (const r of recs) {
    const k = r.stage + ' / ' + (r.code || '-');
    by[k] = (by[k] || 0) + 1;
    const b = browserOf(r.userAgent);
    ua[b] = (ua[b] || 0) + 1;
    for (const m of r.missingFields || []) miss[m] = (miss[m] || 0) + 1;
  }

  const dump = (title, obj, limit = 10) => {
    console.log('');
    console.log(title);
    for (const [k, v] of Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, limit)) {
      console.log('  ' + String(v).padStart(3) + '건  ' + k);
    }
  };
  dump('■ 단계·사유별', by);
  dump('■ 기기·브라우저', ua);
  if (Object.keys(miss).length) dump('■ 막힌 항목 (여기를 고치면 효과가 크다)', miss);

  console.log('');
  console.log('■ 최근 10건');
  for (const r of recs.slice(0, 10)) {
    console.log(
      '  ' + t(r.at) + '  ' + String(r.stage).padEnd(13) + String(r.code || '-').padEnd(15) +
      won(r.amount).padStart(9) + '원  ' + browserOf(r.userAgent).padEnd(7) +
      (r.isCustomOrder ? ' [수기]' : '')
    );
  }
}

(async () => {
  if ((process.argv[2] || '') === 'failures') {
    await showFailures();
    return;
  }

  console.log('■ 지금 ' + new Date().toLocaleString('ko-KR'));
  for (const u of ['https://jinshopping.com', 'https://jinshopping.com/order-form']) {
    try {
      const r = await fetch(u);
      console.log('  몰 ' + (r.ok ? '✅ 정상' : '❌ ' + r.status) + '  ' + u.replace('https://jinshopping.com', '') || '/');
    } catch {
      console.log('  몰 ❌ 접속 실패  ' + u);
    }
  }

  console.log('');
  console.log('■ 데몬');
  for (const d of await q('daemon_status?select=*')) {
    const m = ago(d.last_heartbeat);
    console.log(
      '  ' + String(d.name).padEnd(8) + String(d.state).padEnd(14) +
      (m > 30 ? m + '분 전 ⚠️' : m + '분 전').padEnd(12) +
      (d.last_error ? '⚠️ ' + String(d.last_error).replace(/\s+/g, ' ').slice(0, 40) : '오류 없음')
    );
  }

  console.log('');
  console.log('■ 수집 최근 5건 (주기 8~13분이 정상)');
  let prev = null;
  for (const x of await q('crawl_queue?select=status,created_at,result,error&order=created_at.desc&limit=5')) {
    const d = new Date(x.created_at);
    const gap = prev ? '  (' + Math.round((prev - d) / 60000) + '분 간격)' : '';
    const res = x.result ? '신규 ' + (x.result.inserted ?? 0) + '건' : '';
    console.log('  ' + t(d) + '  ' + String(x.status).padEnd(11) + res.padEnd(10) + gap +
      (x.error ? '  ⚠️ ' + String(x.error).slice(0, 40) : ''));
    prev = d;
  }

  const since7 = new Date(Date.now() - 7 * 86400000).toISOString();
  const posts = await q(`posting_queue?select=status&created_at=gte.${since7}&limit=500`);
  const pby = {};
  for (const p of posts) pby[p.status] = (pby[p.status] || 0) + 1;
  console.log('');
  console.log('■ 최근 7일 재업: ' + (Object.entries(pby).map(([k, v]) => k + ' ' + v).join(' / ') || '없음'));

  console.log('  상품 ' + (await count('products?select=id')) + '건 / 7일 신규 ' +
    (await count(`products?select=id&created_at=gte.${since7}`)) + '건');

  const recs = await loadFailures();
  const stages = {};
  for (const r of recs) stages[r.stage] = (stages[r.stage] || 0) + 1;
  console.log('');
  console.log('■ 주문 실패 기록 ' + recs.length + '건  ' +
    (Object.entries(stages).map(([k, v]) => k + ' ' + v).join(' / ') || ''));
  console.log('   자세히: node scripts/status.js failures');
})();
