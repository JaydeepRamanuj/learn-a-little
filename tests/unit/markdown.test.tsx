import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Markdown } from '@/components/capture/markdown'
import { plainText } from '@/lib/capture/items'

const html = (text: string) => renderToStaticMarkup(<Markdown>{text}</Markdown>)

test('markdown is drawn, and a new line is a new line', () => {
  expect(html('**Query** and *key*')).toContain('<strong>Query</strong> and <em>key</em>')
  expect(html('one\ntwo')).toMatch(/one<br\/?>\s*two/)
  expect(html('- a\n- b')).toContain('<li>a</li>')
  expect(html('ध्यान क्या है')).toContain('ध्यान क्या है')
})

test('a heading in a note is not a heading of the page', () => {
  expect(html('# Big')).not.toMatch(/<h\d/)
  expect(html('# Big')).toContain('Big')
})

test('HTML in a note does nothing', () => {
  for (const text of [
    '<script>alert(1)</script>',
    '<img src=x onerror="alert(1)">',
    'a <b onclick="alert(1)">b</b>',
    '<iframe src="https://example.com"></iframe>',
  ])
    expect(html(text)).not.toMatch(/<(script|img|b|iframe)\b/i)
})

test('links go only to the web, in a new tab, and tell the other side nothing', () => {
  const link = html('[here](https://example.com/a)')
  expect(link).toContain('href="https://example.com/a"')
  expect(link).toContain('target="_blank"')
  expect(link).toContain('rel="noopener noreferrer"')
  for (const address of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,x',
    'mailto:a@example.com',
    '/settings',
    '//example.com',
  ])
    expect(html(`[here](${address})`)).not.toContain('<a')
  expect(html('[here](javascript:alert(1))')).toContain('here')
})

test('a picture on another site isn’t fetched: only its description shows', () => {
  expect(html('![a cat](https://example.com/cat.png)')).not.toContain('<img')
  expect(html('![a cat](https://example.com/cat.png)')).toContain('a cat')
})

test('where there is room for one line only, the marks of markdown are left out', () => {
  expect(plainText('# Attention\n\n- **Query** is `what` I *look* for, see [this](https://example.com)')).toBe(
    'Attention Query is what I look for, see this',
  )
  expect(plainText('2 * 3 = 6, snake_case_name, a > b')).toBe('2 * 3 = 6, snake_case_name, a > b')
})
