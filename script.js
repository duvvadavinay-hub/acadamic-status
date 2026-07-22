(function () {
  'use strict';

  // ---------- In-memory data store (no browser storage used) ----------
  let records = [
    { id: makeId(), label: 'Semester 1', sgpa: 7.20 },
    { id: makeId(), label: 'Semester 2', sgpa: 7.65 },
    { id: makeId(), label: 'Semester 3', sgpa: 8.10 },
    { id: makeId(), label: 'Semester 4', sgpa: 8.05 },
    { id: makeId(), label: 'Semester 5', sgpa: 8.60 },
  ];

  const MAX_SEMESTERS = 8;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function makeId() {
    return 'r' + Math.random().toString(36).slice(2, 10);
  }

  // ---------- DOM references ----------
  const form = document.getElementById('entryForm');
  const semLabelInput = document.getElementById('semLabel');
  const sgpaInput = document.getElementById('sgpaInput');
  const formError = document.getElementById('formError');
  const recordsBody = document.getElementById('recordsBody');
  const submitBtn = form.querySelector('.btn-stamp');

  const statCgpa = document.getElementById('statCgpa');
  const statCgpaSub = document.getElementById('statCgpaSub');
  const statHighest = document.getElementById('statHighest');
  const statHighestSub = document.getElementById('statHighestSub');
  const statChange = document.getElementById('statChange');
  const statChangeSub = document.getElementById('statChangeSub');

  const chartSvg = document.getElementById('cgpaChart');
  const chartTooltip = document.getElementById('chartTooltip');
  const chartWrap = document.getElementById('chartWrap');

  // ---------- Helpers ----------
  function computeCgpaSeries(list) {
    // running (equal-weight) average up to each point
    let sum = 0;
    return list.map((r, i) => {
      sum += r.sgpa;
      return +(sum / (i + 1)).toFixed(2);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function animateNumber(node, to, decimals) {
    const from = parseFloat(node.dataset.val || '0');
    const duration = 700;
    const start = performance.now();
    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const val = from + (to - from) * eased;
      node.textContent = val.toFixed(decimals);
      if (p < 1) requestAnimationFrame(tick);
      else node.dataset.val = to;
    }
    requestAnimationFrame(tick);
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const key in attrs) node.setAttribute(key, attrs[key]);
    return node;
  }

  // ---------- Renderers ----------
  function renderStats() {
    if (records.length === 0) {
      animateNumber(statCgpa, 0, 2);
      statCgpaSub.textContent = 'across 0 semesters';
      animateNumber(statHighest, 0, 2);
      statHighestSub.textContent = '—';
      statChange.textContent = '—';
      statChange.style.color = 'var(--paper)';
      statChangeSub.textContent = 'vs previous semester';
      return;
    }

    const cgpaSeries = computeCgpaSeries(records);
    const cgpa = cgpaSeries[cgpaSeries.length - 1];
    animateNumber(statCgpa, cgpa, 2);
    statCgpaSub.textContent = `across ${records.length} semester${records.length > 1 ? 's' : ''}`;

    const highest = Math.max(...records.map(r => r.sgpa));
    const highestRec = records.find(r => r.sgpa === highest);
    animateNumber(statHighest, highest, 2);
    statHighestSub.textContent = highestRec ? highestRec.label : '—';

    if (records.length >= 2) {
      const diff = +(records[records.length - 1].sgpa - records[records.length - 2].sgpa).toFixed(2);
      const sign = diff > 0 ? '+' : '';
      statChange.textContent = sign + diff.toFixed(2);
      statChange.style.color = diff > 0 ? '#5ee68a' : (diff < 0 ? '#ff6b6b' : 'var(--paper)');
    } else {
      statChange.textContent = '—';
      statChange.style.color = 'var(--paper)';
    }
  }

  function renderTable() {
    recordsBody.innerHTML = '';

    if (records.length === 0) {
      recordsBody.innerHTML = '<tr class="empty-row"><td colspan="4">No entries yet — stamp your first record above.</td></tr>';
      return;
    }

    const reversed = [...records].reverse();
    reversed.forEach((r, idx) => {
      const originalIndex = records.length - 1 - idx;
      const prev = records[originalIndex - 1];
      let trendHtml = '<span class="trend-badge trend-flat">— first entry</span>';

      if (prev) {
        const d = +(r.sgpa - prev.sgpa).toFixed(2);
        if (d > 0) trendHtml = `<span class="trend-badge trend-up">▲ +${d.toFixed(2)}</span>`;
        else if (d < 0) trendHtml = `<span class="trend-badge trend-down">▼ ${d.toFixed(2)}</span>`;
        else trendHtml = '<span class="trend-badge trend-flat">— no change</span>';
      }

      const tr = document.createElement('tr');
      tr.style.animationDelay = (idx * 0.04) + 's';
      tr.innerHTML = `
        <td class="sem-cell">${escapeHtml(r.label)}</td>
        <td class="sgpa-cell">${r.sgpa.toFixed(2)}</td>
        <td>${trendHtml}</td>
        <td><button class="del-btn" data-id="${r.id}">Remove</button></td>
      `;
      recordsBody.appendChild(tr);
    });

    recordsBody.querySelectorAll('.del-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        records = records.filter(r => r.id !== btn.dataset.id);
        refreshAll();
        enforceLimit();
      });
    });
  }

  function renderChart() {
    chartSvg.innerHTML = '';

    const W = 640, H = 280;
    const padL = 32, padR = 14, padT = 14, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    if (records.length === 0) {
      const msg = svgEl('text', { x: W / 2, y: H / 2, class: 'chart-empty-msg' });
      msg.textContent = 'No entries yet — add a semester to see the trajectory.';
      chartSvg.appendChild(msg);
      return;
    }

    const sgpaData = records.map(r => r.sgpa);
    const cgpaData = computeCgpaSeries(records);
    const n = records.length;
    const yMax = 10;

    const xFor = i => (n === 1 ? padL + plotW / 2 : padL + (plotW * i) / (n - 1));
    const yFor = v => padT + plotH - (plotH * v) / yMax;

    // gradient fill definition
    const defs = svgEl('defs', {});
    const grad = svgEl('linearGradient', { id: 'chartGradient', x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#e00e2b', 'stop-opacity': '0.45' }));
    grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#e00e2b', 'stop-opacity': '0' }));
    defs.appendChild(grad);
    chartSvg.appendChild(defs);

    // horizontal grid lines + y-axis labels (0, 2, 4, 6, 8, 10)
    for (let v = 0; v <= 10; v += 2) {
      const y = yFor(v);
      chartSvg.appendChild(svgEl('line', { x1: padL, x2: W - padR, y1: y, y2: y, class: 'chart-grid-line' }));
      const label = svgEl('text', { x: padL - 8, y: y + 3, class: 'chart-axis-label', 'text-anchor': 'end' });
      label.textContent = v;
      chartSvg.appendChild(label);
    }

    // x-axis labels (thin out once there are many entries)
    const step = n > 6 ? 2 : 1;
    records.forEach((r, i) => {
      if (i % step !== 0 && i !== n - 1) return;
      const label = svgEl('text', { x: xFor(i), y: H - 8, class: 'chart-axis-label', 'text-anchor': 'middle' });
      label.textContent = r.label.length > 10 ? r.label.slice(0, 9) + '…' : r.label;
      chartSvg.appendChild(label);
    });

    // filled area under the SGPA line
    let areaPath = `M ${xFor(0)} ${yFor(sgpaData[0])}`;
    sgpaData.forEach((v, i) => { if (i > 0) areaPath += ` L ${xFor(i)} ${yFor(v)}`; });
    areaPath += ` L ${xFor(n - 1)} ${padT + plotH} L ${xFor(0)} ${padT + plotH} Z`;
    chartSvg.appendChild(svgEl('path', { d: areaPath, class: 'chart-area' }));

    // dashed running-CGPA line
    let cgpaPath = `M ${xFor(0)} ${yFor(cgpaData[0])}`;
    cgpaData.forEach((v, i) => { if (i > 0) cgpaPath += ` L ${xFor(i)} ${yFor(v)}`; });
    chartSvg.appendChild(svgEl('path', { d: cgpaPath, class: 'chart-line-cgpa' }));

    // solid SGPA line, animated draw-in
    let sgpaPath = `M ${xFor(0)} ${yFor(sgpaData[0])}`;
    sgpaData.forEach((v, i) => { if (i > 0) sgpaPath += ` L ${xFor(i)} ${yFor(v)}`; });
    const linePath = svgEl('path', { d: sgpaPath, class: 'chart-line-sgpa' });
    chartSvg.appendChild(linePath);

    const len = linePath.getTotalLength ? linePath.getTotalLength() : 1000;
    linePath.style.strokeDasharray = String(len);
    linePath.style.strokeDashoffset = String(len);
    linePath.style.transition = 'stroke-dashoffset 0.9s cubic-bezier(.2,.8,.2,1)';
    requestAnimationFrame(() => requestAnimationFrame(() => {
      linePath.style.strokeDashoffset = '0';
    }));

    // points with hover tooltip
    sgpaData.forEach((v, i) => {
      const cx = xFor(i), cy = yFor(v);
      const point = svgEl('circle', { cx, cy, r: 5, class: 'chart-point' });
      point.addEventListener('mousemove', e => showTooltip(e, records[i], cgpaData[i]));
      point.addEventListener('mouseleave', hideTooltip);
      chartSvg.appendChild(point);
    });
  }

  function showTooltip(e, record, cgpaAtPoint) {
    const rect = chartWrap.getBoundingClientRect();
    chartTooltip.innerHTML = `<b>${escapeHtml(record.label)}</b><br>SGPA: <b>${record.sgpa.toFixed(2)}</b> · CGPA so far: ${cgpaAtPoint.toFixed(2)}`;
    chartTooltip.style.left = (e.clientX - rect.left) + 'px';
    chartTooltip.style.top = (e.clientY - rect.top) + 'px';
    chartTooltip.classList.add('show');
  }

  function hideTooltip() {
    chartTooltip.classList.remove('show');
  }

  function showBurst(text) {
    const burst = document.createElement('div');
    burst.className = 'burst';
    burst.textContent = text;
    const rect = form.getBoundingClientRect();
    burst.style.left = (rect.left + rect.width / 2 - 70) + 'px';
    burst.style.top = (rect.top + 40) + 'px';
    document.body.appendChild(burst);
    requestAnimationFrame(() => burst.classList.add('show'));
    setTimeout(() => burst.remove(), 1200);
  }

  function refreshAll() {
    renderStats();
    renderTable();
    renderChart();
  }

  function enforceLimit() {
    const full = records.length >= MAX_SEMESTERS;
    semLabelInput.disabled = full;
    sgpaInput.disabled = full;
    submitBtn.disabled = full;

    if (full) {
      submitBtn.style.opacity = '0.45';
      submitBtn.style.cursor = 'not-allowed';
      submitBtn.textContent = `Ledger Full (${MAX_SEMESTERS}/${MAX_SEMESTERS})`;
      formError.style.color = 'var(--muted)';
      formError.textContent = `Maximum of ${MAX_SEMESTERS} semesters reached — remove an entry to add another.`;
    } else {
      submitBtn.style.opacity = '1';
      submitBtn.style.cursor = 'pointer';
      submitBtn.textContent = 'Stamp Record';
      formError.style.color = 'var(--red-bright)';
      if (formError.textContent.startsWith('Maximum of')) {
        formError.textContent = '';
      }
    }
  }

  // ---------- Form handling ----------
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    formError.textContent = '';
    formError.style.color = 'var(--red-bright)';

    const label = semLabelInput.value.trim();
    const sgpa = parseFloat(sgpaInput.value);

    if (records.length >= MAX_SEMESTERS) {
      formError.style.color = 'var(--muted)';
      formError.textContent = `Maximum of ${MAX_SEMESTERS} semesters reached — remove an entry to add another.`;
      return;
    }
    if (!label) {
      formError.textContent = 'Enter a semester label.';
      return;
    }
    if (isNaN(sgpa) || sgpa < 0 || sgpa > 10) {
      formError.textContent = 'SGPA must be a number between 0 and 10.';
      return;
    }

    records.push({ id: makeId(), label, sgpa: +sgpa.toFixed(2) });
    refreshAll();
    showBurst('RECORDED ✓');
    form.reset();
    enforceLimit();
    semLabelInput.focus();
  });

  // ---------- Init ----------
  refreshAll();
  enforceLimit();
})();
