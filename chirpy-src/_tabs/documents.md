---
title: 文档库
icon: fas fa-book-open
order: 4
permalink: /documents/
---

{% for doc in site.data.documents %}
<section class="border rounded-3 p-4 mb-3">
  <div class="small text-muted mb-2">{{ doc.category }} · {{ doc.version }}</div>
  <h2 class="mt-0 mb-2">{{ doc.title }}</h2>
  <p class="text-muted">PDF · {{ doc.pages }} 页 · {{ doc.size }}</p>
  <div class="d-flex flex-wrap gap-3">
    <a class="btn btn-primary text-white" href="{{ '/assets/pdfjs/web/viewer.html' | relative_url }}?file={{ doc.file | relative_url }}#zoom=page-width"><i class="fas fa-book-open me-2"></i>在线阅读</a>
    <a class="btn btn-outline-secondary" href="{{ doc.file | relative_url }}" download><i class="fas fa-download me-2"></i>下载 PDF</a>
  </div>
</section>
{% endfor %}
