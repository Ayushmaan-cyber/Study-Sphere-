/* ==========================================================================
   StudySphere Canvas Charts Module (Pure Vanilla JS, HiDPI-aware)
   ========================================================================== */

(function (global) {
  'use strict';

  function setupCanvas(canvas) {
    if (!canvas) return null;
    const parent = canvas.parentElement;
    const width = parent ? parent.clientWidth : 400;
    const height = parent ? parent.clientHeight : 240;
    if (width <= 0 || height <= 0) return null;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }

  function getThemeColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      text: isDark ? '#cbd5e1' : '#334155',
      muted: isDark ? '#94a3b8' : '#64748b',
      grid: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
      bar: '#3b82f6',
      barAlt: '#7c3aed',
      line: '#10b981'
    };
  }

  function drawEmptyChart(ctx, width, height, message, colors) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = colors.muted;
    ctx.font = '13px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, width / 2, height / 2);
  }

  function drawBarChart(canvas, labels, values, options = {}) {
    const setup = setupCanvas(canvas);
    if (!setup) return;
    const { ctx, width, height } = setup;
    const colors = getThemeColors();

    if (!labels.length || values.every((v) => v === 0)) {
      drawEmptyChart(ctx, width, height, options.emptyText || 'No study activity logged yet', colors);
      return;
    }

    ctx.clearRect(0, 0, width, height);
    const pad = { top: 20, right: 16, bottom: 36, left: 42 };
    const chartW = width - pad.left - pad.right;
    const chartH = height - pad.top - pad.bottom;

    const maxVal = Math.max(...values, options.minMax || 1);
    const niceMax = Math.ceil(maxVal * 1.15 * 10) / 10;

    // Grid lines
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.font = '11px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillStyle = colors.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const y = pad.top + (chartH * i) / steps;
      const val = ((niceMax * (steps - i)) / steps).toFixed(1);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(val + (options.unit || ''), pad.left - 6, y);
    }

    // Bars
    const slotW = chartW / labels.length;
    const barW = Math.min(38, slotW * 0.56);

    labels.forEach((label, idx) => {
      const val = values[idx] || 0;
      const barH = (val / niceMax) * chartH;
      const x = pad.left + idx * slotW + (slotW - barW) / 2;
      const y = pad.top + chartH - barH;
      const barColor = (options.colors && options.colors[idx]) || colors.bar;

      ctx.fillStyle = barColor;
      const r = Math.min(6, barW / 2, barH);
      if (barH > 0) {
        ctx.beginPath();
        ctx.moveTo(x, y + r);
        ctx.arcTo(x, y, x + barW, y, r);
        ctx.arcTo(x + barW, y, x + barW, y + barH, r);
        ctx.lineTo(x + barW, pad.top + chartH);
        ctx.lineTo(x, pad.top + chartH);
        ctx.closePath();
        ctx.fill();
      }

      // Value above bar
      if (val > 0) {
        ctx.fillStyle = colors.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(val.toFixed(1), x + barW / 2, y - 3);
      }

      // X-axis label
      ctx.fillStyle = colors.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const shortLabel = label.length > 10 ? label.slice(0, 9) + '…' : label;
      ctx.fillText(shortLabel, x + barW / 2, pad.top + chartH + 8);
    });
  }

  function drawLineChart(canvas, labels, values, options = {}) {
    const setup = setupCanvas(canvas);
    if (!setup) return;
    const { ctx, width, height } = setup;
    const colors = getThemeColors();

    if (!labels.length) {
      drawEmptyChart(ctx, width, height, options.emptyText || 'Attempt a quiz to view performance trend', colors);
      return;
    }

    ctx.clearRect(0, 0, width, height);
    const pad = { top: 22, right: 20, bottom: 36, left: 42 };
    const chartW = width - pad.left - pad.right;
    const chartH = height - pad.top - pad.bottom;
    const maxVal = 100;

    ctx.strokeStyle = colors.grid;
    ctx.fillStyle = colors.muted;
    ctx.font = '11px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (chartH * i) / 4;
      const pct = 100 - i * 25;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(pct + '%', pad.left - 6, y);
    }

    const points = values.map((v, i) => {
      const x = labels.length === 1 ? pad.left + chartW / 2 : pad.left + (chartW * i) / (labels.length - 1);
      const y = pad.top + chartH - (Math.min(100, Math.max(0, v)) / maxVal) * chartH;
      return { x, y, v, label: labels[i] };
    });

    if (points.length > 1) {
      ctx.strokeStyle = colors.barAlt;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      points.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }

    points.forEach((p) => {
      ctx.fillStyle = colors.barAlt;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = colors.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(Math.round(p.v) + '%', p.x, p.y - 7);

      ctx.fillStyle = colors.muted;
      ctx.textBaseline = 'top';
      const short = p.label.length > 9 ? p.label.slice(0, 8) + '…' : p.label;
      ctx.fillText(short, p.x, pad.top + chartH + 8);
    });
  }

  global.StudySphereCharts = {
    drawBarChart,
    drawLineChart
  };
})(window);
