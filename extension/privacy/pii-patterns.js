/**
 * PrivacyLens - PII Pattern Definitions & Validators
 * High-precision regex definitions and mathematical checksum validators
 * for detecting Personally Identifiable Information (PII) client-side.
 */

// Luhn Algorithm for validating Credit Card numbers to prevent false positives
export function isValidLuhn(cardNumber) {
  const cleanNum = String(cardNumber).replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(cleanNum)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = cleanNum.length - 1; i >= 0; i--) {
    let digit = parseInt(cleanNum.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

// Verhoeff algorithm table for Indian Aadhaar validation heuristic
const verhoeffD = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
];
const verhoeffP = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
];
const verhoeffInv = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

export function isValidAadhaar(numStr) {
  const clean = String(numStr).replace(/[\s-]/g, '');
  if (!/^[2-9]\d{11}$/.test(clean)) return false;
  let c = 0;
  const reversed = clean.split('').reverse().map(Number);
  for (let i = 0; i < reversed.length; i++) {
    c = verhoeffD[c][verhoeffP[i % 8][reversed[i]]];
  }
  return c === 0;
}

export const PII_PATTERNS = [
  {
    type: 'CREDIT_CARD',
    name: 'Credit / Debit Card',
    category: 'FINANCIAL',
    severity: 'CRITICAL',
    regex: /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13}|3(?:0[0-5]|[68][0-9])[0-9]{11}|6(?:011|5[0-9]{2})[0-9]{12}|(?:2131|1800|35\d{3})\d{11}|(?:508[5-9]|6521|6522)\d{12})\b/g,
    validator: isValidLuhn,
    badgeColor: '#EF4444',
    badgeText: 'CREDIT_CARD'
  },
  {
    type: 'CREDIT_CARD_SPACED',
    name: 'Credit Card (Formatted)',
    category: 'FINANCIAL',
    severity: 'CRITICAL',
    regex: /\b(?:\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}|\d{4}[ -]\d{6}[ -]\d{5})\b/g,
    validator: isValidLuhn,
    badgeColor: '#EF4444',
    badgeText: 'CREDIT_CARD'
  },
  {
    type: 'CVV',
    name: 'Card CVV / Security Code',
    category: 'FINANCIAL',
    severity: 'CRITICAL',
    regex: /\b(?:cvv|cvc|security code|security pin)[\s:=#]*(\d{3,4})\b/gi,
    badgeColor: '#DC2626',
    badgeText: 'CVV'
  },
  {
    type: 'AADHAAR',
    name: 'Aadhaar Number (UIDAI)',
    category: 'GOVERNMENT_ID',
    severity: 'CRITICAL',
    regex: /\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b/g,
    validator: (str) => isValidAadhaar(str),
    badgeColor: '#F59E0B',
    badgeText: 'AADHAAR'
  },
  {
    type: 'PAN_CARD',
    name: 'Indian PAN Card',
    category: 'GOVERNMENT_ID',
    severity: 'CRITICAL',
    regex: /\b[A-Z]{5}[0-9]{4}[A-Z]{1}\b/g,
    badgeColor: '#F59E0B',
    badgeText: 'PAN_CARD'
  },
  {
    type: 'US_SSN',
    name: 'US Social Security Number',
    category: 'GOVERNMENT_ID',
    severity: 'CRITICAL',
    regex: /\b(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g,
    badgeColor: '#F59E0B',
    badgeText: 'SSN'
  },
  {
    type: 'PASSPORT',
    name: 'Passport Number',
    category: 'GOVERNMENT_ID',
    severity: 'HIGH',
    regex: /\b[A-PR-WYa-pr-wy][1-9]\d\s?\d{4}[1-9]\b/g,
    badgeColor: '#F59E0B',
    badgeText: 'PASSPORT'
  },
  {
    type: 'EMAIL',
    name: 'Email Address',
    category: 'CONTACT',
    severity: 'HIGH',
    regex: /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g,
    badgeColor: '#3B82F6',
    badgeText: 'EMAIL'
  },
  {
    type: 'PHONE_INTERNATIONAL',
    name: 'Phone Number (International)',
    category: 'CONTACT',
    severity: 'HIGH',
    regex: /(?:\+|00)[1-9]\d{0,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g,
    badgeColor: '#3B82F6',
    badgeText: 'PHONE'
  },
  {
    type: 'PHONE_IN',
    name: 'Phone Number (India)',
    category: 'CONTACT',
    severity: 'HIGH',
    regex: /\b(?:(?:\+91|91)[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g,
    badgeColor: '#3B82F6',
    badgeText: 'PHONE'
  },
  {
    type: 'PHONE_US',
    name: 'Phone Number (US/CA)',
    category: 'CONTACT',
    severity: 'HIGH',
    regex: /\b(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
    badgeColor: '#3B82F6',
    badgeText: 'PHONE'
  },
  {
    type: 'API_KEY_GENERIC',
    name: 'API Key / Secret Token',
    category: 'CREDENTIALS',
    severity: 'CRITICAL',
    regex: /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|secret[_-]?key|bearer)[\s:=#]+(['"]?)[A-Za-z0-9_\-\.]{20,}\1/gi,
    badgeColor: '#9333EA',
    badgeText: 'API_KEY'
  },
  {
    type: 'JWT_TOKEN',
    name: 'JSON Web Token (JWT)',
    category: 'CREDENTIALS',
    severity: 'CRITICAL',
    regex: /\beyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*\b/g,
    badgeColor: '#9333EA',
    badgeText: 'JWT_TOKEN'
  },
  {
    type: 'AWS_KEY',
    name: 'AWS Access Key ID',
    category: 'CREDENTIALS',
    severity: 'CRITICAL',
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    badgeColor: '#9333EA',
    badgeText: 'AWS_KEY'
  },
  {
    type: 'BANK_IFSC',
    name: 'Indian Bank IFSC Code',
    category: 'FINANCIAL',
    severity: 'MEDIUM',
    regex: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g,
    badgeColor: '#10B981',
    badgeText: 'IFSC_CODE'
  },
  {
    type: 'DOB',
    name: 'Date of Birth',
    category: 'PERSONAL',
    severity: 'MEDIUM',
    regex: /\b(?:dob|date of birth|birth date)[\s:=]*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/gi,
    badgeColor: '#8B5CF6',
    badgeText: 'DOB'
  },
  {
    type: 'IP_ADDRESS',
    name: 'IP Address (IPv4)',
    category: 'NETWORK',
    severity: 'LOW',
    regex: /\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b/g,
    badgeColor: '#6B7280',
    badgeText: 'IP_ADDR'
  }
];

// Sensitive DOM field keywords and attributes
export const SENSITIVE_INPUT_KEYWORDS = [
  'password', 'passwd', 'secret', 'token', 'auth',
  'ssn', 'social', 'aadhaar', 'uidai', 'pan', 'passport',
  'card', 'cc_num', 'cc-num', 'cvv', 'cvc', 'creditcard', 'debitcard',
  'otp', 'pin', 'pincode', 'mpin', 'security',
  'salary', 'income', 'tax', 'medical', 'diagnosis', 'health'
];

export const SENSITIVE_AUTOCOMPLETE_VALUES = [
  'current-password', 'new-password', 'one-time-code',
  'cc-name', 'cc-number', 'cc-exp', 'cc-exp-month', 'cc-exp-year', 'cc-csc', 'cc-type',
  'transaction-amount', 'bday', 'bday-day', 'bday-month', 'bday-year'
];
