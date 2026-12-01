'use strict';
// Domain lab sheets: add a Windows 11 sub machine joined to a domain controller, and manage the
// domain's users and passwords. Every action is a real CLI call; passwords go to the CLI on standard
// input only and are cleared from the form as soon as they are sent.
(function () {
  const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
  const SAM_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/;
  const PERSON_RE = /^[\p{L}\p{M} '.-]{1,64}$/u;
  const GROUPS = ['Domain Users', 'Domain Admins'];
  const pwChecks = (pw) => {
    const groups = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
    return { len: pw.length >= 8 && pw.length <= 127, mix: groups >= 3, ok: pw.length >= 8 && pw.length <= 127 && groups >= 3 };
  };
  const randomPassword = () => {
    const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const b = new Uint32Array(20); crypto.getRandomValues(b);
    return 'Lab-' + Array.from(b, (x) => a[x % a.length]).join('') + '7!';
  };
  const tick = (esc, ok, t) => `<li class="dcw-check ${ok ? 'ok' : ''}"><span class="dcw-mark" aria-hidden="true">${ok ? '✓' : '•'}</span><span>${esc(t)}</span><span class="vh">${ok ? 'met' : 'not met yet'}</span></li>`;

  function openMember(ctx, parent) {
    const { openSheet, startJob, esc, toast } = ctx;
    const ms = ctx.machines() || [];
    const dc = ms.find((m) => m.Name.toLowerCase() === parent.toLowerCase());
    if (!dc) return;
    const taken = ms.map((m) => m.Name.toLowerCase());
    let n = 1; while (taken.includes('ws-' + String(n).padStart(2, '0'))) n++;
    const sccm = (dc.Roles || []).includes('configmgr');
    openSheet(`<span class="eyebrow">Sub machine for ${esc(dc.Domain)}</span><h2>Add a sub machine</h2>
<p class="dcw-lead">A new Windows 11 machine on the same private network as <b class="mono">${esc(dc.Name)}</b>, already joined to <b class="mono">${esc(dc.Domain)}</b> when it is ready.</p>
<label class="field">Name<input data-f="name" class="mono" value="ws-${String(n).padStart(2, '0')}" autocomplete="off" spellcheck="false"></label>
<label class="field">Domain user allowed to sign in (optional)<input data-f="user" class="mono" placeholder="alice" autocomplete="off" spellcheck="false"><span class="small">Gets Remote Desktop access to this machine. Make users under Users on the domain controller.</span></label>
<ul class="dcw-facts"><li><b>Joins automatically</b><span>DNS points at ${esc(dc.Address || 'the domain controller')}, the machine joins ${esc(dc.Domain)}, restarts, and the link to the domain controller is checked.</span></li>
${sccm ? '<li><b>Configuration Manager client</b><span>This domain runs Configuration Manager, so its client is installed automatically.</span></li>' : ''}
<li><b>How long</b><span>About 20 to 30 minutes, all automatic. The domain controller is started first if it is off.</span></li></ul>
<div class="errbox" data-err role="alert" hidden></div>
<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn primary" data-go>Create and join</button></div>`, (el, close) => {
      el.classList.add('create-sheet');
      const f = (k) => el.querySelector(`[data-f="${k}"]`);
      el.querySelector('[data-no]').addEventListener('click', close);
      el.querySelector('[data-go]').addEventListener('click', () => {
        const name = f('name').value.trim(), user = f('user').value.trim();
        const err = el.querySelector('[data-err]');
        const bad = !NAME_RE.test(name) ? 'The name needs letters, digits, dash or underscore; up to 40.'
          : taken.includes(name.toLowerCase()) ? 'A machine with this name already exists.'
          : (user && !SAM_RE.test(user)) ? 'The user is a sign-in name such as alice, without the domain.' : '';
        if (bad) { err.hidden = false; err.textContent = bad; return; }
        close();
        startJob(`Add ${name} to ${dc.Domain} (about 25 minutes)`, 'member', { parent: dc.Name, name, user }, { okText: `${name} is joined to ${dc.Domain}.` });
        if (toast) toast('Started. Follow it in Running operations.');
      });
    });
  }

  function openUsers(ctx, name) {
    const { api, openSheet, esc, toast } = ctx;
    const dc = (ctx.machines() || []).find((m) => m.Name.toLowerCase() === name.toLowerCase());
    if (!dc) return;
    const view = { users: null, error: '', q: '', busy: '', confirm: null };
    openSheet(`<span class="eyebrow">${esc(dc.Domain)} · ${esc(dc.Name)}</span><h2>Users and passwords</h2>
<div class="row"><label class="field grow">Search users<input data-q type="search" autocomplete="off" spellcheck="false"></label><button type="button" class="btn primary" data-new>New user</button><button type="button" class="btn" data-reload>Refresh</button></div>
<p class="small" role="status" data-status>Asking the domain controller for its users. It is started first if it is off.</p>
<div class="runlist dl-users" data-list></div>
<div data-form></div>
<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Close</button></div>`, (el, close) => {
      el.classList.add('create-sheet');
      const list = el.querySelector('[data-list]'), status = el.querySelector('[data-status]'), form = el.querySelector('[data-form]');
      const load = async () => {
        view.busy = 'load'; status.textContent = 'Asking the domain controller for its users. This takes about a minute.';
        const r = await api.run('users', { name: dc.Name });
        view.busy = '';
        if (r.ok && r.data && Array.isArray(r.data.users)) { view.users = r.data.users; view.error = ''; }
        else view.error = r.error || 'The users could not be read.';
        draw();
      };
      const draw = () => {
        if (view.error) { status.textContent = view.error; list.innerHTML = ''; return; }
        if (!view.users) return;
        const q = view.q.toLowerCase();
        const rows = view.users.filter((u) => !q || (u.sam + ' ' + u.name + ' ' + (u.groups || []).join(' ')).toLowerCase().includes(q));
        status.textContent = `${rows.length} of ${view.users.length} users`;
        list.innerHTML = rows.map((u) => {
          const when = u.passwordLastSet ? new Date(u.passwordLastSet).toLocaleString(undefined, { hourCycle: 'h23', dateStyle: 'medium', timeStyle: 'short' }) : 'never';
          const confirming = view.confirm && view.confirm.sam === u.sam;
          // Account and group names are live directory data typed exactly in Windows: personal wording never renames them.
          return `<div class="run"><span class="dot ${u.enabled ? 'lime' : ''}"></span><span class="what"><b data-vocab-skip>${esc(u.name)}</b> <span class="mono" data-vocab-skip>${esc(u.signIn)}</span><br><span class="small"><span data-vocab-skip>${esc((u.groups || []).join(', ') || '')}</span>${(u.groups || []).length ? '' : 'no groups'} · password set ${esc(when)} · ${u.enabled ? 'enabled' : 'disabled'}</span></span>
<span class="row" style="gap:6px">${confirming ? `<span class="small">${view.confirm.act === 'disable' ? 'Disable' : 'Enable'} ${esc(u.sam)}?</span><button type="button" class="btn danger sm" data-yes="${esc(u.sam)}">Yes</button><button type="button" class="btn sm" data-keep>Keep</button>`
            : `<button type="button" class="btn sm" data-reset="${esc(u.sam)}">Reset password</button><button type="button" class="btn sm" data-toggle="${esc(u.sam)}" data-to="${u.enabled ? 'disable' : 'enable'}">${u.enabled ? 'Disable' : 'Enable'}</button>`}</span></div>`;
        }).join('') || '<div class="small">No user matches.</div>';
      };
      const run = async (op, params, label) => {
        status.textContent = label + '...';
        const r = await api.run(op, params);
        params.secret = '';
        if (!r.ok) { status.textContent = r.error || label + ' failed.'; if (toast) toast(label + ' failed', 'error'); return false; }
        if (toast) toast(label + ': done');
        await load();
        return true;
      };
      const passwordForm = (mode, sam) => {
        form.innerHTML = `<section class="card dl-form"><span class="eyebrow">${mode === 'add' ? 'New user' : 'Reset the password of ' + esc(sam)}</span>
${mode === 'add' ? `<div class="row"><label class="field grow">First name<input data-f="first" autocomplete="off"></label><label class="field grow">Last name<input data-f="last" autocomplete="off"></label></div>
<label class="field">Sign-in name<input data-f="sam" class="mono" autocomplete="off" spellcheck="false"><span class="small" data-signin></span></label>
<fieldset class="who"><legend>Groups</legend><div class="chips">${GROUPS.map((g) => `<label class="chip"><input type="checkbox" data-g="${esc(g)}" ${g === 'Domain Users' ? 'checked disabled' : ''}> ${esc(g)}</label>`).join('')}</div></fieldset>` : ''}
<div class="row"><label class="field grow">Password<input data-f="pw" type="password" autocomplete="new-password"></label><button type="button" class="btn sm" data-make>Make one for me</button></div>
<ul class="dcw-checks" data-checks></ul>
<label class="row" style="gap:8px"><input type="checkbox" data-f="must" ${mode === 'add' ? 'checked' : ''}> Must change the password at next sign-in</label>
<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-cancelform>Cancel</button><button type="button" class="btn primary" data-save disabled>${mode === 'add' ? 'Create user' : 'Reset password'}</button></div></section>`;
        const g = (k) => form.querySelector(`[data-f="${k}"]`);
        const shown = { pw: '' };
        const check = () => {
          const c = pwChecks(g('pw').value);
          form.querySelector('[data-checks]').innerHTML = tick(esc, c.len, 'At least 8 characters') + tick(esc, c.mix, 'Three of: capital letters, small letters, digits, symbols');
          let ok = c.ok;
          if (mode === 'add') {
            if (!g('sam').dataset.edited) g('sam').value = ((g('first').value.slice(0, 1) + g('last').value).toLowerCase().replace(/[^a-z0-9._-]/g, '')).slice(0, 20);
            ok = ok && SAM_RE.test(g('sam').value) && (!g('first').value || PERSON_RE.test(g('first').value)) && (!g('last').value || PERSON_RE.test(g('last').value));
            form.querySelector('[data-signin]').textContent = 'Signs in as ' + (dc.SignIn || '').split('\\')[0] + '\\' + (g('sam').value || 'name');
          }
          form.querySelector('[data-save]').disabled = !ok;
        };
        form.addEventListener('input', (e) => { if (e.target === g('sam')) g('sam').dataset.edited = '1'; check(); });
        form.querySelector('[data-make]').addEventListener('click', () => {
          shown.pw = randomPassword(); g('pw').value = shown.pw; g('pw').type = 'text'; check();
          if (toast) toast('Password made. It is shown so you can note it; it is not stored by this app.');
        });
        form.querySelector('[data-cancelform]').addEventListener('click', () => { form.innerHTML = ''; });
        form.querySelector('[data-save]').addEventListener('click', async () => {
          const secret = g('pw').value; g('pw').value = '';
          const params = mode === 'add'
            ? { name: dc.Name, sam: g('sam').value, first: g('first').value.trim(), last: g('last').value.trim(), groups: [...form.querySelectorAll('[data-g]:checked:not(:disabled)')].map((x) => x.dataset.g), mustChange: g('must').checked, secret }
            : { name: dc.Name, sam, mustChange: g('must').checked, secret };
          form.innerHTML = '';
          await run(mode === 'add' ? 'user-add' : 'user-reset', params, mode === 'add' ? 'Create ' + params.sam : 'Reset the password of ' + sam);
        });
        check();
        setTimeout(() => (mode === 'add' ? g('first') : g('pw')).focus());
      };
      el.querySelector('[data-q]').addEventListener('input', (e) => { view.q = e.target.value; draw(); });
      el.querySelector('[data-new]').addEventListener('click', () => passwordForm('add'));
      el.querySelector('[data-reload]').addEventListener('click', load);
      el.querySelector('[data-close]').addEventListener('click', close);
      list.addEventListener('click', async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.reset) return passwordForm('reset', b.dataset.reset);
        if (b.dataset.toggle) { view.confirm = { sam: b.dataset.toggle, act: b.dataset.to }; return draw(); }
        if (b.hasAttribute('data-keep')) { view.confirm = null; return draw(); }
        if (b.dataset.yes) {
          const c = view.confirm; view.confirm = null;
          await run(c.act === 'disable' ? 'user-disable' : 'user-enable', { name: dc.Name, sam: c.sam }, (c.act === 'disable' ? 'Disable ' : 'Enable ') + c.sam);
        }
      });
      load();
    });
  }

  const ROLES = [
    { id: 'configmgr', title: 'Configuration Manager', what: 'A primary site with SQL Server 2022 Developer, the Windows ADK, WSUS, Active Directory discovery and a boundary for the lab network. Every sub machine made afterwards gets its client automatically.', time: 'About 2 to 3 hours', download: 'About 6 GB, from Microsoft', space: 60 },
    { id: 'exchange', title: 'Exchange Server', what: 'Exchange Server Subscription Edition with the Mailbox role, the domain prepared for it, and a mailbox for every existing user. Runs as a 180-day trial without a product key.', time: 'About 2 to 3 hours, including Windows updates', download: 'About 7 GB, from Microsoft', space: 60 },
    { id: 'catalog', needs: 'configmgr', again: true, title: 'Software Center catalog', what: 'Every installable public Ding Ding Projects app from the Ding Ding Projects App Store, offered in Software Center to every domain user. Each installer must match the SHA-256 digest GitHub publishes for it. Run it again to pick up new releases.', time: 'About 30 to 60 minutes', download: 'About 10 GB, from GitHub releases', space: 30 }
  ];
  // A machine made from the image built for a role has most of that role in place already.
  const roleTime = (r, dc) => (dc.GoldenKind === r.id ? (r.id === 'configmgr' ? 'About 45 minutes, from the golden image' : 'Shorter, from the golden image') : r.time);
  function openRoles(ctx, name) {
    const { openSheet, startJob, esc, toast } = ctx;
    const dc = (ctx.machines() || []).find((m) => m.Name.toLowerCase() === name.toLowerCase());
    if (!dc) return;
    const have = dc.Roles || [];
    const catalogState = dc.SoftwareCatalog || null;
    const action = (r) => (r.id === 'catalog' ? (catalogState ? 'Refresh Software Center' : 'Fill Software Center') : `Install ${r.title}`);
    openSheet(`<span class="eyebrow">${esc(dc.Domain)} · ${esc(dc.Name)}</span><h2>One-click roles</h2>
<p class="dcw-lead">Optional extras installed on the domain controller, fully automatic. Each one raises the machine to 16 GB of memory and adds a temporary internet adapter so it can download from Microsoft; the adapter is removed when it finishes.</p>
<div class="dl-roles">${ROLES.filter((r) => !r.needs || have.includes(r.needs)).map((r) => `<section class="card"><span class="eyebrow">${esc(roleTime(r, dc))}</span><h3 style="margin:0">${esc(r.title)}</h3><p class="small" style="margin:0">${esc(r.what)}</p><p class="small" style="margin:0">${esc(r.download)} · needs about ${r.space} GB free on this PC</p>${r.id === 'catalog' && catalogState ? `<p class="small" style="margin:0">Offers ${Number(catalogState.offered)} apps (${Number(catalogState.skipped)} skipped, ${Number(catalogState.failed)} failed), updated ${esc(new Date(catalogState.updatedUtc).toLocaleString(undefined, { hourCycle: 'h23', dateStyle: 'medium', timeStyle: 'short' }))}.</p>` : ''}
<div class="row" style="justify-content:flex-end">${have.includes(r.id) && !r.again ? '<span class="pill">Installed</span>' : `<button type="button" class="btn primary" data-role="${r.id}">${esc(action(r))}</button>`}</div></section>`).join('')}</div>
<label class="field">Organization name<input data-org value="${esc((dc.Domain || 'Lab').split('.')[0].replace(/^./, (c) => c.toUpperCase()))} Lab" autocomplete="off"></label>
<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Close</button></div>`, (el, close) => {
      el.classList.add('create-sheet');
      el.querySelector('[data-close]').addEventListener('click', close);
      el.querySelectorAll('[data-role]').forEach((b) => b.addEventListener('click', () => {
        const r = ROLES.find((x) => x.id === b.dataset.role);
        const org = el.querySelector('[data-org]').value.trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$/.test(org)) { if (toast) toast('The organization name may hold letters, digits, spaces and hyphens.', 'error'); return; }
        close();
        startJob(`${action(r)} on ${dc.Name} (${roleTime(r, dc).toLowerCase()})`, 'role', { name: dc.Name, role: r.id, org }, { okText: r.id === 'catalog' ? `Software Center on ${dc.Name} offers the public Ding Ding Projects apps.` : `${r.title} is installed on ${dc.Name}.` });
        if (toast) toast('Started. Follow it in Running operations.');
      }));
    });
  }

  // A role install the PC's restart interrupted goes on by itself, once for each interruption.
  const continued = new Set();
  function continueRoles(ctx) {
    for (const m of ctx.machines() || []) {
      const ri = m.RoleInstall;
      if (!ri || !ri.Interrupted) continue;
      const id = m.Name + ' ' + ri.StartedUtc;
      const r = ROLES.find((x) => x.id === ri.Role);
      if (!r || continued.has(id)) continue;
      continued.add(id);
      const params = { name: m.Name, role: ri.Role };
      if (ri.Organization) params.org = ri.Organization;
      if (ri.SiteCode) params.site = ri.SiteCode;
      ctx.startJob(`${r.title} on ${m.Name} (continued after an interruption)`, 'role', params, { okText: `${r.title} on ${m.Name} finished.` });
    }
  }

  window.MVLDomainLab = { continueRoles, openMember, openUsers, openRoles, pwChecks };
})();
