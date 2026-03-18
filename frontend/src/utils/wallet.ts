export function generateWalletAddress() {
  const bytes = new Uint8Array(20);
  window.crypto.getRandomValues(bytes);

  return `0x${Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("")}`;
}
