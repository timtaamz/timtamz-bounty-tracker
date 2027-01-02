// Directory rules are shared by results, suggestions and saved views.
const criteriaHost = $('criteria')
criteriaHost.innerHTML = `<details class="wf"><summary>Eligibility & evidence <span id="criteriaCount"></span></summary>
<div class="wfFields">
<label>Deposit<select id="deposit"><option value="">Any</option><option>Not required</option><option>Required</option><option>Unknown</option></select></label>
<label>Country code<input id="country" placeholder="ID, SG, US" maxlength="2" autocomplete="off"></label>
<label>Payment evidence<select id="proof"><option value="">Any</option><option value="yes">Source available</option><option value="no">No source yet</option></select></label>
<label>Policy history<select id="changed"><option value="">Any</option><option value="yes">Changes recorded</option></select></label>
</div><p id="countryNote" role="status"></p><button id="clearCriteria">Clear extra filters</button></details>`
const criteriaKeys = ['deposit', 'country', 'proof', 'changed']
function criteria() {
  return Object.fromEntries(criteriaKeys.map((k) => [k, $(k).value.trim()]))
}
function setCriteria(v = {}) {
  for (const k of criteriaKeys) $(k).value = v?.[k] || ''
}
function clearCriteria() {
  setCriteria()
}
function refreshCriteria(flags) {
  criteriaHost.hidden = flags || !visible.length
  const count = Object.values(criteria()).filter(Boolean).length
  $('criteriaCount').textContent = count ? ' · ' + count : ''
  if (count) criteriaHost.firstChild.open = true
  $('countryNote').textContent =
    $('country').value && !/^[A-Z]{2}$/.test($('country').value)
      ? 'Enter two letters, for example ID.'
      : 'Country filter includes explicit matches only. Check all requirements with the publisher.'
}
for (const k of criteriaKeys)
  $(k).oninput = () => {
    if (k === 'country')
      $(k).value = $(k)
        .value.toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 2)
    pageLimit = 8
    drawList()
  }
$('clearCriteria').onclick = () => {
  clearCriteria()
  pageLimit = 8
  drawList()
}
function matchesCriteria(r) {
  const e = r.eligibility,
    c = $('country').value,
    proof = $('proof').value
  return (
    (!$('deposit').value || $('deposit').value === (e?.deposit || 'Unknown')) &&
    (!c || (/^[A-Z]{2}$/.test(c) && !e?.excluded.includes(c) && (e?.worldwide || e?.allowed.includes(c)))) &&
    (!proof || (proof === 'yes') === !!r.payments.length) &&
    (!$('changed').value || r.policy.length > 0)
  )
}
function suggest(list) {
  const candidates = list.filter(
    (r) => r.status === 'Active' && !r.hidden && r.score != null && !states.slice(3).includes(personal(r)),
  )
  return candidates.find((r) => notes[r.id]?.saved) || candidates[0]
}
function targetReason(r, list) {
  if (!r)
    return (
      '<div class="wfHint">' +
      (list.length
        ? 'Paused, anonymous, unranked, reported, paid and skipped programs are excluded.'
        : 'Try changing a filter. No other program was substituted.') +
      '</div>'
    )
  return (
    '<div class="wfHint">' +
    (notes[r.id]?.saved ? 'Saved match' : 'Matches current view') +
    ' · Saved first, then directory order. Score measures policy information only.</div>'
  )
}
function currentView() {
  return {
    tab,
    choice,
    search: $('search').value,
    currency: $('currency').value,
    filters: filters.map((x) => x.value),
    sort: $('sort').value,
    criteria: criteria(),
  }
}
function manageViews() {
  const views = (profile.views ??= [])
  const canAdd = tab !== 'Community Flags'
  show(
    '<h2>Saved views</h2>' +
      (canAdd
        ? '<form id="viewForm"><label>Save current directory filters<input required maxlength="50" id="viewName" placeholder="Name this view"></label><button class="primary">Save view</button></form>'
        : '') +
      views
        .map(
          (v, i) =>
            '<div class="task"><b>' +
            literal(v.name) +
            '</b><p>' +
            esc(
              [v.tab, v.search, ...v.filters, v.currency, ...Object.values(v.criteria || {}), v.sort]
                .filter(Boolean)
                .join(' · '),
            ) +
            '</p><div class="quick"><button data-load-view="' +
            i +
            '">Apply</button><button data-delete-view="' +
            i +
            '">Delete</button></div></div>',
        )
        .join('') +
      '<p role="status" id="viewHelp">Up to 20 named views per account.</p>',
  )
  if (canAdd)
    $('viewForm').onsubmit = (e) => {
      e.preventDefault()
      const name = $('viewName').value.trim()
      if (!name || views.some((v) => v.name.toLowerCase() === name.toLowerCase()))
        return ($('viewHelp').textContent = 'Enter a unique name.')
      if (views.length >= 20) return ($('viewHelp').textContent = 'Delete a view first.')
      views.push({ ...currentView(), name })
      persist()
      manageViews()
    }
  $('inside')
    .querySelectorAll('[data-load-view]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          dialog.close()
          loadView(views[+b.dataset.loadView])
        }),
    )
  $('inside')
    .querySelectorAll('[data-delete-view]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          if (confirm(translateUI('Delete') + '?')) {
            views.splice(+b.dataset.deleteView, 1)
            persist()
            manageViews()
          }
        }),
    )
}
const recordLink = (url, title) => {
  const u = webLink(url)
  if (!u || u.protocol !== 'https:') return 'Unknown'
  const urlShown =
    dataState.demo && u.hostname === 'alpha.example' ? '/sample-' + u.pathname.slice(1) : u.href
  return (
    '<a href="' + esc(urlShown) + '" target="_blank" rel="noopener noreferrer nofollow">' + title + ' ↗</a>'
  )
}
function policyRows(r, events = r.policy) {
  return events
    .map(
      (c) =>
        '<div class="wfDiff"><b>' +
        esc(c.field) +
        '</b> · ' +
        esc(c.at.slice(0, 10)) +
        '<div translate="no"><del>' +
        esc(c.before) +
        '</del> → <strong>' +
        esc(c.after) +
        '</strong></div></div>',
    )
    .join('')
}
function mountDetails(r) {
  const e = r.eligibility
  const countries = !e
    ? 'Unknown'
    : e.worldwide
      ? 'Worldwide'
      : [
          e.allowed.length ? 'Allowed · ' + esc(e.allowed.join(', ')) : '',
          e.excluded.length ? 'Excluded · ' + esc(e.excluded.join(', ')) : '',
        ]
          .filter(Boolean)
          .join('<br>') || 'Unknown'
  const history = policyRows(r)
  const evidence = r.payments
    .map(
      (p) =>
        '<div class="wfDiff">' +
        esc(p.date) +
        ' · ' +
        (p.amount ? esc(moneyFmt(p.amount, p.currency)) + ' · ' : '') +
        recordLink(p.source, p.kind === 'publisher' ? 'Publisher' : 'Recipient') +
        '</div>',
    )
    .join('')
  const host = $('inside').querySelector('.fresh')
  host.insertAdjacentHTML(
    'afterend',
    '<details class="wf" id="eligibility" open><summary>Eligibility</summary>' +
      pair('KYC', esc(r.kyc)) +
      pair('Deposit', esc(e?.deposit || 'Unknown')) +
      pair('Countries', countries) +
      (e ? '<p>' + recordLink(e.source, 'Policy source') + ' · ' + esc(e.checked) + '</p>' : '') +
      '<p>Unknown requirements need confirmation. Check the official policy before participating.</p></details>' +
      '<details class="wf" id="paymentProof"><summary>Payment evidence · ' +
      r.payments.length +
      '</summary>' +
      (evidence || '<p>No public payment evidence recorded.</p>') +
      '<p>Published reports do not guarantee future payments. Private earnings are separate.</p></details>' +
      '<details class="wf" id="policyLog"><summary>Observed policy changes · ' +
      r.policy.length +
      '</summary><p>Dates show when the catalog first observed each change.</p>' +
      (history || '<p>No previous change recorded.</p>') +
      '</details>',
  )
}
function mountPolicyFeed() {
  $('sheet').insertAdjacentHTML(
    'afterbegin',
    '<article class="wf"><h3>Observed policy changes</h3><p>Dates show when the catalog first observed each change.</p><div class="wfFields"><label>Search programs<input type="search" id="policyTerm"></label><label>Field<select id="policyKind"><option value="">All</option>' +
      Array.from(new Set(visible.flatMap((r) => r.policy.map((c) => c.field))))
        .sort()
        .map((v) => '<option value="' + esc(v) + '">' + esc(v) + '</option>')
        .join('') +
      '</select></label></div><div id="policyFeed"></div></article>',
  )
  function paint(limit = 20) {
    const term = $('policyTerm').value.trim().toLowerCase(),
      kind = $('policyKind').value
    const all = visible
      .filter((r) => r.name.toLowerCase().includes(term))
      .flatMap((r) => r.policy.filter((c) => !kind || c.field === kind).map((c) => ({ r, c })))
      .sort((a, b) => Date.parse(b.c.at) - Date.parse(a.c.at))
    $('policyFeed').innerHTML =
      all
        .slice(0, limit)
        .map(
          ({ r, c }) =>
            '<div class="wfEvent"><button data-open="' +
            r.id +
            '">' +
            companyText(r) +
            '</button>' +
            policyRows(r, [c]) +
            '</div>',
        )
        .join('') || '<p>No previous change recorded.</p>'
    if (all.length > limit) {
      $('policyFeed').insertAdjacentHTML('beforeend', btn('Load more', 'morePolicy'))
      $('morePolicy').onclick = () => paint(limit + 20)
    }
  }
  $('policyTerm').oninput = $('policyKind').onchange = () => paint()
  paint()
}
// A follow-up is derived from its report. No duplicated tasks or stale reminders.
function addDays(day, n) {
  return new Date(Math.min(Date.parse('9999-12-31'), Date.parse(day) + n * 86400000))
    .toISOString()
    .slice(0, 10)
}
function waitForReply(r) {
  return r.reply === 'Awaiting reply' && ['Pending', 'Accepted'].includes(r.outcome)
}
function automaticTasks() {
  if (!user) return []
  return (profile.work?.reports || []).flatMap((r, i) =>
    r.followDate && waitForReply(r)
      ? [{ id: r.id, date: r.followDate, text: r.title, index: i, auto: true }]
      : [],
  )
}
function followLine(t) {
  return (
    '<div class="task wf"><b>Follow-up · ' +
    literal(t.text) +
    '</b><p>' +
    companyText(find(t.id)) +
    ' · ' +
    esc(t.date) +
    ' · ' +
    (t.date < today() ? 'Overdue' : t.date === today() ? 'Today' : 'Upcoming') +
    '</p><div class="quick"><button data-track="' +
    t.index +
    '">Edit report</button><button data-snooze="' +
    t.index +
    '">Snooze 7 days</button><button data-stop="' +
    t.index +
    '">Stop reminder</button></div></div>'
  )
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-track],[data-snooze],[data-stop]')
  if (!b || !user) return
  const { track, snooze, stop } = b.dataset,
    i = Number(track ?? snooze ?? stop),
    r = work().reports[i]
  if (!r) return
  if (track != null) {
    openTool(6, r.id)
    tracker(i)
    return
  }
  if (stop != null && !confirm(translateUI('Stop reminder') + '?')) return
  checkpoint()
  r.followDate = snooze != null ? addDays(r.followDate > today() ? r.followDate : today(), 7) : null
  focusDate = r.followDate || focusDate
  store()
})
function reportFields(r, isNew) {
  const next = isNew && r.followDate === undefined ? addDays(today(), 7) : r.followDate
  $('memo').parentElement.insertAdjacentHTML(
    'beforebegin',
    '<div class="wfFields">' +
      input('responseDate', 'First reply date', r.responseDate || '', 'date') +
      input('minutes', 'Minutes worked', r.minutes || '', 'number') +
      '</div><div id="followFields">' +
      input('followDate', 'Follow-up date', next || '', 'date') +
      '<small>In-app reminder while awaiting reply. Leave blank to disable.</small></div>',
  )
  $('minutes').min = '1'
  $('minutes').max = '1000000'
  $('minutes').step = '1'
  function change() {
    const waiting = $('reply').value === 'Awaiting reply'
    $('responseDate').parentElement.hidden = $('responseDate').disabled = waiting
    $('responseDate').min = $('sent').value
    $('responseDate').max = today()
    $('followDate').min = $('sent').value
    $('followFields').hidden = $('followDate').disabled = !waitForReply({
      reply: $('reply').value,
      outcome: $('outcome').value,
    })
  }
  for (const k of ['sent', 'reply', 'outcome']) $(k).addEventListener('input', change)
  let adjusted = !isNew || r.followDate !== undefined
  $('followDate').addEventListener('input', () => (adjusted = true))
  $('sent').addEventListener('input', () => {
    if (!adjusted && validDay($('sent').value)) $('followDate').value = addDays($('sent').value, 7)
  })
  change()
}
function formExtras() {
  return {
    minutes: $('minutes').value,
    responseDate: $('responseDate').disabled ? null : $('responseDate').value || null,
    followDate: $('followDate').disabled ? null : $('followDate').value || null,
  }
}
function insightStats(reports) {
  const measured = reports.filter((r) => r.responseDate && r.reply !== 'Awaiting reply')
  const avg = measured.length
    ? measured.reduce((sum, r) => sum + (Date.parse(r.responseDate) - Date.parse(r.date)) / 86400000, 0) /
      measured.length
    : null
  const timed = reports.filter((r) => Number(r.minutes) > 0),
    minutes = timed.reduce((n, r) => n + Number(r.minutes), 0)
  return panel(
    'Time & response',
    pair('Average first reply', avg === null ? '—' : avg.toFixed(1) + ' days') +
      pair('Reports with reply date', measured.length + ' / ' + reports.length) +
      pair('Minutes worked', minutes) +
      pair('Reports with time', timed.length + ' / ' + reports.length) +
      pair('Paid per hour', minutes ? money((sumPaid(timed) * 60) / minutes) : '—') +
      '<p>Hourly rate counts all timed reports and payments on those reports only.</p>',
  )
}
function drawBoard() {
  const items = visible.filter((r) => notes[r.id])
  $('planner').innerHTML =
    '<article class="wf"><h3>Board</h3><p>Save a program or write a note to add a card. Drag a card or use its status menu. Personal status does not change payments.</p><div class="wfFields"><label>Program<select id="addCard">' +
    programs(selected().id) +
    '</select></label>' +
    btn('Add to board', 'newCard', true) +
    '</div></article><div class="wfBoard">' +
    states
      .map((s, i) => {
        const group = items.filter((r) => personal(r) === s)
        return (
          '<section data-lane="' +
          i +
          '"><h3>' +
          s +
          ' · ' +
          group.length +
          '</h3>' +
          group
            .map(
              (r) =>
                '<article draggable="true" data-card="' +
                r.id +
                '"><button data-open="' +
                r.id +
                '">' +
                companyText(r) +
                '</button><select aria-label="Personal status" data-move="' +
                r.id +
                '">' +
                states
                  .map(
                    (v) => '<option value="' + v + '" ' + (v === s ? 'selected' : '') + '>' + v + '</option>',
                  )
                  .join('') +
                '</select></article>',
            )
            .join('') +
          '</section>'
        )
      })
      .join('') +
    '</div>'
  $('newCard').onclick = () => {
    const r = find($('addCard').value)
    if (notes[r.id]) {
      detail(r)
      return
    }
    checkpoint()
    update(r, states[0], '', true)
  }
  function move(id, s) {
    const n = notes[id]
    if (!n || n.status === s) return
    checkpoint()
    update(find(id), s, n.note, true)
  }
  let moving = null
  for (const node of $('planner').querySelectorAll('[data-card]')) {
    node.ondragstart = (e) => {
      moving = node.dataset.card
      e.dataTransfer.setData('text/plain', moving)
    }
    node.ondragend = () => (moving = null)
    node.querySelector('select').onchange = (e) => move(e.target.dataset.move, e.target.value)
  }
  for (const node of $('planner').querySelectorAll('[data-lane]')) {
    node.ondragover = (e) => {
      if (moving) e.preventDefault()
    }
    node.ondrop = (e) => {
      e.preventDefault()
      if (moving) move(moving, states[node.dataset.lane])
      moving = null
    }
  }
}
// Files stay in this tab only. No attachment bytes or filenames enter profile sync.
const localFiles = new Map()
function resetFiles() {
  localFiles.clear()
  $('printReport')?.remove()
}
function mountEvidence() {
  const key = selected().id
  const files = localFiles.get(key) || []
  localFiles.set(key, files)
  $('review').after(Object.assign(document.createElement('div'), { id: 'fileBox', className: 'wf' }))
  $('fileBox').innerHTML =
    '<h3>Evidence organizer</h3><p>Local files for this program only. Closing or refreshing this tab clears them. Files are excluded from sync, email and PDF.</p><label>Add files<input id="filePicker" type="file" multiple></label><div id="fileEntries"></div>'
  function paint() {
    $('fileEntries').innerHTML = files
      .map(
        (f, i) =>
          '<div class="wfDiff"><b>' +
          literal(f.name) +
          '</b><p>' +
          esc(f.type || 'File') +
          ' · ' +
          Math.ceil(f.size / 1024) +
          ' KB</p><div class="quick"><button data-local="' +
          i +
          '">Download</button><button data-remove-local="' +
          i +
          '">Remove</button></div></div>',
      )
      .join('')
  }
  $('filePicker').onchange = (e) => {
    for (const f of e.target.files)
      if (!files.some((x) => x.name === f.name && x.lastModified === f.lastModified && x.size === f.size))
        files.push(f)
    e.target.value = ''
    paint()
  }
  $('fileEntries').onclick = (e) => {
    const d = e.target.dataset
    if (d.removeLocal != null) {
      files.splice(+d.removeLocal, 1)
      paint()
    }
    if (d.local != null) {
      const f = files[+d.local],
        a = document.createElement('a')
      a.href = URL.createObjectURL(f)
      a.download = f.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    }
  }
  paint()
  $('md').insertAdjacentHTML('afterend', btn('Print / Save PDF', 'printDraft'))
  $('printDraft').onclick = () => {
    if (!markdown()) return toast('Write a report first.')
    $('printReport')?.remove()
    const sheet = document.createElement('section')
    sheet.id = 'printReport'
    sheet.translate = false
    sheet.innerHTML = '<header>' + companyText(selected()) + ' · Timtamz</header>' + formatted(markdown())
    document.body.append(sheet)
    window.print()
  }
}
addEventListener('afterprint', () => $('printReport')?.remove())
function validExtensions(p) {
  const extra = (v) =>
    v == null ||
    (typeof v === 'object' &&
      ['', 'Unknown', 'Required', 'Not required'].includes(v.deposit) &&
      ['', 'yes', 'no'].includes(v.proof) &&
      ['', 'yes'].includes(v.changed) &&
      typeof v.country === 'string' &&
      /^[A-Z]{0,2}$/.test(v.country))
  const goodView = (f) =>
    f &&
    typeof f.name === 'string' &&
    f.name.trim() &&
    f.name.length <= 50 &&
    typeof f.search === 'string' &&
    typeof f.currency === 'string' &&
    typeof f.sort === 'string' &&
    ['', 'reward', 'new', 'full', 'paused'].includes(f.choice) &&
    (Object.hasOwn(tabs, f.tab) || f.tab === 'Saved Programs') &&
    Array.isArray(f.filters) &&
    f.filters.length === 6 &&
    f.filters.every((x) => typeof x === 'string') &&
    extra(f.criteria)
  const validReport = (r) =>
    r &&
    [r.followDate, r.responseDate].every((v) => v == null || (validDay(v) && v >= r.date)) &&
    (r.minutes == null ||
      r.minutes === '' ||
      (typeof r.minutes === 'string' &&
        Number.isInteger(+r.minutes) &&
        +r.minutes > 0 &&
        +r.minutes <= 1000000))
  return (
    extra(p.favorite?.criteria) &&
    (p.views == null || (Array.isArray(p.views) && p.views.length <= 20 && p.views.every(goodView))) &&
    (!p.work || (Array.isArray(p.work.reports) && p.work.reports.every(validReport))) &&
    (!p.ui || (Array.isArray(p.ui.bin) && p.ui.bin.every((t) => t?.kind !== 'report' || validReport(t.data))))
  )
}
