import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  ApiError,
  fieldErrorsFrom,
  getErrorMessage,
  toFieldErrors,
} from './api-error';

describe('fieldErrorsFrom', () => {
  it('reads zod / FastAPI issue arrays', () => {
    expect(
      fieldErrorsFrom([
        { path: ['email'], message: 'Invalid email' },
        { loc: ['body', 'firstName'], msg: 'Required' },
      ]),
    ).toEqual({ email: ['Invalid email'], firstName: ['Required'] });
  });

  it('reads Nest-style `{ field: message | string[] }` maps', () => {
    expect(fieldErrorsFrom({ email: 'Taken' })).toEqual({ email: ['Taken'] });
    expect(fieldErrorsFrom({ email: ['Taken', 'Too long'] })).toEqual({
      email: ['Taken', 'Too long'],
    });
  });

  it('unwraps `errors` / `fields` / `validation` envelopes', () => {
    expect(fieldErrorsFrom({ errors: { email: ['Taken'] } })).toEqual({
      email: ['Taken'],
    });
    expect(fieldErrorsFrom({ fields: { email: 'Taken' } })).toEqual({
      email: ['Taken'],
    });
    expect(
      fieldErrorsFrom({ validation: [{ path: 'email', message: 'Taken' }] }),
    ).toEqual({ email: ['Taken'] });
  });

  it('strips the prefixes backends put in front of a field path', () => {
    expect(fieldErrorsFrom({ 'fields.email': 'Taken' })).toEqual({
      email: ['Taken'],
    });
    expect(
      fieldErrorsFrom([{ path: ['body', 'team'], message: 'No' }]),
    ).toEqual({
      team: ['No'],
    });
  });

  it('ignores envelope metadata and unrecognisable payloads', () => {
    expect(
      fieldErrorsFrom({ code: 'bad_request', message: 'Invalid payload' }),
    ).toEqual({});
    expect(fieldErrorsFrom('nope')).toEqual({});
    expect(fieldErrorsFrom(null)).toEqual({});
    expect(fieldErrorsFrom({ email: 42 })).toEqual({});
    expect(fieldErrorsFrom({ email: '   ' })).toEqual({});
  });

  it('merges repeated paths instead of overwriting them', () => {
    expect(
      fieldErrorsFrom([
        { path: ['email'], message: 'Taken' },
        { path: ['email'], message: 'Invalid' },
      ]),
    ).toEqual({ email: ['Taken', 'Invalid'] });
  });
});

describe('toFieldErrors', () => {
  it('maps ApiError details', () => {
    const error = new ApiError({
      code: 'validation',
      status: 422,
      details: { email: ['Taken'] },
    });
    expect(toFieldErrors(error)).toEqual({ email: ['Taken'] });
  });

  it('maps zod issues', () => {
    const result = z.object({ email: z.string() }).safeParse({ email: 42 });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(Object.keys(toFieldErrors(result.error))).toEqual(['email']);
  });

  it('returns an empty map for unrelated errors', () => {
    expect(toFieldErrors(new Error('boom'))).toEqual({});
    expect(toFieldErrors(undefined)).toEqual({});
  });
});

describe('getErrorMessage', () => {
  it('prefers an envelope message over the raw code', () => {
    expect(
      getErrorMessage(new ApiError({ code: 'conflict', message: 'In use' })),
    ).toBe('In use');
    expect(getErrorMessage(new ApiError({ code: 'conflict' }))).toBe(
      'Something went wrong',
    );
  });
});
