import { describe, expect, it } from 'vitest';
import { detectNameToReplace, initials, renderTemplate, templatize } from '../src';

describe('templates', () => {
  it('detects the exporter name', () => {
    expect(detectNameToReplace(["Hi! I'm Rahul from X", 'This is Rahul', "I'm Anu here"])).toBe('Rahul');
  });
  it('only swaps the introduction', () => {
    const t = templatize("Is this Rahul Dental? I'm Rahul from Codifykit.", 'Rahul');
    expect(t).toBe("Is this Rahul Dental? I'm {{exec_first_name}} from Codifykit.");
    expect(renderTemplate(t, { exec_first_name: 'Priya' })).toBe(
      "Is this Rahul Dental? I'm Priya from Codifykit.",
    );
  });
  it('initials', () => {
    expect(initials('Priya S.')).toBe('PS');
    expect(initials('Harish Nair')).toBe('HN');
    expect(initials('Admin')).toBe('AD');
  });
});
