'use strict';
// The Confusion page: what the app is doing right now, on one page. Its tab is labelled Confusion;
// a personal vocabulary file can rename that word like any other.
//
// Four sections, every value read from the app's own state, never invented:
//   Running now   each running job with where it runs, its elapsed time and its steps, each with the
//                 time it was reached (from the job's real output; a job that reports no steps says so)
//   Waiting       the queue in order, with what each action waits for, Run now, Try again and Cancel
//   Problems      the latest failed jobs in plain words, the step that failed, when, and the last lines
//   Quick help    short answers for the moments people have got stuck
//
// MVLNow.html(data) builds the page from plain data (tested in tests/now-tab.test.mjs).
// MVLNow.clock(secondsOfDay) formats a step time; MVLNow.HELP is the help list.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const icon = (name, o) => (typeof window !== 'undefined' && window.MVLIcon ? window.MVLIcon.html(name, o) : '');
  const clock = (s) => (s == null || !isFinite(s) ? '' : [Math.floor(s / 3600) % 24, Math.floor((s % 3600) / 60), Math.floor(s % 60)].map((n) => String(n).padStart(2, '0')).join(':'));
  const STEP_WORD = { ok: 'Done', run: 'Running', bad: 'Failed', skip: 'Skipped', stop: 'Cancelled', wait: 'Waiting' };

  const HELP = [
    ['Why does a button say Queue?', 'Another job is using that machine right now. Queue the action and it starts by itself when that job ends. It is listed under Waiting.'],
    ['Why does a machine say Unavailable?', 'VMware or VirtualBox did not answer when the app asked for the machine. Settings shows which hypervisor is in use; the hypervisor chip at the foot of the side bar names it, and its tooltip gives the reason.'],
    ['Where is the live output of a job?', 'Each job under Running now lists its steps here. Its full output is in the running operations panel, which you can dock at the top or bottom or float.'],
    ['Why is a new machine still being created after I closed the window?', 'Creating a machine runs in the command line, not in the window. It keeps going and shows here and on its card until it ends.'],
    ['I closed a tab. Where did it go?', 'Press Ctrl+T or the New tab button to open any page or machine again. Open every tab puts them all back in page order.'],
    ['Why is Fresh build missing on a machine?', 'Fresh builds run Windows build scripts, so Linux machines do not offer it.']
  ];

  function jobHtml(j) {
    const steps = Array.isArray(j.steps) ? j.steps : [];
    const rows = steps.map((s) => `<li class="now-step st-${esc(s.state)}"><span class="ms${s.state === 'run' ? ' op-spin' : ''}" data-icon="${s.state === 'ok' ? 'check_circle' : s.state === 'bad' ? 'error' : s.state === 'run' ? 'progress_activity' : 'hourglass_empty'}" aria-hidden="true"></span><span class="now-sn" data-i18n-skip>${esc(s.name)}</span><span class="now-sw">${STEP_WORD[s.state] || ''}</span><span class="now-st mono" aria-label="Reached at">${esc(s.at || '')}</span></li>`).join('');
    return `<article class="now-job" data-now-job="${esc(j.id)}" aria-label="${esc(j.title)}">
<div class="now-jtop"><strong class="now-jt" data-i18n-skip>${esc(j.title)}</strong><span class="mono now-el" aria-label="Elapsed time">${esc(j.elapsed || '')}</span><span class="chipst cyan">Running</span></div>
<span class="small now-where" data-i18n-skip>${esc(j.where || '')}</span>
${rows ? `<ol class="now-steps" aria-label="Steps">${rows}</ol>` : '<p class="small now-nosteps">This job does not report separate steps. Its live output is in the running operations panel.</p>'}
<div class="row"><button type="button" class="btn sm" data-now="log" data-id="${esc(j.id)}">${icon('terminal')}Open the output</button><button type="button" class="btn sm danger" data-now="stop" data-id="${esc(j.id)}">${icon('cancel')}Cancel</button></div>
</article>`;
  }
  function queueHtml(q, i) {
    const paused = q.state === 'paused';
    return `<li class="now-q${paused ? ' paused' : ''}" data-now-q="${esc(q.id)}"><span class="now-qn tnum" aria-hidden="true">${i + 1}</span><div class="now-qt"><strong data-i18n-skip>${esc(q.title)}</strong><span class="small" data-i18n-skip>${paused ? esc(q.reason) : 'Runs after ' + esc(q.blockerTitle || 'the job before it')}</span></div>
<div class="row">${paused && q.blocker ? `<button type="button" class="btn sm primary" data-now="retry" data-id="${esc(q.id)}">Try again</button>` : ''}<button type="button" class="btn sm" data-now="run" data-id="${esc(q.id)}">Run now</button><button type="button" class="btn sm light" data-now="cancel" data-id="${esc(q.id)}">Cancel</button></div></li>`;
  }
  function problemHtml(p) {
    const lines = Array.isArray(p.lines) ? p.lines.slice(-6) : [];
    return `<li class="now-p" data-now-p="${esc(p.id)}"><strong data-i18n-skip>${esc(p.title)}</strong>
<span class="small" data-i18n-skip>${p.step ? 'Stopped at: ' + esc(p.step) + '. ' : ''}${esc(p.error || 'It ended with an error.')}</span>
<span class="small mono">${esc(p.when || '')}</span>
${lines.length ? `<pre class="log now-tail" tabindex="0" aria-label="Last lines of its output">${lines.map(esc).join('\n')}</pre>` : ''}
<div class="row">${p.canRetry ? `<button type="button" class="btn sm primary" data-now="again" data-id="${esc(p.id)}">Try again</button>` : ''}${p.hasLog ? `<button type="button" class="btn sm" data-now="plog" data-id="${esc(p.id)}">Open the full output</button>` : ''}<button type="button" class="btn sm light" data-now="forget" data-id="${esc(p.id)}">Dismiss</button></div></li>`;
  }

  function summary(d) {
    const r = d.jobs.length, w = d.queue.length, p = d.problems.length;
    if (!r && !w && !p) return 'Nothing is running, nothing is waiting and nothing has gone wrong.';
    const part = (n, one, many) => n + ' ' + (n === 1 ? one : many);
    return [part(r, 'job running', 'jobs running'), part(w, 'waiting', 'waiting'), part(p, 'problem', 'problems')].join(', ') + '.';
  }

  function html(data) {
    const d = { jobs: data.jobs || [], queue: data.queue || [], problems: data.problems || [], help: data.help || HELP };
    return `<p class="sub now-sum" role="status">${esc(summary(d))}</p>
<div class="now-grid">
<div class="now-col">
<section class="card now-sec" aria-labelledby="now-h-run"><h2 id="now-h-run">${icon('progress_activity')}Running now <span class="now-count tnum">${d.jobs.length}</span></h2>
${d.jobs.length ? d.jobs.map(jobHtml).join('') : '<p class="small now-empty">Nothing is running. Start, reset or create a machine and it shows here with every step and the time it was reached.</p>'}</section>
<section class="card now-sec" aria-labelledby="now-h-wait"><h2 id="now-h-wait">${icon('hourglass_empty')}Waiting <span class="now-count tnum">${d.queue.length}</span></h2>
${d.queue.length ? `<ol class="now-queue">${d.queue.map(queueHtml).join('')}</ol>` : '<p class="small now-empty">The queue is empty. When a button says Queue, the action waits here.</p>'}</section>
</div>
<div class="now-col">
<section class="card now-sec now-probs" aria-labelledby="now-h-prob"><h2 id="now-h-prob">${icon('error')}Problems <span class="now-count tnum">${d.problems.length}</span></h2>
${d.problems.length ? `<ul class="now-plist">${d.problems.map(problemHtml).join('')}</ul>` : '<p class="small now-empty">No job has failed since the app started.</p>'}</section>
<section class="card now-sec" aria-labelledby="now-h-help"><h2 id="now-h-help">${icon('help')}Quick help</h2>
${d.help.map(([q, a]) => `<details class="now-help"><summary>${esc(q)}</summary><p class="small">${esc(a)}</p></details>`).join('')}</section>
</div>
</div>`;
  }

  const api = { html, clock, summary, HELP, STEP_WORD };
  if (typeof window !== 'undefined') window.MVLNow = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
