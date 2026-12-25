import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

function render(markdown: string): string {
  return renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, markdown));
}

test('renders GFM tables for model answers with slot choices', () => {
  const html = render('| 时段 | 日期 | 技师 |\n| --- | --- | --- |\n| 5002 | 12-27 14:00 | 李阿姨 |');
  assert.match(html, /<table>/);
  assert.match(html, /<th>时段<\/th>/);
  assert.match(html, /<td>5002<\/td>/);
});

test('renders nested ordered/bullet lists so numbering does not reset', () => {
  const html = render('1. 订单 1001\n   - 当前预约：09:00\n2. 订单 1002\n   - 当前预约：14:00');
  assert.match(html, /<ol>/);
  assert.match(html, /<ul>/);
  assert.equal((html.match(/<ol>/g) || []).length, 1);
  assert.equal((html.match(/<li>/g) || []).length, 4);
});

test('does not turn raw HTML/script in assistant content into markup', () => {
  const html = render('<script>alert(1)</script>\n\n**安全文本**');
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>安全文本<\/strong>/);
});
