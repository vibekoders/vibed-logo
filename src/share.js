// The program in a link: the page address with `#code=<program>` as its fragment, the program
// as UTF-8 in base64url (no padding), so no character needs escaping in a URL. Pure: the
// page address is passed in. A fragment that is not such a program gives null, never throws.

// A link longer than this is not offered; Save to a file is suggested instead.
export const MAX_LINK_LENGTH = 8000;

const PREFIX = '#code=';

export function encodeProgram(text) {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// The program in encoded, or null when it is not base64url of UTF-8 text.
export function decodeProgram(encoded) {
  if (!/^[A-Za-z0-9_-]*$/.test(encoded) || encoded.length % 4 === 1) return null;
  try {
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

// The link that opens text: pageUrl without its fragment, then #code=....
export function shareLink(pageUrl, text) {
  return `${pageUrl.split('#')[0]}${PREFIX}${encodeProgram(text)}`;
}

// The program in a location.hash, or null when there is none, it is malformed or blank.
export function programFromHash(hash) {
  if (typeof hash !== 'string' || !hash.startsWith(PREFIX)) return null;
  const text = decodeProgram(hash.slice(PREFIX.length));
  return text !== null && text.trim() !== '' ? text : null;
}
