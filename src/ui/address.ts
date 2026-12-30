/** What can be said about an address of Home Assistant before anything is sent there. */

/** `plain` is http at home, where only others on the same network can listen. `exposed` is http over the internet. */
export function safetyOf(origin: string): 'encrypted' | 'plain' | 'exposed' {
  const { protocol, hostname } = new URL(origin);
  if (protocol === 'https:') return 'encrypted';
  return isPrivateHost(hostname) ? 'plain' : 'exposed';
}

export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host.includes(':')) return host === '::1' || /^(f[cd]|fe[89ab])/.test(host);

  const quad = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (quad) {
    const [a, b] = [Number(quad[1]), Number(quad[2])];
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      // Tailscale, which encrypts by itself.
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  // A single name, such as "homeassistant", only resolves on the local network.
  return !host.includes('.') || /\.(local|localhost|lan|home|internal|home\.arpa)$/.test(host);
}
