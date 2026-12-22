---
title: 文档库
icon: fas fa-book-open
order: 4
permalink: /documents/
---

<link rel="stylesheet" href="{{ '/assets/documents.css' | relative_url }}">
<div class="library">
{% for doc in site.data.documents %}
<section class="library-item">
  <div class="library-cover" aria-hidden="true">
    <b>{{ doc.category }}</b>
    <svg viewBox="0 0 112 90" fill="none" stroke="currentColor" stroke-width="1.6">
      <path d="M0 17h30l32 32h50M0 26h27l32 32h53M0 35h24l32 32h56M0 44h21l32 32h59"/>
      <path d="M112 7H87L65 29H53M112 16H91L69 38h-7M0 69h19l12-12M0 78h22l15-15" opacity=".65"/>
      <circle cx="51" cy="29" r="2"/><circle cx="60" cy="38" r="2"/><circle cx="32" cy="56" r="2"/><circle cx="38" cy="62" r="2"/>
    </svg>
  </div>
  <div class="library-info">
    <div class="library-version">{{ doc.version }}</div>
    <h2>{{ doc.title }}</h2>
    <div class="library-meta">PDF<span>{{ doc.pages }} 页</span>{{ doc.size }}</div>
  </div>
  <div class="library-actions">
    <a class="library-read" href="{{ '/assets/pdfjs/web/viewer.html' | relative_url }}?file={{ doc.file | relative_url }}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/></svg>在线阅读</a>
    <a href="{{ doc.file | relative_url }}" download><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>下载 PDF</a>
  </div>
</section>
{% endfor %}
</div>
