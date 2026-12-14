import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AttachmentBubble } from '../components/chat/ChatAttachmentBubble';

const meta = { attachment: { url: 'https://example.com/poster.png', name: 'poster.png', mimeType: 'image/png', attachmentType: 'image', size: 2048 } };

describe('AttachmentBubble image', () => {
  it('shows the whole image in the thumbnail instead of cropping it', () => {
    render(<AttachmentBubble metadata={meta} isOwn={false} />);
    const img = screen.getByAltText('poster.png');
    expect(img.className).toContain('object-contain');
    expect(img.className).not.toContain('object-cover');
  });

  it('opens a preview that fits the screen, toggles full size on tap and closes with Escape', () => {
    render(<AttachmentBubble metadata={meta} isOwn={false} />);
    fireEvent.click(screen.getByTitle('Click to expand'));
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('overflow-auto');

    const previews = screen.getAllByAltText('poster.png');
    const big = previews[previews.length - 1];
    expect(big.className).toContain('max-h-[82dvh]');
    fireEvent.click(big);
    expect(big.className).toContain('max-w-none'); // full size, scrollable
    fireEvent.click(big);
    expect(big.className).toContain('max-h-[82dvh]');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
