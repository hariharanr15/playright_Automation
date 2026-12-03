// Calls the SCP API as the signed-in user of `page` (Bearer token from localStorage "_sso_access") and reads the
// session's permission list. Added 2 Dec 2026 for the cases answered by the dev team (Q47–Q54).
function sessionApi(page) {
  const auth = async () => {
    const token = await page.evaluate(() => localStorage.getItem('_sso_access'));
    return { Authorization: `Bearer ${token}` };
  };
  const call = async (method, url, data) => {
    const headers = await auth();
    const r = await page.request[method](url, data === undefined ? { headers } : { headers: { ...headers, 'Content-Type': 'application/json' }, data });
    let body = null;
    try { body = await r.json(); } catch { body = null; }
    return { status: r.status(), ok: r.ok(), body, data: body && (body.data ?? body) };
  };
  return {
    get: url => call('get', url),
    post: (url, data) => call('post', url, data ?? {}),
    patch: (url, data) => call('patch', url, data ?? {}),
    put: (url, data) => call('put', url, data ?? {}),
    // Project ref of the selected project (e.g. "PRJSUPCHAPLA0000000093").
    project: () => page.evaluate(() => localStorage.getItem('selectedProjectId')),
    // Dev team, Q49: localStorage "userInfo" holds GET /sso/users/me/; the permission list is
    // projects[].role.permissions for the entry whose ref is localStorage "selectedProjectId". A global admin has all.
    session: () => page.evaluate(() => {
      const u = JSON.parse(localStorage.getItem('userInfo') || '{}');
      const ref = localStorage.getItem('selectedProjectId');
      const p = (u.projects || []).find(x => x.ref === ref) || {};
      return { globalAdmin: !!u.isGlobalAdminUser, ref, role: (p.role || {}).name || '', permissions: (p.role || {}).permissions || [], projects: (u.projects || []).map(x => ({ ref: x.ref, name: x.name, organization: x.organization || x.organization_name || x.org_name || '' })) };
    })
  };
}

// Signs `acct` in on its own browser context (own cookies/localStorage), selects `projectName` and returns its API
// client. Caller closes `ctx`. Used for checks that need a non-admin account next to the main session.
async function signInOther(page, config, acct, projectName) {
  const { prepareContext } = require('./app-shell');
  const { LoginPage } = require('../../../pages/login.page');
  const { PlatformChooserPage } = require('../../../pages/platform-chooser.page');
  const { ProjectSelectorPage } = require('../../../pages/project-selector.page');
  const ctx = await page.context().browser().newContext({ baseURL: config.baseUrl, viewport: { width: 1440, height: 900 } }).then(prepareContext);
  const p = await ctx.newPage();
  await p.goto(config.loginUrl, { waitUntil: 'domcontentloaded' });
  await new LoginPage(p).login(acct.username, acct.password);
  await p.waitForURL(u => /platforms\/choose/i.test(u.pathname) || u.origin === new URL(config.baseUrl).origin, { timeout: 45000 });
  if (/platforms\/choose/i.test(p.url())) await new PlatformChooserPage(p, config).openSupplyChainPlanner();
  await p.getByRole('button', { name: 'Reject', exact: true }).click({ timeout: 5000 }).catch(() => null);
  if (projectName) await new ProjectSelectorPage(p, config).ensureProject(projectName).catch(() => null);
  await p.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => null);
  return { ctx, page: p, api: sessionApi(p) };
}

module.exports = { sessionApi, signInOther };
