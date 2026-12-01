/**
 * Formily `x-validator` helpers for JSON-Schema-driven forms.
 *
 * Each helper returns a rule (or array of rules) that drops straight into a
 * schema field, with messages coming from the i18n catalog:
 *
 *   {
 *     name: {
 *       'x-component': 'Input',
 *       'x-validator': requiredRule(t('validation.required')),
 *     },
 *   }
 *
 * The predicates are exported separately so they can be unit-tested without
 * standing up a Formily form.
 */

export interface ValidationRule {
  required?: boolean;
  format?: 'email' | 'url';
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  message?: string;
  validator?: (value: unknown) => boolean | string;
}

/** True when a value is present (strings are trimmed, arrays checked). */
export function isPresent(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/** True for valid emails; empty values pass so it can be paired with required. */
export function isValidEmail(value: unknown): boolean {
  if (typeof value !== 'string' || value === '') return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function isValidUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value === '') return true;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/** True when a string is at least `min` characters (ignoring surrounding space). */
export function hasMinLength(value: unknown, min: number): boolean {
  return typeof value !== 'string' || value.trim().length >= min;
}

export function hasMaxLength(value: unknown, max: number): boolean {
  return typeof value !== 'string' || value.length <= max;
}

export function isWithinRange(
  value: unknown,
  min: number,
  max: number,
): boolean {
  if (typeof value !== 'number') return true;
  return value >= min && value <= max;
}

export function requiredRule(message: string): ValidationRule {
  return { required: true, message };
}

export function emailRule(message: string): ValidationRule {
  return {
    format: 'email',
    validator: (value) => isValidEmail(value) || message,
  };
}

export function urlRule(message: string): ValidationRule {
  return { validator: (value) => isValidUrl(value) || message };
}

export function minLengthRule(min: number, message: string): ValidationRule {
  return {
    minLength: min,
    validator: (value) => hasMinLength(value, min) || message,
  };
}

export function maxLengthRule(max: number, message: string): ValidationRule {
  return {
    maxLength: max,
    validator: (value) => hasMaxLength(value, max) || message,
  };
}

export function rangeRule(
  min: number,
  max: number,
  message: string,
): ValidationRule {
  return {
    min,
    max,
    validator: (value) => isWithinRange(value, min, max) || message,
  };
}

/** Conditions a rule set on another field's value (e.g. "required if paid"). */
export function requiredWhenRule(
  predicate: () => boolean,
  message: string,
): ValidationRule {
  return {
    validator: () => !predicate() || message,
  };
}

/** Flattens single rules and rule bundles into one `x-validator` array. */
export function composeRules(
  ...rules: (ValidationRule | ValidationRule[])[]
): ValidationRule[] {
  return rules.flatMap((rule) => (Array.isArray(rule) ? rule : [rule]));
}
