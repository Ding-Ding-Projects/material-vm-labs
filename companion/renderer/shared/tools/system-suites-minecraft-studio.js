'use strict';
// Server-specific operator and deployment panels. The generator owns its own view and state.
window.MVLMinecraftStudioViews = function ({ api, ctx, consoles, S }) {
  const { esc, fmtBytes } = S;
  function drawActivity(server, panel) {
    panel.innerHTML = `<h4>Process activity</h4><p>Read a fresh measurement for this managed process. Scheduled restarts apply once while this manager and the same server process stay running.</p>
      <div data-metrics role="status"></div>
      ${S.num('minutes','Restart after',30,1,1440,1,'Choose a delay for this server.','minutes')}
      <div class="sys-row"><button class="btn" type="button" data-activity="inspect">Refresh measurements</button>
      <button class="btn" type="button" data-activity="restart">Restart now</button><button class="btn" type="button" data-activity="schedule">Schedule restart</button>
      <button class="btn" type="button" data-activity="cancel">Cancel scheduled restart</button></div>`;
    S.wireSteppers(panel);
    const metrics = panel.querySelector('[data-metrics]');
    async function inspect() {
      const r = await api.processStatus(server.id);
      if (!r.ok) { metrics.textContent = r.error; return; }
      const lines = [r.state];
      if (r.pid) lines.push('PID ' + r.pid, 'Started ' + new Date(r.startedAt).toLocaleString());
      if (r.memoryBytes != null) lines.push('Resident memory ' + fmtBytes(r.memoryBytes));
      if (r.cpuMs != null) lines.push('Total processor time ' + (r.cpuMs / 1000).toFixed(2) + ' s');
      if (r.scheduledAt) lines.push('Restart at ' + new Date(r.scheduledAt).toLocaleString());
      if (r.note) lines.push(r.note);
      metrics.textContent = lines.join(' · ');
    }
    panel.onclick = async event => {
      const button = event.target.closest('[data-activity]'); if (!button) return;
      const action = button.dataset.activity;
      if (action === 'inspect') return inspect();
      if (action !== 'cancel' && !(await ctx.confirm({ action: button.textContent, affected: server.name + '. Players will be disconnected during restart.' }))) return;
      const r = action === 'restart' ? await api.restartServer(server.id)
        : await api.setRestart({ id: server.id, minutes: action === 'cancel' ? 0 : Number(S.value(panel, 'minutes')) });
      if (!r.ok) metrics.textContent = r.error; else await inspect();
    };
    inspect();
  }
  function drawOperator(server, panel) {
    panel.innerHTML = `<h4>Live operator</h4><p>These actions go to this running server. Its console reports the result.</p>
      <div class="sys-row"><button type="button" class="btn" data-operator="list">List online players</button><button type="button" class="btn" data-operator="listAllowed">List allowed players</button></div>
      ${S.txt('player','Player name','', server.flavour === 'bedrock' ? 'Use the exact gamertag, including spaces.' : 'Use the exact Java profile name.')}
      <div class="sys-row"><button type="button" class="btn" data-operator="allow">Add to allowlist</button><button type="button" class="btn" data-operator="disallow">Remove from allowlist</button>
      <button type="button" class="btn" data-operator="grantOperator">Grant operator</button><button type="button" class="btn" data-operator="removeOperator">Remove operator</button></div>
      <p role="status" data-result></p><pre class="log sys-console" role="log" aria-label="Server responses" data-log></pre>`;
    panel.querySelector('[data-log]').textContent = (consoles.get(server.id) || []).slice(-30).join('\n');
    panel.onclick = async event => {
      const button = event.target.closest('[data-operator]'); if (!button) return;
      const action = button.dataset.operator, player = S.value(panel,'player').trim();
      if (!['list','listAllowed'].includes(action) && !(await ctx.confirm({ action: button.textContent, affected: player + ' on ' + server.name }))) return;
      const result = await api.operatorAction({ id: server.id, action, player });
      panel.querySelector('[data-result]').textContent = result.ok ? 'Sent. Read the server response below.' : result.error;
    };
  }
  async function drawPlayers(server, panel) {
    panel.innerHTML = `<h4>Players and permissions</h4><p>Edit a stopped server’s saved player lists. Allowlist enforcement is configured in Settings.</p>
      ${S.sel('group', 'Player list', 'allowlist', [['allowlist','Allowlist'], ['operators','Operators'], ['bans','Banned players']])}
      <div data-editor></div>
      <h4>Visitor self-approval</h4><p role="note"><strong>Not available yet.</strong> A per-player approval code has to appear in the message the server shows when it refuses a join, and that needs a server plugin Material VM Labs does not ship yet. Add visitors by hand in the allowlist above.</p>`;
    const box = panel.querySelector('[data-editor]');
    let serial = 0;
    async function load() {
      const current = ++serial, group = S.value(panel, 'group');
      box.textContent = 'Reading player list…';
      const r = await api.readPlayers({ id: server.id, group });
      if (current !== serial) return;
      if (!r.ok) { box.textContent = r.error; return; }
      box.innerHTML = `<ul class="sys-list">${r.rows.filter(row => typeof row?.uuid === 'string').map(row =>
        '<li><button type="button" class="btn" data-person="' + esc(row.uuid) + '">' + esc(row.name || row.uuid) + '</button></li>').join('')}</ul>
        ${S.txt('name','Player name','','Java profile name.')}${S.txt('uuid','Player UUID','','Exact UUID from the player profile.')}
        ${group === 'operators' ? S.sel('level','Operator level','1',['1','2','3','4']) : ''}
        ${group === 'bans' ? S.txt('reason','Ban reason','','Visible to the player.') : ''}
        <div class="sys-row"><button type="button" class="btn primary" data-edit="save">Save player</button>
        <button type="button" class="btn" data-edit="remove">Remove from list</button></div><p role="status"></p>`;
      box.onclick = async event => {
        const person = event.target.closest('[data-person]');
        if (person) {
          const row = r.rows.find(entry => entry?.uuid === person.dataset.person);
          for (const key of ['name','uuid','level','reason']) {
            const field = box.querySelector('[data-k="' + key + '"]');
            if (field) field.value = row[key] ?? '';
          }
          return;
        }
        const button = event.target.closest('[data-edit]');
        if (!button) return;
        const change = { id: server.id, group, operation: button.dataset.edit, revision: r.revision,
          uuid: S.value(box,'uuid'), name: S.value(box,'name') };
        if (group === 'operators') change.level = Number(S.value(box,'level'));
        if (group === 'bans') change.reason = S.value(box,'reason');
        if (!(await ctx.confirm({ action: change.operation === 'remove' ? 'Remove player entry' : 'Save player permissions', affected: group + ' for ' + server.name + ': ' + change.uuid }))) return;
        const saved = await api.changePlayer(change);
        if (!saved.ok) { box.querySelector('[role="status"]').textContent = saved.error; return; }
        await load();
        ctx.toast('Player list saved.');
      };
    }
    panel.querySelector('[data-k="group"]').onchange = load;
    await load();
  }
  async function drawRemote(server, panel) {
    const hosts = await api.sshHosts();
    if (panel.dataset.view !== 'remote') return;
    if (!hosts.ok || !hosts.ids.length) {
      panel.innerHTML = S.unavailable('No remote server hosts available', hosts.error || 'Register a pinned SSH host and a matching managed service on that host first.');
      return;
    }
    panel.innerHTML = `<h4>Remote services</h4><p>Connect to an explicitly registered Linux service for this server. Service state reports whether the host is running the unit. Client connectivity requires a separate check.</p>
      ${S.sel('host', 'Approved host', hosts.ids[0], hosts.ids)}
      ${S.sel('target', 'Service target', 'ssh', [['ssh', 'Remote process'], ['ssh-docker', 'Remote Docker']])}
      <div class="sys-row"><button type="button" class="btn" data-remote="inspect">Read service state</button>
      <button type="button" class="btn" data-remote="start">Start service</button>
      <button type="button" class="btn" data-remote="stop">Stop service</button></div><p role="status" data-state></p>`;
    const state = panel.querySelector('[data-state]');
    panel.onclick = async event => {
      const button = event.target.closest('[data-remote]');
      if (!button) return;
      const profile = S.value(panel, 'host'), target = S.value(panel, 'target'), action = button.dataset.remote;
      if (action === 'stop' && !(await ctx.confirm({ action: 'Stop remote service', affected: server.name + ' on ' + profile }))) return;
      const controls = [...panel.querySelectorAll('button,select')];
      controls.forEach(control => { control.disabled = true; });
      state.textContent = 'Contacting ' + profile + '…';
      try {
        const reply = await api.sshService({ id: server.id, profile, target, action });
        state.textContent = reply.ok ? profile + ': ' + reply.state : reply.error;
      } catch (error) { state.textContent = error.message; }
      finally { controls.forEach(control => { control.disabled = false; }); }
    };
  }
  async function drawPlugins(server, panel) {
    panel.innerHTML = '<h4>Paper plugins</h4><p>Choose a JAR from a publisher you trust. Plugins run with the server’s permissions when it next starts. Check the publisher’s version and licence before importing.</p><button type="button" class="btn" data-plugin>Import plugin JAR</button><p role="status" data-message></p><ul data-plugins></ul>';
    const list = panel.querySelector('[data-plugins]');
    const message = panel.querySelector('[data-message]');
    const button = panel.querySelector('[data-plugin]');
    async function refresh() {
      const result = await api.listPlugins(server.id);
      if (!result.ok) { message.textContent = result.error; return; }
      list.innerHTML = result.names.length ? result.names.map(name => '<li>' + esc(name) + '</li>').join('') : '<li>No plugin JARs installed.</li>';
    }
    button.onclick = async () => {
      button.disabled = true;
      try {
        const result = await api.importPlugin(server.id);
        message.textContent = result.ok ? result.plugin.name + ' installed. SHA-256 ' + result.plugin.sha256 : result.error;
        if (result.ok) await refresh();
      } finally { button.disabled = false; }
    };
    await refresh();
  }
  function drawAppliance(server, panel) {
    panel.innerHTML = `<h4>Bootable server appliance</h4>
      <p>Choose the architecture for a new server appliance. Export saves a raw disk image. Host builds and starts a managed appliance on this computer.</p>
      ${S.sel('arch', 'Architecture', 'amd64', [['amd64', 'x86-64 PC'], ['arm64', 'ARM64']])}
      ${S.sel('bind', 'Server access', '127.0.0.1', [['127.0.0.1', 'This computer only']], 'Choose a private network interface only when other devices should be able to join.')}
      <div class="sys-row"><button type="button" class="btn primary" data-appliance="host">Host appliance</button>
      <button type="button" class="btn" data-appliance="export">Export disk image</button>
      <button type="button" class="btn" data-appliance="inspect">Check status</button></div>
      <p role="status" data-result></p>`;
    const result = panel.querySelector('[data-result]');
    const controls = [...panel.querySelectorAll('button,select')];
    async function operate(action) {
      controls.forEach(control => { control.disabled = true; });
      result.textContent = { inspect: 'Checking appliance status…', host: 'Starting the appliance…', export: 'Preparing export…' }[action];
      try {
        const args = { id: server.id, arch: S.value(panel, 'arch') };
        if (action === 'host') args.bindAddress = S.value(panel, 'bind');
        const reply = action === 'inspect' ? await api.applianceInspect(args)
          : action === 'export' ? await api.applianceExport(args) : await api.applianceHost(args);
        if (!reply.ok) { result.textContent = reply.error || 'The operation could not finish.'; return; }
        if (action === 'inspect') {
          const selector = panel.querySelector('[data-k="bind"]');
          const previous = selector.value;
          selector.replaceChildren(new Option('This computer only', '127.0.0.1'));
          for (const item of reply.interfaces || []) selector.add(new Option(item.name + ' (' + item.address + ')', item.address));
          if ([...selector.options].some(option => option.value === previous)) selector.value = previous;
        }
        const lines = [reply.state || 'Request finished.'];
        if (typeof reply.health === 'string') lines.push(reply.health);
        if (typeof reply.address === 'string') lines.push(reply.address);
        for (const item of reply.outputs || []) {
          lines.push(item.name + ' · ' + fmtBytes(item.bytes) + ' · SHA-256 ' + item.sha256);
        }
        result.textContent = lines.join(' ');
      } catch (error) {
        result.textContent = error.message;
      } finally {
        controls.forEach(control => { control.disabled = false; });
      }
    }
    panel.onclick = event => {
      const button = event.target.closest('[data-appliance]');
      if (button) operate(button.dataset.appliance);
    };
    operate('inspect');
  }
  return { activity: drawActivity, operator: drawOperator, players: drawPlayers, remote: drawRemote, plugins: drawPlugins, appliance: drawAppliance };
};
