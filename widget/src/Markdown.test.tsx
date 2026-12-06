import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Markdown } from './Markdown';

const html = (md: string) => render(<Markdown>{md}</Markdown>).container;

test('renders bold and lists', () => {
  const c = html('**hi** there\n\n- a\n- b');
  expect(c.querySelector('strong')?.textContent).toBe('hi');
  expect(c.querySelectorAll('li')).toHaveLength(2);
});

test('external links open a new tab, same-page anchors do not', () => {
  const c = html('[gh](https://github.com/x) and [projects](#projects)');
  const [ext, anchor] = c.querySelectorAll('a');
  expect(ext.getAttribute('target')).toBe('_blank');
  expect(ext.getAttribute('rel')).toContain('noopener');
  expect(anchor.getAttribute('target')).toBeNull();
});

test('never injects raw HTML or javascript: URLs', () => {
  const c = html('<img src=x onerror="alert(1)"> [x](javascript:alert(1))');
  expect(c.querySelector('img')).toBeNull();
  expect(c.querySelector('a')?.getAttribute('href') ?? '').not.toMatch(/^javascript:/i);
});
