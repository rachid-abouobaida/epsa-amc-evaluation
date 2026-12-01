import { describe, expect, it } from 'vitest';
import {
  composeRules,
  emailRule,
  hasMaxLength,
  hasMinLength,
  isPresent,
  isValidEmail,
  isValidUrl,
  isWithinRange,
  maxLengthRule,
  minLengthRule,
  rangeRule,
  requiredWhenRule,
  requiredRule,
  urlRule,
} from './validators';

describe('predicates', () => {
  it('isPresent ignores blank strings and empty arrays', () => {
    expect(isPresent('hello')).toBe(true);
    expect(isPresent('   ')).toBe(false);
    expect(isPresent(0)).toBe(true);
    expect(isPresent(false)).toBe(true);
    expect(isPresent([])).toBe(false);
    expect(isPresent([1])).toBe(true);
    expect(isPresent(undefined)).toBe(false);
    expect(isPresent(null)).toBe(false);
  });

  it('isValidEmail accepts valid addresses and lets empty values through', () => {
    expect(isValidEmail('amina@example.com')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('')).toBe(true);
    expect(isValidEmail(undefined)).toBe(true);
  });

  it('isValidUrl accepts absolute URLs only', () => {
    expect(isValidUrl('https://example.com')).toBe(true);
    expect(isValidUrl('/relative')).toBe(false);
    expect(isValidUrl('')).toBe(true);
  });

  it('hasMinLength / hasMaxLength ignore non-strings and trim for min', () => {
    expect(hasMinLength('  abc  ', 3)).toBe(true);
    expect(hasMinLength('ab', 3)).toBe(false);
    expect(hasMinLength(12, 3)).toBe(true);
    expect(hasMaxLength('abcd', 4)).toBe(true);
    expect(hasMaxLength('abcde', 4)).toBe(false);
  });

  it('isWithinRange only constrains numbers', () => {
    expect(isWithinRange(5, 1, 10)).toBe(true);
    expect(isWithinRange(11, 1, 10)).toBe(false);
    expect(isWithinRange('5', 1, 10)).toBe(true);
  });
});

describe('rule builders', () => {
  it('requiredRule marks the field required with the given message', () => {
    expect(requiredRule('obligatoire')).toEqual({
      required: true,
      message: 'obligatoire',
    });
  });

  it('emailRule returns the message when the value is invalid', () => {
    const rule = emailRule('e-mail invalide');
    expect(rule.validator?.('bad')).toBe('e-mail invalide');
    expect(rule.validator?.('a@b.co')).toBe(true);
  });

  it('urlRule validates absolute URLs', () => {
    const rule = urlRule('URL invalide');
    expect(rule.validator?.('/relative')).toBe('URL invalide');
    expect(rule.validator?.('https://example.com')).toBe(true);
  });

  it('length rules expose bounds and a validator', () => {
    const min = minLengthRule(3, 'trop court');
    expect(min.minLength).toBe(3);
    expect(min.validator?.('ab')).toBe('trop court');
    expect(min.validator?.('abc')).toBe(true);

    const max = maxLengthRule(2, 'trop long');
    expect(max.maxLength).toBe(2);
    expect(max.validator?.('abc')).toBe('trop long');
  });

  it('rangeRule enforces numeric bounds', () => {
    const rule = rangeRule(1, 10, 'hors plage');
    expect(rule.min).toBe(1);
    expect(rule.max).toBe(10);
    expect(rule.validator?.(0)).toBe('hors plage');
    expect(rule.validator?.(5)).toBe(true);
  });

  it('requiredWhenRule only fails when the predicate is true', () => {
    let paid = false;
    const rule = requiredWhenRule(() => paid, 'requis');
    expect(rule.validator?.(undefined)).toBe(true);
    paid = true;
    expect(rule.validator?.(undefined)).toBe('requis');
  });
});

describe('composeRules', () => {
  it('flattens single rules and rule bundles into one array', () => {
    const a = requiredRule('a');
    const b = emailRule('b');
    const c = minLengthRule(2, 'c');

    expect(composeRules(a, [b, c])).toEqual([a, b, c]);
  });
});
