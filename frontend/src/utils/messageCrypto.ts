function buildSharedSeed(fromAddress: string, toAddress: string) {
  return `${[fromAddress.toLowerCase(), toAddress.toLowerCase()].sort().join(":")}`;
}

function keyStream(seed: string, length: number) {
  let state = 0;

  for (const character of seed) {
    state = (state * 31 + character.charCodeAt(0)) >>> 0;
  }

  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    bytes[index] = state & 0xff;
  }

  return bytes;
}

function encodeBase64(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return window.btoa(binary);
}

function decodeBase64(value: string) {
  const binary = window.atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function encryptMessage(
  value: string,
  fromAddress: string,
  toAddress: string
) {
  const input = new TextEncoder().encode(value);
  const stream = keyStream(buildSharedSeed(fromAddress, toAddress), input.length);
  const output = input.map((byte, index) => byte ^ stream[index]);

  return encodeBase64(output);
}

export function decryptMessage(
  value: string,
  fromAddress: string,
  toAddress: string
) {
  const input = decodeBase64(value);
  const stream = keyStream(buildSharedSeed(fromAddress, toAddress), input.length);
  const output = input.map((byte, index) => byte ^ stream[index]);

  return new TextDecoder().decode(output);
}
