const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'}); const pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('file:///mnt/project-files/semi-brief/web/probe-0741.html'); await pg.waitForTimeout(3000);
  const r = await pg.evaluate(() => ({ dies: document.querySelectorAll('#dies > *').length, src: document.querySelectorAll('#srcNews li').length, trav: document.querySelectorAll('#travelerBody tr').length, tick: document.querySelectorAll('.ticker-set')[0]?.children.length, chain: document.getElementById('chain').innerText.slice(0,200) }));
  console.log(JSON.stringify(r)); console.log(errs.filter(e=>!/net::|Failed to load|ERR_/.test(e)).slice(0,5));
  await pg.screenshot({ path: '/tmp/claude-0/probe-check.png' }); await b.close();
})();
