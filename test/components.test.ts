import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as react from '@exponentialcms/react/server';
import { ExpImage, expImageLoader, RichText, safeImageUrl, type ImageValue } from '../src/index.js';

const image: ImageValue = {
  alt: 'Harbour',
  variations: [
    { alias: 'large', url: '/l.jpg', width: 1200, height: 800 },
    { alias: 'small', url: '/s.jpg', width: 300, height: 200 },
    { alias: 'medium', url: '/m.jpg', width: 600, height: 400 },
    { alias: 'evil', url: 'javascript:alert(1)', width: 900, height: 600 },
    { alias: 'nowidth', url: '/n.jpg', width: null, height: null },
  ],
};

test('RichText, ExpImage and safeImageUrl are the server components of @exponentialcms/react', () => {
  assert.equal(RichText, react.RichText);
  assert.equal(ExpImage, react.ExpImage);
  assert.equal(safeImageUrl, react.safeImageUrl);
});

test('RichText renders escaped elements; unsafe links become text, external ones get rel', () => {
  const xml =
    '<section><paragraph>A &lt;b&gt; <link node_id="60">node</link> <link href="javascript:x()">bad</link> <link href="https://e.example/" target="_blank">ext</link><embed object_id="5" /></paragraph></section>';
  const html = renderToStaticMarkup(
    createElement(RichText, {
      xml,
      resolveLink: (l) => (l.nodeId ? `/node/${l.nodeId}` : undefined),
      embed: (e) => createElement('figure', { 'data-id': e.objectId }),
    }),
  );
  assert.equal(html, '<p>A &lt;b&gt; <a href="/node/60">node</a> bad <a href="https://e.example/" target="_blank" rel="noopener noreferrer">ext</a></p><figure data-id="5"></figure>');
});

test('ExpImage renders width, height, srcset, sizes and lazy loading', () => {
  const html = renderToStaticMarkup(createElement(ExpImage, { image, alias: 'medium', srcSetAliases: ['small', 'medium', 'evil'], sizes: '50vw' }));
  assert.equal(html, '<img src="/m.jpg" width="600" height="400" alt="Harbour" srcSet="/s.jpg 300w, /m.jpg 600w" sizes="50vw" loading="lazy" decoding="async"/>');
});

test('expImageLoader answers a width with the narrowest alias at least that wide, else the widest', () => {
  const loader = expImageLoader(image);
  assert.ok(loader);
  assert.equal(loader({ src: '/m.jpg', width: 16 }), '/s.jpg');
  assert.equal(loader({ src: '/m.jpg', width: 300 }), '/s.jpg');
  assert.equal(loader({ src: '/m.jpg', width: 640, quality: 75 }), '/l.jpg');
  assert.equal(loader({ src: '/m.jpg', width: 3840 }), '/l.jpg');
});

test('expImageLoader keeps to the aliases given and leaves out unsafe or unsized ones', () => {
  const loader = expImageLoader(image, ['small', 'medium', 'evil', 'nowidth', 'missing']);
  assert.ok(loader);
  assert.equal(loader({ src: '', width: 2000 }), '/m.jpg');
  assert.equal(expImageLoader(image, ['evil', 'nowidth']), null);
  assert.equal(expImageLoader(null), null);
  assert.equal(expImageLoader({ alt: null }), null);
});
