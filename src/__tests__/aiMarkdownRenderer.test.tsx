import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { AiMarkdownRenderer } from '../components/ai/AiMarkdownRenderer';

describe('AiMarkdownRenderer', () => {
  it('renders headings, bold labels, bullet items, and markdown tables cleanly', () => {
    const sample = [
      '### Ringkasan Campaign',
      '',
      '- **Status:** Aktif',
      '- **Link Aman:** [Portal](https://media.jtrends.web.id)',
      '- **Link Berbahaya:** [Klik](javascript:alert(1))',
      '',
      '| Hari | Platform | Target |',
      '| --- | --- | --- |',
      '| Senin | Instagram | Carousel |',
    ].join('\n');

    render(<AiMarkdownRenderer text={sample} />);

    expect(screen.getByText('Ringkasan Campaign')).toBeInTheDocument();
    expect(screen.getByText('Status:')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Portal' })).toHaveAttribute('href', 'https://media.jtrends.web.id/');
    // Dangerous javascript: links must NOT render as clickable anchors
    expect(screen.queryByRole('link', { name: 'Klik' })).toBeNull();
    expect(screen.getByText('Carousel')).toBeInTheDocument();
  });
});
