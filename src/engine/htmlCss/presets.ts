import { PresetSnippet } from '../types';

export const HTML_CSS_PRESETS: PresetSnippet[] = [
  {
    id: 'html-flexbox-cards',
    language: 'htmlcss',
    title: 'Flexbox Card Layout',
    badge: 'FLEXBOX',
    description: 'Inspect flex containers, spacing gaps, padding, and responsive card alignment in real time.',
    code: `<style>
  .deck {
    display: flex;
    gap: 16px;
    padding: 16px;
    background: #0F1624;
    border: 1px solid #1E293B;
    border-radius: 12px;
  }
  .card {
    flex: 1;
    padding: 16px;
    background: #111827;
    border: 2px solid #38BDF8;
    border-radius: 10px;
  }
  .badge {
    display: inline-block;
    padding: 4px 8px;
    margin-bottom: 8px;
    font-size: 11px;
    font-weight: 700;
    color: #10B981;
    background: rgba(16, 185, 129, 0.14);
    border-radius: 999px;
  }
  .title {
    margin: 0 0 6px 0;
    font-size: 16px;
    color: #F8FAFC;
  }
  .desc {
    margin: 0;
    font-size: 13px;
    color: #94A3B8;
  }
</style>

<section class="deck" id="card-deck">
  <article class="card">
    <span class="badge">STACK</span>
    <h2 class="title">Fast Frames</h2>
    <p class="desc">LIFO local variable slots.</p>
  </article>
  <article class="card">
    <span class="badge">HEAP</span>
    <h2 class="title">Dynamic Objects</h2>
    <p class="desc">Flexible reference targets.</p>
  </article>
</section>`,
  },
  {
    id: 'html-box-model',
    language: 'htmlcss',
    title: 'CSS Box Model & Positioning',
    badge: 'BOX MODEL',
    description: 'Click each box to visualize Margin (amber), Border (yellow), Padding (green), and Content (cyan).',
    code: `<style>
  .stage {
    position: relative;
    padding: 24px;
    background: #0F1624;
    border: 1px dashed #334155;
    border-radius: 12px;
  }
  .box-demo {
    width: 240px;
    margin: 16px auto;
    padding: 20px;
    border: 6px solid #38BDF8;
    background: #1E293B;
    color: #F8FAFC;
    text-align: center;
    font-weight: 600;
  }
  .pin {
    position: absolute;
    top: 10px;
    right: 12px;
    padding: 4px 10px;
    background: #10B981;
    color: #042F2E;
    font-size: 11px;
    font-weight: 700;
    border-radius: 6px;
  }
</style>

<div class="stage" id="stage-box">
  <span class="pin">position: absolute</span>
  <div class="box-demo" id="target-box">
    Inspect my Margin, Border &amp; Padding!
  </div>
</div>`,
  },
  {
    id: 'html-grid-dashboard',
    language: 'htmlcss',
    title: 'CSS Grid Dashboard',
    badge: 'CSS GRID',
    description: 'Explore a 2-column CSS Grid layout with header span and nested metric tiles.',
    code: `<style>
  .dashboard {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    padding: 14px;
    background: #0F1624;
    border: 1px solid #1E293B;
    border-radius: 12px;
  }
  .banner {
    grid-column: span 2;
    padding: 12px 16px;
    background: #132238;
    border-left: 4px solid #38BDF8;
    border-radius: 8px;
    font-weight: 700;
  }
  .metric {
    padding: 14px;
    background: #111827;
    border: 1px solid #1E293B;
    border-radius: 8px;
  }
  .val {
    font-size: 22px;
    font-weight: 700;
    color: #10B981;
  }
</style>

<main class="dashboard">
  <header class="banner">System Memory Telemetry</header>
  <div class="metric">
    <div>Active Objects</div>
    <div class="val">128</div>
  </div>
  <div class="metric">
    <div>Heap Usage</div>
    <div class="val">64 KB</div>
  </div>
</main>`,
  },
];
